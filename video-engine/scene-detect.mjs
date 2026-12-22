/**
 * Source-video scene detection (PySceneDetect essence, ffmpeg-native).
 *
 * Splits a source video into scene segments by mean absolute frame
 * difference on a tiny decoded stream, printing JSON segments with
 * start/end seconds. This is the
 * first half of the NarratoAI/OpenShorts workflow: detect the cuts in
 * long footage, then map narration scenes onto exact source ranges
 * (see mediaStartSec/mediaEndSec trim fields in the renderer).
 *
 * Usage:
 *   node video-engine/scene-detect.mjs <video.mp4> [--threshold 0.45]
 *     [--min-duration 1] [--out segments.json]
 */
import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const execFileAsync = promisify(execFile);

function compositorTool(name) {
  const dirName = process.platform === "win32" ? "compositor-win32-x64-msvc" : process.platform === "darwin" ? "compositor-darwin-arm64" : "compositor-linux-x64-gnu";
  const candidate = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "node_modules", "@remotion", dirName, `${name}${process.platform === "win32" ? ".exe" : ""}`);
  return fs.existsSync(candidate) ? candidate : name;
}

export function parseSceneCuts(stderrText) {
  const times = [];
  for (const m of String(stderrText).matchAll(/pts_time:([0-9.]+)/g)) {
    const t = Number(m[1]);
    if (Number.isFinite(t)) times.push(Math.round(t * 1000) / 1000);
  }
  return [...new Set(times)].sort((a, b) => a - b);
}

export function segmentVideo(durationSec, cuts, minDurationSec = 1) {
  const duration = Math.max(0, Number(durationSec) || 0);
  const kept = [];
  let last = 0;
  for (const cut of cuts) {
    if (cut <= 0.25 || cut >= duration - 0.25) continue;
    if (cut - last < minDurationSec) continue;
    kept.push(cut);
    last = cut;
  }
  // Drop a trailing cut that would leave a sliver segment.
  if (kept.length && duration - kept[kept.length - 1] < minDurationSec) kept.pop();
  const bounds = [0, ...kept, duration];
  const segments = [];
  for (let i = 0; i < bounds.length - 1; i++) {
    segments.push({
      index: i,
      startSec: Math.round(bounds[i] * 1000) / 1000,
      endSec: Math.round(bounds[i + 1] * 1000) / 1000,
      durationSec: Math.round((bounds[i + 1] - bounds[i]) * 1000) / 1000,
    });
  }
  return segments;
}

async function probeDurationSec(ffprobePath, input) {
  const { stdout } = await execFileAsync(ffprobePath, [
    "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", input,
  ]);
  const value = Number(String(stdout).trim().split(/[\s,]+/)[0]);
  if (!Number.isFinite(value) || value <= 0) throw new Error(`Could not probe duration of ${input}`);
  return value;
}

async function probeFps(ffprobePath, input) {
  try {
    const { stdout } = await execFileAsync(ffprobePath, [
      "-v", "error", "-select_streams", "v:0",
      "-show_entries", "stream=avg_frame_rate,r_frame_rate",
      "-of", "csv=p=0", input,
    ]);
    for (const part of String(stdout).split(/[\s,]+/)) {
      const m = /^(\d+)\/(\d+)$/.exec(part.trim());
      if (m) {
        const v = Number(m[1]) / Math.max(1, Number(m[2]));
        if (v > 0) return v;
      }
      const n = Number(part);
      if (Number.isFinite(n) && n > 0) return n;
    }
  } catch { /* fall through to the 30fps default */ }
  return 30;
}

export async function detectScenes(input, options = {}) {
  const threshold = Number.isFinite(Number(options.threshold)) ? Number(options.threshold) : 0.35;
  const minDurationSec = Number.isFinite(Number(options.minDurationSec)) ? Math.max(0, Number(options.minDurationSec)) : 1;
  const ffmpegPath = compositorTool("ffmpeg");
  const ffprobePath = compositorTool("ffprobe");
  const durationSec = await probeDurationSec(ffprobePath, input);
  const fps = await probeFps(ffprobePath, input);
  // Frame-difference detection on a tiny MJPEG stream. The bundled
  // Remotion ffmpeg lacks the select/showinfo filters and the rawvideo
  // muxer, but scale + mjpeg + image2pipe are enabled: decode at 64x36,
  // split JPEG frames, and flag frames whose mean absolute grayscale
  // difference from the previous frame exceeds the threshold.
  const W = 64;
  const H = 36;
  const cuts = [];
  const sharp = (await import("sharp")).default;
  await new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, [
      "-nostats",
      "-i", input,
      "-vf", `scale=${W}:${H}`,
      "-f", "image2pipe",
      "-c:v", "mjpeg",
      "-q:v", "5",
      "pipe:1",
    ], { windowsHide: true });
    let buf = Buffer.alloc(0);
    let prev = null;
    let frameIndex = 0;
    let stderrTail = "";
    let chain = Promise.resolve();
    let failed = null;
    const processJpeg = async (jpeg) => {
      const { data } = await sharp(jpeg).grayscale().raw().toBuffer({ resolveWithObject: true });
      if (prev) {
        let sum = 0;
        const n = Math.min(data.length, prev.length);
        for (let i = 0; i < n; i++) sum += Math.abs(data[i] - prev[i]);
        if (n > 0 && sum / (n * 255) > threshold) {
          cuts.push(Math.round((frameIndex / fps) * 1000) / 1000);
        }
      }
      prev = Buffer.from(data);
      frameIndex++;
    };
    child.stdout.on("data", (chunk) => {
      buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
      for (;;) {
        const start = buf.indexOf(Buffer.from([0xff, 0xd8]));
        if (start < 0) {
          buf = Buffer.alloc(0);
          break;
        }
        const end = buf.indexOf(Buffer.from([0xff, 0xd9]), start + 2);
        if (end < 0) {
          if (start > 0) buf = buf.subarray(start);
          break;
        }
        const jpeg = buf.subarray(start, end + 2);
        buf = buf.subarray(end + 2);
        chain = chain.then(() => processJpeg(jpeg)).catch((e) => { failed = e; });
      }
    });
    child.stderr.on("data", (c) => {
      stderrTail = (stderrTail + c.toString()).slice(-4000);
    });
    child.on("error", reject);
    child.on("close", async (code) => {
      await chain;
      if (failed) reject(failed);
      else if (code === 0) resolve();
      else reject(new Error(`ffmpeg scene detection failed (exit ${code}): ${stderrTail.trim().split(/\r?\n/).slice(-3).join(" | ") || "unknown error"}`));
    });
  });
  return {
    input: path.basename(String(input)),
    durationSec: Math.round(durationSec * 1000) / 1000,
    threshold,
    cuts,
    segments: segmentVideo(durationSec, cuts, minDurationSec),
  };
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (invokedDirectly) {
  const argv = process.argv.slice(2);
  const positional = [];
  let threshold = 0.35;
  let minDurationSec = 1;
  let outPath;
  for (let i = 0; i < argv.length; i++) {
    const raw = String(argv[i]);
    if (raw === "--threshold") threshold = Number(argv[++i]);
    else if (raw.startsWith("--threshold=")) threshold = Number(raw.slice("--threshold=".length));
    else if (raw === "--min-duration") minDurationSec = Number(argv[++i]);
    else if (raw.startsWith("--min-duration=")) minDurationSec = Number(raw.slice("--min-duration=".length));
    else if (raw === "--out") outPath = String(argv[++i]);
    else if (raw.startsWith("--out=")) outPath = raw.slice("--out=".length);
    else if (raw.startsWith("-")) throw new Error("Unknown option: " + raw);
    else positional.push(raw);
  }
  const input = positional[0];
  if (!input) {
    console.error("Usage: node video-engine/scene-detect.mjs <video.mp4> [--threshold 0.45] [--min-duration 1] [--out segments.json]");
    process.exit(2);
  }
  const result = await detectScenes(input, { threshold, minDurationSec });
  const json = JSON.stringify(result, null, 2);
  if (outPath) {
    await fs.promises.writeFile(outPath, json + "\n", "utf8");
    console.log(`segments=${result.segments.length} cuts=${result.cuts.length} -> ${outPath}`);
  } else {
    console.log(json);
  }
}
