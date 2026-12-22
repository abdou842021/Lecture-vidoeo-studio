/**
 * Silence detection + rough-cut trimming for narration/source audio
 * (auto-editor essence, free and local).
 *
 * Detects silent ranges with ffmpeg's silencedetect filter, builds the
 * complementary "keep" ranges (shrinking each silence by a small breath
 * padding so cuts do not clip words), and can apply them with
 * atrim/trim + concat through a filter script file (Windows argv quoting
 * mangles inline filter expressions, so the graph lives in a temp file).
 *
 * Usage:
 *   node video-engine/silence-trim.mjs <media> [--noise-db -40]
 *     [--min-duration 0.4] [--padding 0.08] [--out keep.json]
 *     [--apply output.mp4]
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

const round3 = (v) => Math.round(v * 1000) / 1000;

export function parseSilences(stderrText, durationSec) {
  const events = [];
  for (const m of String(stderrText).matchAll(/silence_(start|end):\s*([0-9.]+)/g)) {
    const at = Number(m[2]);
    if (Number.isFinite(at)) events.push({ type: m[1], at });
  }
  const ranges = [];
  let openStart = null;
  for (const ev of events) {
    if (ev.type === "start" && openStart === null) openStart = ev.at;
    else if (ev.type === "end" && openStart !== null) {
      ranges.push({ start: openStart, end: ev.at });
      openStart = null;
    }
  }
  if (openStart !== null && Number.isFinite(durationSec)) {
    ranges.push({ start: openStart, end: durationSec });
  }
  return ranges;
}

export function buildKeepRanges(durationSec, silences, options = {}) {
  const minSilenceSec = Number.isFinite(Number(options.minSilenceSec)) ? Math.max(0, Number(options.minSilenceSec)) : 0.4;
  const paddingSec = Number.isFinite(Number(options.paddingSec)) ? Math.max(0, Number(options.paddingSec)) : 0.08;
  const duration = Math.max(0, Number(durationSec) || 0);
  const kept = [];
  let cursor = 0;
  const sorted = [...(silences ?? [])].sort((a, b) => a.start - b.start);
  for (const s of sorted) {
    const start = Math.max(0, Number(s.start) || 0);
    const end = Math.min(duration, Number(s.end) || 0);
    if (end - start < minSilenceSec) continue;
    const cutStart = start + paddingSec;
    const resume = end - paddingSec;
    if (resume <= cutStart) continue;
    if (cutStart > cursor) kept.push([cursor, cutStart]);
    cursor = Math.max(cursor, resume);
  }
  if (cursor < duration) kept.push([cursor, duration]);
  return kept
    .filter(([a, b]) => b - a > 0.01)
    .map(([a, b], index) => ({
      index,
      startSec: round3(a),
      endSec: round3(b),
      durationSec: round3(b - a),
    }));
}

async function probeDurationSec(ffprobePath, input) {
  const { stdout } = await execFileAsync(ffprobePath, [
    "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", input,
  ]);
  const value = Number(String(stdout).trim().split(/[\s,]+/)[0]);
  if (!Number.isFinite(value) || value <= 0) throw new Error(`Could not probe duration of ${input}`);
  return value;
}

export async function detectSilences(input, options = {}) {
  const noiseDb = Number.isFinite(Number(options.noiseDb)) ? Number(options.noiseDb) : -40;
  const minDurationSec = Number.isFinite(Number(options.minDurationSec)) ? Math.max(0, Number(options.minDurationSec)) : 0.4;
  const paddingSec = Number.isFinite(Number(options.paddingSec)) ? Math.max(0, Number(options.paddingSec)) : 0.08;
  const ffmpegPath = compositorTool("ffmpeg");
  const ffprobePath = compositorTool("ffprobe");
  const durationSec = await probeDurationSec(ffprobePath, input);
  const { stderr } = await execFileAsync(ffmpegPath, [
    "-nostats",
    "-i", input,
    "-vn",
    "-af", `silencedetect=noise=${noiseDb}dB:d=${minDurationSec}`,
    "-f", "null", "-c:a", "aac", "-",
  ], { maxBuffer: 32 * 1024 * 1024 });
  const silences = parseSilences(stderr, durationSec);
  const keepRanges = buildKeepRanges(durationSec, silences, { minSilenceSec: minDurationSec, paddingSec });
  return {
    input: path.basename(String(input)),
    durationSec: round3(durationSec),
    noiseDb,
    minDurationSec,
    paddingSec,
    silencesRemoved: silences
      .filter((s) => s.end - s.start >= minDurationSec)
      .map((s) => ({ startSec: round3(s.start), endSec: round3(s.end), durationSec: round3(s.end - s.start) })),
    keepRanges,
    keptDurationSec: round3(keepRanges.reduce((a, r) => a + r.durationSec, 0)),
  };
}

export async function applyKeepRanges(input, output, keepRanges) {
  if (!keepRanges?.length) throw new Error("No keep ranges to apply");
  const ffmpegPath = compositorTool("ffmpeg");
  const ext = path.extname(String(output)).toLowerCase().replace(".", "");
  const audioOnly = ext === "mp3" || ext === "m4a" || ext === "wav" || ext === "ogg";
  const lines = [];
  keepRanges.forEach((r, i) => {
    if (!audioOnly) lines.push(`[0:v]trim=start=${r.startSec}:end=${r.endSec},setpts=N/FRAME_RATE/TB[v${i}]`);
    lines.push(`[0:a]atrim=start=${r.startSec}:end=${r.endSec},asetpts=N/SR/TB[a${i}]`);
  });
  const ins = keepRanges.map((_, i) => (audioOnly ? `[a${i}]` : `[v${i}][a${i}]`)).join("");
  lines.push(audioOnly ? `${ins}concat=n=${keepRanges.length}:v=0:a=1[out]` : `${ins}concat=n=${keepRanges.length}:v=1:a=1[outv][outa]`);
  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "silence-trim-"));
  try {
    const graphPath = path.join(tmpDir, "filter.txt");
    await fs.promises.writeFile(graphPath, lines.join(";\n") + "\n", "utf8");
    const args = [
      "-nostats", "-y",
      "-i", input,
      "-filter_complex_script", graphPath,
    ];
    if (audioOnly) {
      args.push("-map", "[out]", "-c:a", ext === "mp3" ? "libmp3lame" : "aac", output);
    } else {
      args.push("-map", "[outv]", "-map", "[outa]", "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", output);
    }
    await execFileAsync(ffmpegPath, args, { maxBuffer: 32 * 1024 * 1024 });
  } finally {
    await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
  return output;
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (invokedDirectly) {
  const argv = process.argv.slice(2);
  const positional = [];
  let noiseDb = -40;
  let minDurationSec = 0.4;
  let paddingSec = 0.08;
  let outPath;
  let applyPath;
  for (let i = 0; i < argv.length; i++) {
    const raw = String(argv[i]);
    if (raw === "--noise-db") noiseDb = Number(argv[++i]);
    else if (raw.startsWith("--noise-db=")) noiseDb = Number(raw.slice("--noise-db=".length));
    else if (raw === "--min-duration") minDurationSec = Number(argv[++i]);
    else if (raw.startsWith("--min-duration=")) minDurationSec = Number(raw.slice("--min-duration=".length));
    else if (raw === "--padding") paddingSec = Number(argv[++i]);
    else if (raw.startsWith("--padding=")) paddingSec = Number(raw.slice("--padding=".length));
    else if (raw === "--out") outPath = String(argv[++i]);
    else if (raw.startsWith("--out=")) outPath = raw.slice("--out=".length);
    else if (raw === "--apply") applyPath = String(argv[++i]);
    else if (raw.startsWith("--apply=")) applyPath = raw.slice("--apply=".length);
    else if (raw.startsWith("-")) throw new Error("Unknown option: " + raw);
    else positional.push(raw);
  }
  const input = positional[0];
  if (!input) {
    console.error("Usage: node video-engine/silence-trim.mjs <media> [--noise-db -40] [--min-duration 0.4] [--padding 0.08] [--out keep.json] [--apply output]");
    process.exit(2);
  }
  const result = await detectSilences(input, { noiseDb, minDurationSec, paddingSec });
  if (applyPath) {
    await applyKeepRanges(input, applyPath, result.keepRanges);
    console.log(`trimmed -> ${applyPath} (kept ${result.keptDurationSec}s of ${result.durationSec}s)`);
  }
  const json = JSON.stringify(result, null, 2);
  if (outPath) {
    await fs.promises.writeFile(outPath, json + "\n", "utf8");
    console.log(`silences=${result.silencesRemoved.length} keepRanges=${result.keepRanges.length} -> ${outPath}`);
  } else if (!applyPath) {
    console.log(json);
  }
}
