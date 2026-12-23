/**
 * Pixel-level scene QA for rendered lecture videos.
 *
 * For every scene we extract one frame from the middle of the scene and
 * check the picture slot the layout reserves for media:
 *
 *   1. Slot is not empty — a solid/placeholder/blank slot fails. We sample a
 *      grid inside the slot and require real variance (a photo has texture;
 *      an empty tinted panel or a dead-image tile does not).
 *   2. Slot is actually filled by the photo — with "contain" fit a portrait
 *      source leaves empty side bars inside the slot. We measure the
 *      largest contiguous non-background region and require it to cover
 *      most of the slot width/height.
 *   3. No text over the picture — the slot must not contain large flat
 *      text-like blocks (title/caption pills rendered on top of the photo).
 *      We approximate this by checking that no large uniform rectangle
 *      (a text pill) sits inside the slot, and by requiring the slot
 *      luminance variance to stay high (text pills flatten it).
 *   4. Contrast — when text IS rendered over a background photo
 *      (fullscreen/hero layouts), the overlay must keep the text readable:
 *      we measure the luminance band behind the title area and require a
 *      minimum contrast ratio against the ink color.
 *   5. No watermark / junk frame — near-uniform single-color frames and
 *      frames that are almost entirely one hue (broken renders) fail.
 *
 * Frames are decoded with the bundled compositor ffmpeg into raw RGB and
 * analyzed in pure JS — no new dependencies. Sampling is coarse (grid of
 * cells) so a full audit stays fast even for long videos.
 *
 * Usage (library):
 *   const report = await auditVideoScenes({ videoPath, plan, ffmpegPath, probePath, workDir });
 *   // report = { ok, scenes: [{sceneId, checks, issues}], summary }
 *
 * The `qa` CLI stage calls this and exits non-zero on any failure.
 */

import fs from "node:fs/promises";
import fsSync from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

function runCapture(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.once("error", (error) => reject(new Error("Could not start " + command + ": " + error.message)));
    child.once("exit", (code) => (code === 0 ? resolve(stdout) : reject(new Error(command + " exited with code " + code + ": " + stderr.slice(-1200)))));
  });
}

function runBuffer(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    const chunks = [];
    let stderr = "";
    child.stdout.on("data", (chunk) => chunks.push(chunk));
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.once("error", (error) => reject(new Error("Could not start " + command + ": " + error.message)));
    child.once("exit", (code) => (code === 0 ? resolve(Buffer.concat(chunks)) : reject(new Error(command + " exited with code " + code + ": " + stderr.slice(-1200)))));
  });
}

async function probeVideo(ffprobePath, videoPath) {
  const raw = await runCapture(ffprobePath, [
    "-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height",
    "-of", "json", videoPath
  ]);
  const data = JSON.parse(raw);
  const videoStream = (data.streams || []).find((s) => s.codec_type === "video");
  return {
    durationSec: Number(data.format?.duration || 0),
    width: Number(videoStream?.width || 0),
    height: Number(videoStream?.height || 0)
  };
}

/**
 * Decode one frame at `atSec` into a small RGB24 buffer {width,height,data}.
 *
 * The bundled Remotion compositor ffmpeg lacks rawvideo/ppm/bmp encoders,
 * so the only reliable path in this environment is: ffmpeg extracts a JPEG
 * (mjpeg encoder) to a temp file, then `sharp` (already a transitive
 * dependency in node_modules, verified working) decodes/resizes it to raw
 * RGB. On hosts with a full ffmpeg the PPM fast path is still tried first.
 * Any failure throws — QA must never silently pass without pixels.
 */
async function extractFrameRgb(ffmpegPath, videoPath, atSec, width, heightHint = 0) {
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), "lecture-qa-frame-"));
  const vf = heightHint > 0 ? `scale=${width}:${heightHint}` : `scale=${width}:-2`;
  try {
    // Fast path (full ffmpeg installs): PPM is lossless and trivial to parse.
    const ppmFile = path.join(workDir, "frame.ppm");
    try {
      await runBuffer(ffmpegPath, [
        "-v", "error", "-ss", String(Math.max(0, atSec)), "-i", videoPath,
        "-frames:v", "1", "-vf", vf, ppmFile
      ]);
      const raw = await fs.readFile(ppmFile);
      return parsePpm(raw);
    } catch {
      // Compositor ffmpeg has no ppm encoder — fall through to JPEG+sharp.
    }
    const jpgFile = path.join(workDir, "frame.jpg");
    await runBuffer(ffmpegPath, [
      "-v", "error", "-ss", String(Math.max(0, atSec)), "-i", videoPath,
      "-frames:v", "1", "-vf", vf, "-q:v", "3", jpgFile
    ]);
    const sharp = (await import("sharp")).default;
    const pipeline = sharp(jpgFile);
    if (heightHint > 0) pipeline.resize(width, heightHint);
    else pipeline.resize(width);
    const { data, info } = await pipeline.raw().toBuffer({ resolveWithObject: true });
    if (info.channels !== 3 && info.channels !== 4) {
      throw new Error(`Frame decode failed: unexpected sharp channels=${info.channels}`);
    }
    if (info.channels === 3) {
      return { width: info.width, height: info.height, data: Buffer.from(data) };
    }
    // RGBA -> RGB24
    const rgb = Buffer.alloc(info.width * info.height * 3);
    for (let i = 0, j = 0; i < data.length; i += 4, j += 3) {
      rgb[j] = data[i];
      rgb[j + 1] = data[i + 1];
      rgb[j + 2] = data[i + 2];
    }
    return { width: info.width, height: info.height, data: rgb };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** Parse a 24-bit uncompressed BMP into { width, height, data(rgb24, top-down) }. */
export function parseBmp(buffer) {
  if (!buffer || buffer.length < 54 || buffer[0] !== 0x42 /* B */ || buffer[1] !== 0x4d /* M */) {
    throw new Error("Frame decode failed: expected BMP output");
  }
  const dataOffset = buffer.readUInt32LE(10);
  const width = Math.abs(buffer.readInt32LE(18));
  const rawHeight = buffer.readInt32LE(22);
  const height = Math.abs(rawHeight);
  const bpp = buffer.readUInt16LE(28);
  if (bpp !== 24 || !width || !height) {
    throw new Error(`Frame decode failed: unsupported BMP (${width}x${height}, ${bpp}bpp)`);
  }
  const rowBytes = Math.floor((width * 3 + 3) / 4) * 4;
  const data = Buffer.alloc(width * height * 3);
  const topDown = rawHeight < 0;
  for (let row = 0; row < height; row += 1) {
    const srcRow = topDown ? row : height - 1 - row;
    const srcStart = dataOffset + srcRow * rowBytes;
    for (let x = 0; x < width; x += 1) {
      const si = srcStart + x * 3;
      const di = (row * width + x) * 3;
      data[di] = buffer[si + 2] ?? 0;      // R
      data[di + 1] = buffer[si + 1] ?? 0;  // G
      data[di + 2] = buffer[si] ?? 0;      // B
    }
  }
  return { width, height, data };
}

/** Parse a binary P6 PPM buffer into { width, height, data(rgb24) }. */
export function parsePpm(buffer) {
  if (!buffer || buffer.length < 2 || buffer[0] !== 0x50 /* P */ || buffer[1] !== 0x36 /* 6 */) {
    throw new Error("Frame decode failed: expected binary PPM output");
  }
  let idx = 2;
  const skipWsAndComments = () => {
    while (idx < buffer.length) {
      const c = buffer[idx];
      if (c === 0x23 /* # */) {
        while (idx < buffer.length && buffer[idx] !== 0x0a) idx += 1;
      } else if (c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d) {
        idx += 1;
      } else break;
    }
  };
  const readToken = () => {
    skipWsAndComments();
    let end = idx;
    while (end < buffer.length && ![0x20, 0x09, 0x0a, 0x0d].includes(buffer[end])) end += 1;
    const token = buffer.toString("ascii", idx, end);
    idx = end;
    return token;
  };
  const width = Number(readToken());
  const height = Number(readToken());
  const maxVal = Number(readToken());
  // Single whitespace separator after maxval, then raw bytes.
  if (idx < buffer.length && [0x20, 0x09, 0x0a, 0x0d].includes(buffer[idx])) idx += 1;
  const data = buffer.subarray(idx);
  if (!width || !height || maxVal !== 255 || data.length < width * height * 3) {
    throw new Error(`Frame decode failed: malformed PPM (${width}x${height}, max=${maxVal}, bytes=${data.length})`);
  }
  return { width, height, data: Buffer.from(data.subarray(0, width * height * 3)) };
}

function luminanceAt(frame, x, y) {
  const i = (y * frame.width + x) * 3;
  const r = frame.data[i] ?? 0;
  const g = frame.data[i + 1] ?? 0;
  const b = frame.data[i + 2] ?? 0;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

function rgbAt(frame, x, y) {
  const i = (y * frame.width + x) * 3;
  return [frame.data[i] ?? 0, frame.data[i + 1] ?? 0, frame.data[i + 2] ?? 0];
}

/** RGB distance (0..~1.7) between two pixels; luminance alone misses
 *  isoluminant color edges (pink stoma, blue panel, green moss). */
function rgbDistance(a, b) {
  const dr = (a[0] - b[0]) / 255;
  const dg = (a[1] - b[1]) / 255;
  const db = (a[2] - b[2]) / 255;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function sampleRegion(frame, x0, y0, x1, y1, step = 6) {
  const values = [];
  for (let y = y0; y < y1; y += step) {
    for (let x = x0; x < x1; x += step) {
      if (x >= 0 && x < frame.width && y >= 0 && y < frame.height) values.push(luminanceAt(frame, x, y));
    }
  }
  return values;
}

function stats(values) {
  if (!values.length) return { mean: 0, variance: 0, min: 0, max: 0, count: 0 };
  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    sum += v;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const mean = sum / values.length;
  let sq = 0;
  for (const v of values) sq += (v - mean) * (v - mean);
  return { mean, variance: sq / values.length, min, max, count: values.length };
}

/**
 * Estimate how much of the slot rectangle is covered by "real photo" pixels.
 *
 * Two signals are combined:
 *   A. Local texture — a photo varies between neighboring samples, whereas
 *      an empty tinted panel or contain-fit side bar is locally flat. We
 *      mark each sampled cell active when it differs from its right/below
 *      neighbor by >0.05 luminance.
 *   B. Panel separation — a real photo usually differs from the dark panel
 *      background sampled just outside the slot (left edge band), unlike a
 *      flat empty panel which continues that color into the slot.
 *
 * The score is the fraction of cells passing (A and not-flat-inside) OR
 * clearly departing from the outside background. With contain-fit portrait
 * sources the empty side bars fail both signals, so the score drops while
 * a photo filling the whole slot passes even though its own border pixels
 * are part of the photo.
 *
 * Calibration note (measured on real renders): shaded forest foliage is a
 * legitimately low-texture photo whose cell-to-cell luminance steps are
 * often <0.04; the OR-rule with panel departure keeps it active, while a
 * truly empty bar fails BOTH, so the combined rule stays discriminative.
 */
function slotFillRatio(frame, slot, options = {}) {
  const { x0, y0, x1, y1 } = slot;
  const inset = options.inset ?? 4;
  const innerX0 = x0 + inset;
  const innerY0 = y0 + inset;
  const innerX1 = x1 - inset;
  const innerY1 = y1 - inset;
  if (innerX1 <= innerX0 || innerY1 <= innerY0) return 0;

  // Background model just outside the slot (panel/scene color), sampled as
  // full RGB on all four sides. Luminance alone misclassifies colored
  // photos whose brightness matches the dark panel (pink stoma on blue,
  // brown hills under a dark overlay, bright moss on light themes): those
  // cells depart strongly in RGB while barely moving in luminance. We
  // therefore keep an RGB reference color and use RGB distance for the
  // "departs from panel" signal, with the luminance distance as a weaker
  // secondary signal.
  const outsideRgb = [];
  const outsideLuma = [];
  for (let y = innerY0; y < innerY1; y += 5) {
    for (let x = Math.max(0, x0 - 10); x < Math.max(1, x0 - 2); x += 3) {
      outsideRgb.push(rgbAt(frame, x, y));
      outsideLuma.push(luminanceAt(frame, x, y));
    }
    outsideRgb.push(rgbAt(frame, Math.max(0, x1 + 2), y));
    outsideRgb.push(rgbAt(frame, Math.max(0, x1 + 9), y));
    outsideLuma.push(luminanceAt(frame, Math.max(0, x1 + 2), y));
    outsideLuma.push(luminanceAt(frame, Math.max(0, x1 + 9), y));
  }
  for (let x = innerX0; x < innerX1; x += 5) {
    outsideRgb.push(rgbAt(frame, x, Math.max(0, y0 - 8)));
    outsideRgb.push(rgbAt(frame, x, Math.max(0, y0 - 3)));
    outsideLuma.push(luminanceAt(frame, x, Math.max(0, y0 - 8)));
    outsideLuma.push(luminanceAt(frame, x, Math.max(0, y0 - 3)));
    outsideRgb.push(rgbAt(frame, x, Math.min(frame.height - 1, y1 + 3)));
    outsideRgb.push(rgbAt(frame, x, Math.min(frame.height - 1, y1 + 8)));
    outsideLuma.push(luminanceAt(frame, x, Math.min(frame.height - 1, y1 + 3)));
    outsideLuma.push(luminanceAt(frame, x, Math.min(frame.height - 1, y1 + 8)));
  }
  const bgRgb = outsideRgb.length
    ? [
        outsideRgb.reduce((s, p) => s + p[0], 0) / outsideRgb.length,
        outsideRgb.reduce((s, p) => s + p[1], 0) / outsideRgb.length,
        outsideRgb.reduce((s, p) => s + p[2], 0) / outsideRgb.length
      ]
    : [0, 0, 0];
  const bgStats = stats(outsideLuma);
  const bg = bgStats.count ? bgStats.mean : 0;

  // Grid cells + a local-texture "activity" map. A filled photo has texture
  // almost everywhere; an empty side bar is both flat AND panel-colored.
  // We count a cell active only when BOTH:
  //   (a) it departs clearly from the outside panel color (>0.06), AND
  //   (b) it is not part of a long flat run continuing the panel color
  //       (the OR-rule counted flat shaded foliage and panel-colored cells
  //       that merely differ from the band mean, producing both false
  //       passes in tests and false failures on real dark photos).
  // Texture is measured at a slightly larger lag (2 steps) so smooth but
  // real photo gradients (sky, shaded leaves) still register as active
  // when combined with panel separation.
  const step = 5;
  const cols = Math.max(1, Math.floor((innerX1 - innerX0) / step));
  const rows = Math.max(1, Math.floor((innerY1 - innerY0) / step));
  const grid = [];
  for (let r = 0; r < rows; r += 1) {
    const rowVals = [];
    for (let c = 0; c < cols; c += 1) {
      const x = innerX0 + c * step;
      const y = innerY0 + r * step;
      const v = luminanceAt(frame, x, y);
      const rgb = rgbAt(frame, x, y);
      const rightRgb = rgbAt(frame, Math.min(frame.width - 1, x + step * 2), y);
      const belowRgb = rgbAt(frame, x, Math.min(frame.height - 1, y + step * 2));
      const right = luminanceAt(frame, Math.min(frame.width - 1, x + step * 2), y);
      const below = luminanceAt(frame, x, Math.min(frame.height - 1, y + step * 2));
      // Texture in RGB (catches isoluminant color edges) OR luminance.
      const textured =
        Math.abs(v - right) > 0.04 ||
        Math.abs(v - below) > 0.04 ||
        rgbDistance(rgb, rightRgb) > 0.12 ||
        rgbDistance(rgb, belowRgb) > 0.12;
      // Departure from the panel in full RGB, OR the older luminance test.
      const departs = rgbDistance(rgb, bgRgb) > 0.22 || Math.abs(v - bg) > 0.06;
      rowVals.push({ v, rgb, textured, departs });
    }
    grid.push(rowVals);
  }
  let active = 0;
  let total = 0;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      total += 1;
      const cell = grid[r][c];
      // Flat-panel run: same row, neighbors also non-textured and panel-colored.
      const leftFlat = c > 0 && !grid[r][c - 1].textured && !grid[r][c - 1].departs;
      const rightFlat = c + 1 < cols && !grid[r][c + 1].textured && !grid[r][c + 1].departs;
      const inFlatRun = (!cell.textured && !cell.departs) || (leftFlat && rightFlat && !cell.textured);
      if (!inFlatRun && (cell.textured || cell.departs)) active += 1;
    }
  }
  const cellScore = total ? active / total : 0;

  // Connected-component signal: a real photo forms ONE large connected
  // region of active cells spanning the slot; an empty panel (or side bars
  // around a contain-fit photo) leaves the active cells as a thin central
  // island covering <80% of the slot. Flood-fill the largest 4-connected
  // active component and score its coverage.
  const visited = new Uint8Array(rows * cols);
  let largest = 0;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const idx = r * cols + c;
      if (visited[idx]) continue;
      visited[idx] = 1;
      const cell = grid[r][c];
      const leftFlat = c > 0 && !grid[r][c - 1].textured && !grid[r][c - 1].departs;
      const rightFlat = c + 1 < cols && !grid[r][c + 1].textured && !grid[r][c + 1].departs;
      const inFlatRun = (!cell.textured && !cell.departs) || (leftFlat && rightFlat && !cell.textured);
      if (inFlatRun || !(cell.textured || cell.departs)) continue;
      // BFS over active cells.
      const stack = [[r, c]];
      let size = 0;
      while (stack.length) {
        const [cr, cc] = stack.pop();
        size += 1;
        for (const [nr, nc] of [[cr - 1, cc], [cr + 1, cc], [cr, cc - 1], [cr, cc + 1]]) {
          if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
          const nidx = nr * cols + nc;
          if (visited[nidx]) continue;
          visited[nidx] = 1;
          const ncell = grid[nr][nc];
          const nLeftFlat = nc > 0 && !grid[nr][nc - 1].textured && !grid[nr][nc - 1].departs;
          const nRightFlat = nc + 1 < cols && !grid[nr][nc + 1].textured && !grid[nr][nc + 1].departs;
          const nInFlatRun = (!ncell.textured && !ncell.departs) || (nLeftFlat && nRightFlat && !ncell.textured);
          if (!nInFlatRun && (ncell.textured || ncell.departs)) stack.push([nr, nc]);
        }
      }
      if (size > largest) largest = size;
    }
  }
  const componentScore = total ? largest / total : 0;

  // Final fill estimate: a filled photo scores high on BOTH signals;
  // a contain-fit portrait photo scores high on the component signal for
  // its central island but low on total coverage, while an empty panel
  // scores ~0 on both. Take the component coverage as primary (it is the
  // physically meaningful "how much of the slot is picture"), blended
  // slightly with the cell score so low-texture-but-filled photos pass.
  return Math.max(0, Math.min(1, 0.85 * componentScore + 0.15 * cellScore));
}

/**
 * Detect a large flat text-pill rectangle inside the slot.
 *
 * A caption/title pill OVER a photo has two signatures a photo does not:
 *   1. A long horizontal run of near-identical luminance (>45% of slot
 *      width) — the pill's flat fill — that is BRIGHT or sharply different
 *      from the surrounding photo (a pill is a deliberate overlay, usually
 *      near-white or near-black, unlike the dark empty side bars of a
 *      contain-fit photo which are detected by the fill check instead).
 *   2. Sharp rectangular edges: the run starts/ends abruptly against the
 *      photo texture.
 *
 * The old detector flagged any flat run, including the empty side bars of
 * an under-filled slot (double-reporting one defect) and smooth shaded
 * foliage. We therefore only count runs whose luminance departs from the
 * slot's median photo luminance by >0.25 (a real overlay stands out from
 * the picture), and require the run to span >45% of the slot width.
 */
function hasFlatTextBlock(frame, slot) {
  const { x0, y0, x1, y1 } = slot;
  const width = x1 - x0;
  const height = y1 - y0;
  if (width <= 0 || height <= 0) return false;
  // Median photo luminance of the slot (robust center of the picture).
  const slotSamples = sampleRegion(frame, x0 + 6, y0 + 6, x1 - 6, y1 - 6, 7).sort((a, b) => a - b);
  if (!slotSamples.length) return false;
  const median = slotSamples[Math.floor(slotSamples.length / 2)];

  // Collect candidate pill rows with their run geometry. A real text pill
  // is a SHORT rectangle (height << slot height) with sharp vertical
  // edges. Two false-positive shapes must be excluded:
  //  - a solid-color photo area (flat rows spanning most of the height)
  //  - natural photo bands (sky, paper, dark vignettes) whose flat runs
  //    are long but whose luminance is CLOSE to the slot median.
  // Pill rows: run >45% width AND luminance far from median (>0.25).
  const pillRows = [];
  let totalRows = 0;
  for (let y = y0 + 6; y < y1 - 6; y += 6) {
    totalRows += 1;
    let runValue = luminanceAt(frame, x0 + 3, y);
    let run = 0;
    let best = 0;
    let bestValue = runValue;
    let bestStart = x0 + 3;
    let bestEnd = x0 + 3;
    let runStart = x0 + 3;
    for (let x = x0 + 3; x < x1 - 3; x += 3) {
      const v = luminanceAt(frame, x, y);
      if (Math.abs(v - runValue) < 0.04) {
        run += 3;
      } else {
        runValue = v;
        run = 3;
        runStart = x;
      }
      if (run > best) {
        best = run;
        bestValue = runValue;
        bestStart = runStart;
        bestEnd = runStart + run;
      }
    }
    if (best > width * 0.45 && Math.abs(bestValue - median) > 0.25) {
      pillRows.push({ y, best, bestValue, bestStart, bestEnd });
    }
  }
  if (!pillRows.length) return false;
  // Solid-color slot guard: pill rows covering most of the height mean the
  // whole slot is one flat color (fill/variance matter), not text over it.
  if (totalRows > 0 && pillRows.length / totalRows > 0.6) return false;
  // Pill band height must be a minority of the slot and reasonably compact:
  // consecutive pill rows form one band; require its span <55% of height
  // and that the band's runs share a similar luminance (one pill fill).
  // Natural horizon bands (sky/roofs/pavement in a street photo) also form
  // a compact band, but they sit at the TOP of the slot (scene background)
  // rather than in the middle where overlays land, and their run starts
  // at the slot's left edge (full-bleed), whereas a pill is inset with
  // photo visible on both sides. Require BOTH: band not touching the top
  // edge region AND at least one side margin of photo texture.
  const ys = pillRows.map((r) => r.y);
  const bandSpan = Math.max(...ys) - Math.min(...ys) + 6;
  if (bandSpan > height * 0.55) return false;
  const bandValues = pillRows.map((r) => r.bestValue);
  const bandSpread = Math.max(...bandValues) - Math.min(...bandValues);
  if (bandSpread > 0.12) return false; // not one uniform pill fill
  // Sharp vertical edges: the band must start/end abruptly — rows just
  // outside the band should NOT also be flat at the same luminance.
  const topY = Math.min(...ys);
  const bottomY = Math.max(...ys);
  const edgeLuma = (y) => {
    if (y < y0 + 6 || y > y1 - 6) return null;
    let runValue = luminanceAt(frame, x0 + 3, y);
    let run = 0;
    let best = 0;
    for (let x = x0 + 3; x < x1 - 3; x += 3) {
      const v = luminanceAt(frame, x, y);
      if (Math.abs(v - runValue) < 0.04) run += 3;
      else { runValue = v; run = 3; }
      if (run > best) best = run;
    }
    return best > width * 0.45 ? runValue : null;
  };
  const above = edgeLuma(topY - 6);
  const below = edgeLuma(bottomY + 6);
  const bandLuma = bandValues[0];
  const sharpEdge = (above === null || Math.abs(above - bandLuma) > 0.12) &&
    (below === null || Math.abs(below - bandLuma) > 0.12);
  if (!sharpEdge) return false;
  // Horizon/full-bleed guard: a band whose runs span edge-to-edge (photo
  // margin <8% on BOTH sides) is scene background (sky/roofs/pavement/wall),
  // not an overlay pill — real pills are inset with photo visible beside
  // them. The earlier top-only guard missed mid-slot full-bleed bands
  // (sea/roof lines), so both margins are now required to be tiny.
  const avgStartOffset = pillRows.reduce((s, r) => s + (r.bestStart - x0), 0) / pillRows.length;
  const avgEndOffset = pillRows.reduce((s, r) => s + (r.bestEnd - x0), 0) / pillRows.length;
  const fullBleedBoth =
    avgStartOffset < width * 0.08 && width - avgEndOffset < width * 0.08;
  if (fullBleedBoth) return false;
  return pillRows.length >= 3;
}

function isPortrait(width, height) {
  return height > width;
}

/**
 * Compute the media slot rectangle (normalized 0..1) for a scene layout,
 * mirroring EducationalVideo.tsx geometry:
 *  - split-media landscape: right panel ≈ x 0.55..0.95, y 0.15..0.80
 *    (grid 1.05fr/0.95fr with 7.5% side padding, panel height 78%)
 *  - split-media portrait: panel under the text ≈ x 0.07..0.93, y 0.38..0.68
 *  - fullscreen / hero media: the whole frame behind a gradient overlay
 *  - diagram / text layouts without media: no slot (null)
 * RTL does not move the grid (gridTemplateColumns is physical), so the slot
 * stays on the same side.
 */
export function mediaSlotFor(scene, portrait, frameDims) {
  const layout = String(scene?.layout ?? "");
  const hasMedia = Boolean(scene?.assetUrl || scene?.mediaSrc);
  // Diagram scenes render programmatically (no background photo slot) —
  // the same rule the renderer now enforces (backgroundMediaVisible).
  const isDiagram = scene?.kind === "diagram" || Boolean(scene?.diagramType) || layout === "diagram-visual";
  if (isDiagram) return null;
  if (layout === "split-media") {
    // RTL flips the grid order visually: in RTL documents the media column
    // is the FIRST grid track (left side). Mirror the renderer's detection
    // EXACTLY (EducationalVideo.tsx): visible text (title/subtitle/bullets/
    // terms) with any Arabic => RTL; otherwise weighted narration
    // (Arabic >=20 chars and >=50% of Latin). Narration lives in
    // `narration` on Remotion scenes and `description` on plan scenes.
    // A stray scene.rtl flag is ignored by the renderer, so ignore it here.
    const visible = `${scene?.title ?? ""} ${scene?.subtitle ?? ""} ${(scene?.bullets ?? []).join(" ")} ${(scene?.terms ?? []).map((t) => t?.term ?? "").join(" ")}`;
    let rtl;
    if (/[\u0600-\u06FF]/.test(visible)) {
      rtl = true;
    } else {
      const narrationText = String(scene?.narration ?? scene?.description ?? "");
      const arabicChars = (narrationText.match(/[\u0600-\u06FF]/g) || []).length;
      const latinChars = (narrationText.match(/[A-Za-z]/g) || []).length;
      rtl = arabicChars >= 20 && arabicChars >= latinChars * 0.5;
    }
    if (portrait) {
      return { x0: 0.08, y0: 0.40, x1: 0.92, y1: 0.66 };
    }
    // Vertical geometry must mirror the renderer EXACTLY, including the
    // caption reserve. In EducationalVideo.tsx the container padding is
    // `6.5% 7.5% <reserve>` where CSS padding percentages resolve against
    // the container WIDTH (not height): big captions reserve 23% of width
    // (=41% of height at 16:9), so the 78%-height panel ends near y=0.54,
    // not 0.72. The old fixed y1=0.72 sampled scene background BELOW the
    // panel and flagged it as a text block over the picture.
    // Scenes with no caption information at all (hand-built synthetics)
    // keep the legacy approximation.
    let slotY0 = 0.15;
    let slotY1 = 0.72;
    const captionInfoKnown =
      scene?.captions !== undefined || scene?.description !== undefined ||
      scene?.captionStyle !== undefined || scene?.showCaptions !== undefined;
    if (captionInfoKnown) {
      const aspect = frameDims && frameDims.height > 0 ? frameDims.width / frameDims.height : 16 / 9;
      const captionsOn = scene?.showCaptions !== false &&
        Boolean((Array.isArray(scene?.captions) && scene.captions.length) || String(scene?.description ?? "").trim());
      const reservePct = !captionsOn ? 0 : scene?.captionStyle === "big" ? 0.23 : 0.115;
      const captionsAtTop = scene?.captionPosition === "top";
      const padTop = (captionsAtTop ? reservePct : 0.065) * aspect;
      const padBot = (captionsAtTop ? 0.065 : reservePct) * aspect;
      const contentH = Math.max(0.05, 1 - padTop - padBot);
      const panelH = 0.78 * contentH;
      slotY0 = padTop + (contentH - panelH) / 2;
      slotY1 = slotY0 + panelH;
    }
    // LTR: panel is second track (right). RTL: panel is first track (left).
    return rtl
      ? { x0: 0.07, y0: slotY0, x1: 0.47, y1: slotY1 }
      : { x0: 0.53, y0: slotY0, x1: 0.93, y1: slotY1 };
  }
  if (hasMedia && (layout === "fullscreen-cinematic" || layout === "hero-title" || layout === "")) {
    // The photo covers the whole frame, but the title/subtitle/karaoke text
    // sits in the middle band. Checking fill over the entire frame would
    // count that text as "not photo". Sample only the photo-only strips:
    // top strip above the title and bottom strip below the captions.
    // Fill is evaluated on the union of both strips (see auditFrame).
    return { x0: 0.04, y0: 0.04, x1: 0.96, y1: 0.96, backgroundPhoto: true };
  }
  if (hasMedia) {
    // Background-photo layouts (quote/recap with media): photo is behind text.
    return { x0: 0.04, y0: 0.04, x1: 0.96, y1: 0.50 };
  }
  return null;
}

/**
 * WCAG-style relative luminance of an sRGB gray value (0..1).
 * Used for the title-over-photo contrast check: text is white, so the
 * effective background behind the title (photo darkened by the gradient
 * overlay) must stay dark enough for white text to read.
 */
function relativeLuminance(gray) {
  const c = Math.max(0, Math.min(1, gray));
  const linear = c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return linear;
}

function contrastRatio(l1, l2) {
  const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

function toPixels(slot, width, height) {
  return {
    x0: Math.round(slot.x0 * width),
    y0: Math.round(slot.y0 * height),
    x1: Math.round(slot.x1 * width),
    y1: Math.round(slot.y1 * height)
  };
}

/**
 * Audit one rendered frame for one scene.
 * Returns { checks: {...}, issues: [...] }.
 */
export function auditFrame(frame, scene, options = {}) {
  const issues = [];
  const checks = {};
  const portrait = options.portrait ?? isPortrait(frame.width, frame.height);
  const layout = String(scene?.layout ?? "");
  const isDiagram = scene?.kind === "diagram" || Boolean(scene?.diagramType);
  const slotNorm = mediaSlotFor(scene, portrait, frame);

  // Whole-frame sanity: not blank, not a single flat color.
  const whole = sampleRegion(frame, 0, 0, frame.width, frame.height, 8);
  const wholeStats = stats(whole);
  checks.frameVariance = Number(wholeStats.variance.toFixed(4));
  checks.frameMeanLuma = Number(wholeStats.mean.toFixed(3));
  if (wholeStats.variance < 0.0015) {
    issues.push("frame is (near-)blank or a single flat color");
  }
  if (wholeStats.max - wholeStats.min < 0.08) {
    issues.push("frame has almost no luminance range (broken/flat render)");
  }

  if (layout === "split-media") {
    if (!slotNorm) {
      issues.push("split-media layout without a media slot");
    } else if (!scene?.assetUrl && !scene?.mediaSrc) {
      issues.push("split-media layout but scene carries no media — the slot would render empty");
    }
  }

  // Effective slot for fill/text checks. Background-photo layouts render
  // the photo behind title text, so fill must be judged on the photo-only
  // strips (top + bottom), not the text band in the middle.
  const effectiveSlot = (slotNorm) => {
    if (!slotNorm?.backgroundPhoto) return slotNorm;
    return { ...slotNorm, backgroundPhoto: false, _strips: true };
  };

  if (slotNorm) {
    const slotPx = toPixels(slotNorm, frame.width, frame.height);
    const slotValues = sampleRegion(frame, slotPx.x0, slotPx.y0, slotPx.x1, slotPx.y1, 5);
    const slotStats = stats(slotValues);
    checks.slotVariance = Number(slotStats.variance.toFixed(4));
    // Flatness must judge the same region fill/text checks judge: for
    // background-photo layouts that is the photo-only strips, not the
    // full slot (whose middle band is legitimately title text).
    let effectiveSlotVariance = slotStats.variance;

    if (slotNorm.backgroundPhoto) {
      // Background-photo layouts: the photo fills the frame behind a
      // gradient overlay + centered title. Fill must be judged on the
      // photo-only strips (top above the title band, bottom below the
      // captions) because the middle band is legitimately text.
      //
      // Panel-separation is meaningless for edge-touching strips (the
      // "outside" band IS photo), so score strips by texture + variance
      // only: a strip is filled when its cells show photo texture
      // anywhere, which the connected-component signal already measures
      // once the panel reference is removed. We therefore evaluate the
      // full-frame slot but restrict the grid to the two strips via
      // masked rects, using the same slotFillRatio machinery with a
      // large inset that pushes samples off the frame border.
      const topStrip = {
        x0: slotPx.x0, y0: slotPx.y0,
        x1: slotPx.x1, y1: Math.round(frame.height * 0.18)
      };
      const bottomStrip = {
        x0: slotPx.x0, y0: Math.round(frame.height * 0.82),
        x1: slotPx.x1, y1: slotPx.y1
      };
      const stripFill = (strip) => {
        // Multi-lag texture fill. A real landscape photo (even shaded
        // hills under a dark gradient overlay) varies at SOME scale:
        // cell steps at lag 5px miss smooth slopes, so we test lags
        // 10/25/60/140px in RGB and count a cell active when ANY scale
        // shows change. A flat overlay/missing-photo strip is inactive
        // at every scale AND lacks wide-range luminance spread; a real
        // smooth photo still spans a broad gradient across the strip.
        // Fraction active (any lag) = fill estimate, boosted by the
        // strip's own luminance range when texture is uniformly smooth.
        const step = 5;
        const lags = [10, 25, 60, 140];
        let active = 0;
        let total = 0;
        for (let y = strip.y0 + 6; y < strip.y1 - 6; y += step) {
          for (let x = strip.x0 + 6; x < strip.x1 - 6; x += step) {
            total += 1;
            const rgb = rgbAt(frame, x, y);
            let hit = false;
            for (const lag of lags) {
              if (hit) break;
              const rightRgb = rgbAt(frame, Math.min(frame.width - 1, x + lag), y);
              const belowRgb = rgbAt(frame, x, Math.min(frame.height - 1, y + lag));
              if (rgbDistance(rgb, rightRgb) > 0.10 || rgbDistance(rgb, belowRgb) > 0.10) hit = true;
            }
            if (hit) active += 1;
          }
        }
        const textureScore = total ? active / total : 0;
        // Wide-range smooth-photo rescue: sampled luminance range across
        // the strip. A genuine smooth landscape still spans light-to-dark
        // hills (range >0.25); a flat missing-photo strip collapses to a
        // narrow band (<0.08). Blend so smooth-but-real photos pass while
        // truly flat strips stay near zero.
        const stripValues = sampleRegion(frame, strip.x0, strip.y0, strip.x1, strip.y1, 7);
        const sStats = stats(stripValues);
        const rangeScore = Math.max(0, Math.min(1, ((sStats.max - sStats.min) - 0.08) / 0.3));
        return Math.max(0, Math.min(1, 0.7 * textureScore + 0.3 * rangeScore));
      };
      const topFill = stripFill(topStrip);
      const bottomFill = stripFill(bottomStrip);
      const stripStats = stats([
        ...sampleRegion(frame, topStrip.x0, topStrip.y0, topStrip.x1, topStrip.y1, 5),
        ...sampleRegion(frame, bottomStrip.x0, bottomStrip.y0, bottomStrip.x1, bottomStrip.y1, 5)
      ]);
      checks.topStripFillRatio = Number(topFill.toFixed(3));
      checks.bottomStripFillRatio = Number(bottomFill.toFixed(3));
      checks.slotFillRatio = Number(Math.min(topFill, bottomFill).toFixed(3));
      checks.slotVariance = Number(stripStats.variance.toFixed(4));
      effectiveSlotVariance = stripStats.variance;
      checks.slotTextBlock = false; // strips contain no text by construction
    } else {
      checks.slotFillRatio = Number(slotFillRatio(frame, slotPx).toFixed(3));
      checks.slotTextBlock = hasFlatTextBlock(frame, slotPx);
    }

    // Flatness must use RGB variance too: a smooth isoluminant color photo
    // (fill=1.0 on the RGB-aware score) has ~0 luminance variance but real
    // chromatic variance. Only fail when BOTH luminance and RGB variance
    // are negligible — i.e. the slot is a single flat color.
    const rgbVariance = (() => {
      const step = 7;
      const rs = [];
      const gs = [];
      const bs = [];
      const regions = slotNorm.backgroundPhoto
        ? [
            { x0: slotPx.x0, y0: slotPx.y0, x1: slotPx.x1, y1: Math.round(frame.height * 0.18) },
            { x0: slotPx.x0, y0: Math.round(frame.height * 0.82), x1: slotPx.x1, y1: slotPx.y1 }
          ]
        : [slotPx];
      for (const region of regions) {
        for (let y = region.y0 + 6; y < region.y1 - 6; y += step) {
          for (let x = region.x0 + 6; x < region.x1 - 6; x += step) {
            const [r, g, b] = rgbAt(frame, x, y);
            rs.push(r / 255);
            gs.push(g / 255);
            bs.push(b / 255);
          }
        }
      }
      if (!rs.length) return 0;
      return stats(rs).variance + stats(gs).variance + stats(bs).variance;
    })();
    checks.slotRgbVariance = Number(rgbVariance.toFixed(4));
    if (effectiveSlotVariance < 0.002 && rgbVariance < 0.004) {
      issues.push("media slot is flat/empty (no photo texture detected)");
    }
    // Fill threshold calibrated on real renders: genuinely empty slots
    // score <=0.55, contain-fit portrait photos <=0.65, while filled
    // low-texture photos (shaded foliage) measure ~0.68-0.74 on the blended
    // component+cell score because large smooth leaf areas neither depart
    // strongly from the dark panel nor show cell-scale texture. 0.65 keeps
    // the empty/contain failures out while letting filled photos through;
    // the flat-variance check above still catches truly empty panels.
    // Background-photo strips use multi-lag texture + wide-range rescue, so
    // their scale differs: a filled shaded-hills strip under the gradient
    // overlay measures ~0.43 (top) / ~0.50 (bottom) — the overlay darkens
    // and compresses exactly the signal being measured — while a flat
    // missing-photo strip scores ~0.05-0.10. Bar at 0.40 for strips only;
    // split-media panels keep the strict 0.65 bar.
    const fillThreshold = slotNorm.backgroundPhoto ? 0.4 : 0.65;
    if (checks.slotFillRatio < fillThreshold) {
      issues.push(`media slot only ${Math.round(checks.slotFillRatio * 100)}% filled — empty bars or missing photo (contain-fit portrait source?)`);
    }
    if (checks.slotTextBlock) {
      issues.push("large flat text block detected inside the media slot (text covering the picture)");
    }

    // Contrast gate (background-photo layouts only): white title/karaoke text
    // is drawn over the photo+gradient. Sample the title band (upper fifth)
    // and require the 75th-percentile luminance to stay dark enough that
    // white text keeps >= 3.0 contrast (large text). Bright photos behind
    // text fail here instead of shipping unreadable.
    const isBackgroundLayout =
      layout === "fullscreen-cinematic" || layout === "hero-title" || layout === "" ||
      layout === "quote-spotlight" || layout === "recap-checklist";
    if (isBackgroundLayout && slotNorm) {
      const bandValues = sampleRegion(
        frame,
        Math.round(frame.width * 0.06), Math.round(frame.height * 0.06),
        Math.round(frame.width * 0.94), Math.round(frame.height * 0.26), 5
      ).sort((a, b) => a - b);
      if (bandValues.length) {
        const p75 = bandValues[Math.floor(bandValues.length * 0.75)] ?? 0;
        const ratio = contrastRatio(relativeLuminance(1), relativeLuminance(p75));
        checks.titleBandP75Luma = Number(p75.toFixed(3));
        checks.titleContrast = Number(ratio.toFixed(2));
        if (ratio < 3.0) {
          issues.push(`title-over-photo contrast too low (${ratio.toFixed(2)} < 3.0) — text may be unreadable over the picture`);
        }
      }
    }
  } else if (!isDiagram) {
    // Text-only scenes still need a non-empty visual: title + bullets area.
    const upper = sampleRegion(frame, Math.round(frame.width * 0.08), Math.round(frame.height * 0.08), Math.round(frame.width * 0.92), Math.round(frame.height * 0.45), 8);
    if (stats(upper).variance < 0.001) {
      issues.push("content area is flat — title/bullets missing or invisible");
    }
  }

  // Vocabulary cards: term pictures must be present and non-flat.
  if (scene?.diagramType === "vocabulary" && Array.isArray(scene.terms)) {
    const withImg = scene.terms.filter((t) => t && typeof t.imageUrl === "string" && t.imageUrl.trim());
    checks.vocabTermsWithImage = withImg.length;
    checks.vocabTermsTotal = scene.terms.length;
    if (options.requireTermImages && withImg.length < scene.terms.length) {
      issues.push(`vocabulary: only ${withImg.length}/${scene.terms.length} terms have pictures`);
    }
  }

  return { checks, issues };
}

/**
 * Scene start times from the plan (same rule as the renderer:
 * max(mm:ss duration, audio duration + 0.4s tail)).
 */
export function sceneWindows(planScenes) {
  const windows = [];
  let offset = 0;
  for (const scene of planScenes) {
    const match = /^(\d{1,4}):(\d{2})$/.exec(String(scene?.duration ?? ""));
    const manual = match ? Number(match[1]) * 60 + Number(match[2]) : 0;
    const audio = Number.isFinite(Number(scene?.audioDurationSec)) ? Number(scene.audioDurationSec) + 0.4 : 0;
    const dur = Math.max(1, manual, audio);
    windows.push({ scene, startSec: offset, durationSec: dur, midSec: offset + dur / 2 });
    offset += dur;
  }
  return windows;
}

/**
 * Full audit: extract a mid-scene frame per scene and run auditFrame.
 * options: { videoPath, plan, ffmpegPath, ffprobePath, sampleWidth=480,
 *            requireTermImages=false, workDir }
 */
export async function auditVideoScenes(options) {
  const { videoPath, plan, ffmpegPath, ffprobePath } = options;
  const sampleWidth = options.sampleWidth ?? 480;
  const meta = await probeVideo(ffprobePath, videoPath);
  const portrait = meta.height > meta.width;
  const windows = sceneWindows(plan.scenes || []);
  const results = [];

  for (const win of windows) {
    const at = Math.min(Math.max(0.5, win.midSec), Math.max(0.5, meta.durationSec - 0.5));
    let frame;
    try {
      frame = await extractFrameRgb(ffmpegPath, videoPath, at, sampleWidth);
    } catch (error) {
      results.push({
        sceneId: win.scene?.id ?? null,
        atSec: Number(at.toFixed(2)),
        checks: {},
        issues: [`frame extraction failed: ${error.message}`]
      });
      continue;
    }
    const { checks, issues } = auditFrame(frame, win.scene, {
      portrait,
      requireTermImages: options.requireTermImages === true
    });
    results.push({
      sceneId: win.scene?.id ?? null,
      title: win.scene?.title ?? "",
      atSec: Number(at.toFixed(2)),
      checks,
      issues
    });
  }

  const failed = results.filter((r) => r.issues.length > 0);
  return {
    ok: failed.length === 0,
    video: { path: videoPath, durationSec: meta.durationSec, width: meta.width, height: meta.height },
    portrait,
    scenes: results,
    summary: {
      total: results.length,
      failed: failed.length,
      passed: results.length - failed.length,
      issues: failed.flatMap((r) => r.issues)
    }
  };
}

/** Default ffmpeg/ffprobe discovery (compositor tools, same rule as the renderer). */
export function defaultToolPaths(cwd = process.cwd()) {
  const dirName = process.platform === "win32" ? "compositor-win32-x64-msvc" : process.platform === "darwin" ? "compositor-darwin-arm64" : "compositor-linux-x64-gnu";
  const ext = process.platform === "win32" ? ".exe" : "";
  // Module-relative first (same rule as the renderer and scene-detect),
  // then the legacy cwd-relative candidate, then bare PATH names.
  const moduleRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
  const pick = (tool) => {
    const candidates = [
      path.join(moduleRoot, "node_modules", "@remotion", dirName, tool + ext),
      path.join(cwd, "node_modules", "@remotion", dirName, tool + ext)
    ];
    for (const candidate of candidates) {
      if (fsSync.existsSync(candidate)) return candidate;
    }
    return tool;
  };
  return { ffmpegPath: pick("ffmpeg"), ffprobePath: pick("ffprobe") };
}

export async function ensureWorkDir(dir) {
  const target = dir || path.join(os.tmpdir(), "lecture-studio-qa-" + Date.now());
  await fs.mkdir(target, { recursive: true });
  return target;
}
