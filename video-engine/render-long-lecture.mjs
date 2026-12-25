import fs from "node:fs/promises";
import fsSync from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import {
  buildPlan,
  cleanWordTimings,
  countNarrationWords,
  normalizeVisualCues,
  parseCliArgs,
  runImagesStage,
  runTtsStage
} from "./plan-utils.mjs";
import { validatePlanMediaAsync } from "./media-qa.mjs";
import { auditVideoScenes } from "./scene-qa.mjs";

const FPS = 30;
const configuredChunkSeconds = Number(process.env.RENDER_CHUNK_MAX_SEC);
const MAX_CHUNK_SECONDS = Number.isInteger(configuredChunkSeconds) && configuredChunkSeconds >= 5 && configuredChunkSeconds <= 300
  ? configuredChunkSeconds
  : 300;
const configuredConcurrency = Number(process.env.RENDER_CONCURRENCY || 2);
const browserExecutable = process.env.REMOTION_BROWSER_EXECUTABLE?.trim() || undefined;
const RENDER_CONCURRENCY = Number.isInteger(configuredConcurrency)
  ? Math.max(1, Math.min(4, configuredConcurrency))
  : 2;

// Prefer Remotion's bundled compositor ffmpeg/ffprobe when present so
// concat/probe steps work on hosts without FFmpeg on PATH; bare names
// remain the fallback (system FFmpeg is still honored when installed).
const compositorTool = (name) => {
  const dirName = process.platform === "win32" ? "compositor-win32-x64-msvc" : process.platform === "darwin" ? "compositor-darwin-arm64" : "compositor-linux-x64-gnu";
  const fileName = name + (process.platform === "win32" ? ".exe" : "");
  // Module-relative first (works from any cwd, same rule as scene-detect /
  // silence-trim), then cwd-relative for legacy launches, then PATH.
  const candidates = [
    path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "node_modules", "@remotion", dirName, fileName),
    path.join(process.cwd(), "node_modules", "@remotion", dirName, fileName)
  ];
  for (const candidate of candidates) {
    try { if (fsSync.existsSync(candidate)) return candidate; } catch { /* try next */ }
  }
  return name;
};
const FFMPEG = compositorTool("ffmpeg");
const FFPROBE = compositorTool("ffprobe");
// Optional render sharpness: RENDER_VIDEO_QUALITY=1..100 (Remotion quality,
// roughly inverse CRF). Unset keeps Remotion defaults.
const configuredQuality = Number(process.env.RENDER_VIDEO_QUALITY);
const VIDEO_QUALITY = Number.isInteger(configuredQuality) && configuredQuality >= 1 && configuredQuality <= 100 ? configuredQuality : undefined;

function parseDuration(value) {
  const match = /^(\d{1,4}):(\d{2})$/.exec(String(value ?? ""));
  if (!match || Number(match[2]) > 59) throw new Error("Invalid scene duration: " + value + ". Expected mm:ss.");
  return Math.max(1, Number(match[1]) * 60 + Number(match[2])) * FPS;
}

function toVideoScene(scene, index, showCaptions = true) {
  const description = String(scene.description ?? "");
  const diagramType = ["flowchart", "comparison", "timeline", "cards", "concept-map", "table", "chart", "hierarchy", "venn", "matrix", "quiz", "vocabulary", "pyramid", "steps", "waveform"].includes(String(scene.diagramType))
    ? String(scene.diagramType)
    : undefined;
  // Match the Remotion renderer caps exactly (table header + 6 rows = 7,
  // quiz question + up to 5 options + answer = 7, chart/vocabulary 6, generic 4).
  const bulletCap = diagramType === "table" || diagramType === "quiz" ? 7 : diagramType === "chart" || diagramType === "vocabulary" || diagramType === "waveform" ? 6 : diagramType === "pyramid" || diagramType === "steps" ? 5 : 4;
  const explicitBullets = Array.isArray(scene.bullets)
    ? scene.bullets.map((b) => String(b).trim()).filter(Boolean).slice(0, bulletCap)
    : [];
  const bullets = explicitBullets.length
    ? explicitBullets
    : description.split(/[.!?؟؛。\n]+/).map((part) => part.trim()).filter(Boolean).slice(0, bulletCap);
  const layout = ["hero-title", "split-media", "fullscreen-cinematic", "diagram-visual", "quote-spotlight", "recap-checklist"].includes(String(scene.layout))
    ? String(scene.layout)
    : diagramType ? "diagram-visual" : undefined;
  const kind = scene.kind === "diagram" || (Boolean(diagramType) && !layout) ? "process" : scene.kind === "title" ? "title" : "concept";
  const background = ["navy", "blue", "light", "dark", "paper", "teal", "purple", "board"].includes(String(scene.background)) ? String(scene.background) : "navy";
  const accents = { navy: "#82aaff", blue: "#55c7ad", light: "#4f75c9", dark: "#f2bd68", paper: "#b91c1c", teal: "#f59e0b", purple: "#f59e0b", board: "#dc2626" };
  const accent = typeof scene.accentColor === "string" && /^#[0-9a-f]{6}$/i.test(scene.accentColor)
    ? scene.accentColor
    : accents[background] ?? accents.navy;
  const captions = Array.isArray(scene.captions)
    ? scene.captions
        .filter((c) => Number.isFinite(c?.startMs) && Number.isFinite(c?.endMs) && typeof c?.text === "string")
        .map((c) => {
          const startMs = Math.max(0, Number(c.startMs));
          return { startMs, endMs: Math.max(startMs, Number(c.endMs)), text: String(c.text).slice(0, 240) };
        })
        .sort((a, b) => a.startMs - b.startMs)
    : undefined;
  const audioFrames = Number.isFinite(Number(scene.audioDurationSec))
    ? Math.ceil((Number(scene.audioDurationSec) + 0.4) * FPS)
    : 0;
  // Keep narration order: cue startWord indices are positional into spoken
  // order, so sorting by startMs would silently shift them when Whisper
  // timestamps are non-monotonic.
  const cleanWords = cleanWordTimings(scene.wordTimings);
  const lastTimingEndMs = Math.max(
    0,
    ...cleanWords.map((w) => w.endMs),
    ...(captions ?? []).map((c) => c.endMs)
  );
  const timingFrames = lastTimingEndMs > 0 ? Math.ceil((lastTimingEndMs / 1000) * FPS) : 0;
  const durationInFrames = Math.max(parseDuration(scene.duration), audioFrames, timingFrames);
  const wordCues = (!captions?.length && cleanWords.length) ? (() => {
    const clean = cleanWords;
    const cues = [];
    let current = [];
    const flush = () => {
      if (!current.length) return;
      cues.push({ startMs: current[0].startMs, endMs: Math.max(current[0].startMs + 1, current[current.length - 1].endMs), text: current.map((w) => w.w).join(" ") });
      current = [];
    };
    for (const word of clean) {
      if (current.length && (current.length >= 7 || word.endMs - current[0].startMs > 4000)) flush();
      current.push(word);
    }
    flush();
    return cues;
  })() : undefined;
  const visualCues = normalizeVisualCues(scene.visualCues, countNarrationWords(description));
  // Fallback captions when neither TTS captions nor word timings exist:
  // group the narration words into timed cues (spread over the scene) instead
  // of one single truncated block, so karaoke highlight tracks the speech.
  const fallbackCues = !captions?.length && !wordCues?.length && showCaptions && description.trim() ? (() => {
    const tokens = description.trim().split(/\s+/).filter(Boolean);
    const totalMs = Math.max(1200, Math.round((durationInFrames / FPS) * 1000));
    const cues = [];
    let current = [];
    const flush = () => {
      if (!current.length) return;
      cues.push({
        startMs: Math.round((current[0].index / tokens.length) * totalMs),
        endMs: Math.round(((current[current.length - 1].index + 1) / tokens.length) * totalMs),
        text: current.map((t) => t.word).join(" ")
      });
      current = [];
    };
    tokens.forEach((word, wordIndex) => {
      current.push({ word, index: wordIndex });
      if (current.length >= 7) flush();
    });
    flush();
    return cues.length > 120 ? cues.slice(0, 120) : cues;
  })() : [];
  const resolvedCaptions = captions?.length ? captions : (wordCues?.length ? wordCues : (fallbackCues.length ? fallbackCues : captions));
  const mediaType = (() => {
    if (scene.kind === "audio" || !scene.assetUrl) return undefined;
    const src = String(scene.assetUrl).split(/[?#]/)[0].toLowerCase();
    if (/\.(mp4|webm|mov|m4v)$/.test(src)) return "video";
    if (/\.(jpe?g|png|webp|gif|svg|avif)$/.test(src)) return "image";
    return scene.kind === "video" ? "video" : "image";
  })();

  const titleText = String(scene.title || "Lecture section " + (index + 1));
  const subtitleText = String(scene.subtitle ?? scene.visualText ?? "");
  return {
    id: String(scene.id ?? index + 1),
    title: titleText,
    // Never render the subtitle when it just duplicates the title.
    subtitle: subtitleText && subtitleText !== titleText ? subtitleText : undefined,
    bullets: bullets.length ? bullets : ["Key idea", "Explanation"],
    narration: description,
    durationInFrames,
    visualKind: kind,
    layout,
    diagramType,
    background,
    accent,
    overlayOpacity: Number.isFinite(Number(scene.overlayOpacity)) ? Number(scene.overlayOpacity) : undefined,
    fontScale: ["sm", "md", "lg", "xl"].includes(String(scene.fontScale)) ? String(scene.fontScale) : undefined,
    textAlign: ["start", "center"].includes(String(scene.textAlign)) ? String(scene.textAlign) : undefined,
    mediaFit: ["cover", "contain"].includes(String(scene.mediaFit)) ? String(scene.mediaFit) : undefined,
    mediaMotion: ["none", "zoom-in", "zoom-out", "pan-left", "pan-right", "float"].includes(String(scene.mediaMotion)) ? String(scene.mediaMotion) : undefined,
    badge: typeof scene.badge === "string" && scene.badge.trim() ? scene.badge.trim().slice(0, 40) : undefined,
    chapterId: scene.chapterId ? String(scene.chapterId) : undefined,
    audioSrc: scene.audioSrc ? String(scene.audioSrc) : scene.kind === "audio" && scene.assetUrl ? String(scene.assetUrl) : undefined,
    mediaSrc: scene.kind !== "audio" && scene.assetUrl ? String(scene.assetUrl) : undefined,
    mediaType,
    mediaStartSec: Number.isFinite(Number(scene.mediaStartSec)) ? Math.max(0, Number(scene.mediaStartSec)) : undefined,
    mediaEndSec: Number.isFinite(Number(scene.mediaEndSec)) ? Math.max(0, Number(scene.mediaEndSec)) : undefined,
    audioPeaks: Array.isArray(scene.audioPeaks) ? scene.audioPeaks.filter((v) => Number.isFinite(Number(v))).map((v) => Math.max(0, Math.min(1, Number(v)))).slice(0, 72) : undefined,
    mediaFocusX: Number.isFinite(Number(scene.mediaFocusX)) ? Math.max(0, Math.min(100, Number(scene.mediaFocusX))) : undefined,
    mediaFocusY: Number.isFinite(Number(scene.mediaFocusY)) ? Math.max(0, Math.min(100, Number(scene.mediaFocusY))) : undefined,
    mediaSpeed: Number.isFinite(Number(scene.mediaSpeed)) ? Math.max(0.25, Math.min(3, Number(scene.mediaSpeed))) : undefined,
    mediaFilter: ["none", "vivid", "cinematic", "noir", "warm", "cool", "mono"].includes(String(scene.mediaFilter)) ? String(scene.mediaFilter) : undefined,
    lowerThird: scene.lowerThird === true ? true : undefined,
    lowerThirdText: typeof scene.lowerThirdText === "string" && scene.lowerThirdText.trim() ? scene.lowerThirdText.trim().slice(0, 120) : undefined,
    lowerThirdSubtext: typeof scene.lowerThirdSubtext === "string" && scene.lowerThirdSubtext.trim() ? scene.lowerThirdSubtext.trim().slice(0, 160) : undefined,
    captions: resolvedCaptions,
    ...(cleanWords.length ? { wordTimings: cleanWords } : {}),
    ...(visualCues.length ? { visualCues } : {}),
    layers: Array.isArray(scene.layers)
      ? scene.layers
          .filter((layer) => layer && ["image", "text", "shape"].includes(String(layer.kind)))
          .slice(0, 12)
          .map((layer, layerIndex) => ({
            id: String(layer.id ?? layerIndex + 1),
            kind: String(layer.kind),
            x: Number.isFinite(Number(layer.x)) ? Math.max(0, Math.min(95, Number(layer.x))) : 10,
            y: Number.isFinite(Number(layer.y)) ? Math.max(0, Math.min(95, Number(layer.y))) : 10,
            width: Number.isFinite(Number(layer.width)) ? Math.max(5, Math.min(100, Number(layer.width))) : 40,
            text: typeof layer.text === "string" ? layer.text.slice(0, 500) : undefined,
            mediaSrc: layer.kind === "image" && typeof layer.assetUrl === "string" ? String(layer.assetUrl) : undefined,
            fontSize: Number.isFinite(Number(layer.fontSize)) ? Math.max(10, Math.min(120, Number(layer.fontSize))) : undefined,
            color: typeof layer.color === "string" && /^#[0-9a-f]{6}$/i.test(layer.color) ? layer.color : undefined,
            opacity: Number.isFinite(Number(layer.opacity)) ? Math.max(0.1, Math.min(1, Number(layer.opacity))) : undefined,
            animation: ["none", "fade", "slide", "zoom"].includes(String(layer.animation)) ? String(layer.animation) : undefined,
            animationDelayMs: Number.isFinite(Number(layer.animationDelayMs)) ? Math.max(0, Math.min(10000, Number(layer.animationDelayMs))) : undefined,
            animationDurationMs: Number.isFinite(Number(layer.animationDurationMs)) ? Math.max(100, Math.min(5000, Number(layer.animationDurationMs))) : undefined,
            blobMask: layer.blobMask === true ? true : undefined
          }))
      : undefined,
    captionPosition: ["bottom", "top"].includes(String(scene.captionPosition)) ? String(scene.captionPosition) : undefined,
    captionSize: ["sm", "md", "lg"].includes(String(scene.captionSize)) ? String(scene.captionSize) : undefined,
    captionKaraoke: typeof scene.captionKaraoke === "boolean" ? scene.captionKaraoke : undefined,
    captionStyle: ["pill", "big", "tiktok"].includes(String(scene.captionStyle)) ? String(scene.captionStyle) : undefined,
    terms: Array.isArray(scene.terms) ? scene.terms.slice(0, 6).map((t) => ({ term: String(t?.term || "").trim().slice(0, 80), ...(t?.meaning ? { meaning: String(t.meaning).trim().slice(0, 200) } : {}), ...(typeof t?.imageUrl === "string" && t.imageUrl ? { imageUrl: t.imageUrl.slice(0, 2000) } : {}) })).filter((t) => t.term) : undefined,
    showCaptions: typeof scene.showCaptions === "boolean" ? scene.showCaptions : showCaptions,
    narrationVolume: Number.isFinite(Number(scene.narrationVolume)) ? Math.max(0, Math.min(1, Number(scene.narrationVolume))) : undefined,
    audioFadeInSec: Number.isFinite(Number(scene.audioFadeInSec)) ? Math.max(0, Math.min(10, Number(scene.audioFadeInSec))) : undefined,
    audioFadeOutSec: Number.isFinite(Number(scene.audioFadeOutSec)) ? Math.max(0, Math.min(10, Number(scene.audioFadeOutSec))) : undefined,
    transition: ["fade", "slide", "zoom", "wipe", "flip", "push", "none"].includes(String(scene.transition)) ? scene.transition : "fade"
  };
}

function splitIntoRenderChunks(scenes) {
  const maxFrames = MAX_CHUNK_SECONDS * FPS;
  const chunks = [];
  let current = [];
  let frames = 0;
  for (const scene of scenes) {
    const nextFrames = Math.max(1, scene.durationInFrames);
    if (current.length && frames + nextFrames > maxFrames) {
      chunks.push(current);
      current = [];
      frames = 0;
    }
    current.push(scene);
    frames += nextFrames;
  }
  if (current.length) chunks.push(current);
  return chunks;
}

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "inherit" });
    child.once("error", (error) => reject(new Error("Could not start " + command + ": " + error.message)));
    child.once("exit", (code) => code === 0 ? resolve() : reject(new Error(command + " exited with code " + code)));
  });
}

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
    child.once("exit", (code) => code === 0 ? resolve(stdout) : reject(new Error(command + " exited with code " + code + ": " + stderr.slice(-2000))));
  });
}

async function readJsonFile(file) {
  return JSON.parse(await fs.readFile(path.resolve(file), "utf8"));
}

async function writeJsonFile(file, value) {
  const resolved = path.resolve(file);
  await fs.mkdir(path.dirname(resolved), { recursive: true });
  await fs.writeFile(resolved, JSON.stringify(value, null, 2) + String.fromCharCode(10), "utf8");
}

async function exists(file) {
  try { await fs.access(file); return true; } catch { return false; }
}

const USAGE = [
  "Usage: node video-engine/render-long-lecture.mjs <project.json> <final-video.mp4> [options]",
  "",
  "Options:",
  "  --stage planner | tts | images | compose | qa   Run one stage (omit to run everything; aliases: plan=planner, verify/check=qa)",
  "  --plan <file>                              Plan/state file (default: <project>.plan.json)",
  "  --out <file>                               Output MP4 (or plan file for the planner stage)",
  "  --server <url>                             Studio server for tts/images stages (default http://localhost:3000)",
  "  --strict                                   Fail fast: plan media gate before compose + pixel QA after render (default on compose/all unless --no-strict)",
  "  --no-strict                                Skip strict gates (legacy behaviour, not recommended)",
  "  --qa-report <file>                         Write the pixel-QA JSON report here (default: <output>.qa.json)",
  "  -h, --help                                 Show this help (short-circuits all other validation)",
  "",
  "Stages are deterministic and resumable: planner resolves style presets + word-anchored visual cues,",
  "tts synthesizes missing narration through the studio API, images attaches suitable stock media,",
  "qa audits an already-rendered MP4 against its plan (slot fill, no text over picture, no empty slot),",
  "compose renders the plan to MP4 and (in strict mode) audits every finished frame."
].join(String.fromCharCode(10));

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  if (args.help) {
    console.log(USAGE);
    return;
  }
  const { inputPath, stage, planPath, serverUrl } = args;
  if (inputPath && !args.outputPath && stage === "all") {
    throw new Error(USAGE);
  }
  if (!inputPath) {
    if (stage === "planner") {
      // Allow `--stage planner <project.json>`; positional parsing already puts it in inputPath.
    }
    throw new Error(USAGE);
  }

  if (stage === "planner") {
    const source = await readJsonFile(inputPath);
    const plan = buildPlan(source);
    const target = args.outputPath && !/\.mp4$/i.test(args.outputPath) ? args.outputPath : planPath;
    await writeJsonFile(target, plan);
    console.log("PLAN_SAVED: " + path.resolve(target));
    console.log("Scenes: " + plan.scenes.length + (plan.stylePreset ? " | stylePreset: " + plan.stylePreset : "") + " | cues: " + plan.scenes.reduce((sum, scene) => sum + (scene.visualCues?.length ?? 0), 0));
    return;
  }

  if (stage === "tts" || stage === "images") {
    const source = (await exists(planPath)) ? await readJsonFile(planPath) : await readJsonFile(inputPath);
    const plan = buildPlan(source);
    const result = stage === "tts"
      ? await runTtsStage({ project: plan, baseUrl: serverUrl, publicDir: path.resolve("public"), ffmpegPath: FFMPEG, log: (line) => console.log(line) })
      : await runImagesStage({ project: plan, baseUrl: serverUrl, log: (line) => console.log(line) });
    const updated = buildPlan(result.project);
    await writeJsonFile(planPath, updated);
    if (stage === "tts") {
      console.log(`TTS stage finished: synthesized ${result.synthesized}, skipped ${result.skipped}. Plan updated: ${path.resolve(planPath)}`);
    } else {
      console.log(`Images stage finished: attached ${result.attached} of ${result.searched} searched. Plan updated: ${path.resolve(planPath)}`);
    }
    return;
  }

  // Standalone pixel-QA stage: audit an already-rendered MP4 against its
  // plan. Usage: --stage qa <video.mp4> --plan <project.plan.json>
  // (the plan JSON comes from --plan; bare `inputPath` is the MP4 itself)
  if (stage === "qa") {
    const videoFile = args.outputPath && /\.mp4$/i.test(args.outputPath) ? args.outputPath : inputPath;
    if (!videoFile || !/\.mp4$/i.test(videoFile)) {
      throw new Error(USAGE + "\n\nQA usage: node video-engine/render-long-lecture.mjs <video.mp4> --stage qa --plan <project.plan.json>");
    }
    if (!(await exists(planPath))) {
      throw new Error("QA plan file not found: " + planPath + " (pass --plan <project.plan.json>)");
    }
    const planForQa = buildPlan(await readJsonFile(planPath));
    const report = await auditVideoScenes({
      videoPath: path.resolve(videoFile),
      plan: planForQa,
      ffmpegPath: FFMPEG,
      ffprobePath: FFPROBE,
      requireTermImages: false
    });
    const reportPath = args.qaReportPath || path.resolve(String(videoFile).replace(/\.mp4$/i, "") + ".qa.json");
    await writeJsonFile(reportPath, report);
    console.log("QA report: " + reportPath);
    console.log(`QA scenes: ${report.summary.passed}/${report.summary.total} passed`);
    for (const sceneReport of report.scenes) {
      if (sceneReport.issues.length) {
        console.log(`  scene ${sceneReport.sceneId} FAIL: ${sceneReport.issues.join("; ")}`);
      }
    }
    if (!report.ok) {
      throw new Error("Pixel QA failed — see report above. The MP4 must not ship until these scenes pass.");
    }
    console.log("QA pixel audit: PASS");
    return;
  }

  // compose / all: use the prepared plan when one exists, otherwise plan on the fly.
  const outputPath = args.outputPath;
  if (!outputPath) throw new Error(USAGE);
  let source;
  if (stage === "compose") {
    const planFileExists = await exists(planPath);
    source = planFileExists ? await readJsonFile(planPath) : await readJsonFile(inputPath);
  } else {
    source = await readJsonFile(inputPath);
  }
  let project;
  try {
    project = buildPlan(source);
  } catch (error) {
    if (source?.schemaVersion !== 1 || !Array.isArray(source?.scenes) || !source.scenes.length) {
      throw new Error("Unsupported project file: expected schemaVersion 1 and at least one scene.");
    }
    throw error;
  }

  // Strict QA gate (default ON for compose/all): a plan whose media does
  // not semantically match its scenes, whose picture slot would render
  // empty, or whose diagram is empty must fail BEFORE the expensive render
  // instead of producing a defective MP4 we then have to throw away.
  const strictMode = stage === "compose" || stage === "all" ? !args.noStrict : args.strict;
  if (strictMode) {
    // Async gate: semantic/layout checks PLUS live reachability of every
    // external asset — a search hit that 404s at render time must fail here,
    // before the expensive render, not inside it.
    const gate = await validatePlanMediaAsync(project, {
      requireMediaForKinds: ["image", "video"],
      requireTermImages: false,
      allowMissingMedia: false
    });
    for (const warning of gate.warnings) console.log("QA-WARN: " + warning);
    if (!gate.ok) {
      throw new Error(
        "Strict media QA failed before render:\n" +
        gate.issues.map((issue) => "  - " + issue).join("\n") +
        "\nFix the plan (run --stage images, or attach matching media) or pass --no-strict to bypass."
      );
    }
    console.log("QA plan gate: PASS (" + project.scenes.length + " scenes)");
  }

  const showCaptions = project.showCaptions !== false;
  const aspectRatio = ["16:9", "9:16", "1:1"].includes(String(project.aspectRatio)) ? String(project.aspectRatio) : "16:9";
  const qualityScale = project.quality === "720p" ? (2 / 3) : 1;
  const scenes = project.scenes.map((scene, index) => toVideoScene(scene, index, showCaptions));
  const chunks = splitIntoRenderChunks(scenes);
  const temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "lecture-studio-render-"));
  const entryPoint = path.resolve("video-engine/remotion/index.ts");
  const publicDirectory = path.resolve("public");
  const finalPath = path.resolve(outputPath);

  try {
    await fs.mkdir(path.dirname(finalPath), { recursive: true });
    await fs.mkdir(publicDirectory, { recursive: true });
    console.log("PROGRESS: 3");
    console.log("Bundling Remotion composition...");
    const serveUrl = await bundle({ entryPoint, publicDir: publicDirectory });
    console.log("PROGRESS: 10");
    const chunkPaths = [];

    for (let index = 0; index < chunks.length; index += 1) {
      const chunk = chunks[index];
      const inputProps = { title: project.name ?? "Lecture Studio", aspectRatio, scenes: chunk };
      const composition = await selectComposition({
        serveUrl,
        id: "EducationalVideo",
        inputProps,
        ...(browserExecutable ? { browserExecutable } : {})
      });
      const chunkPath = path.join(temporaryDirectory, "part-" + String(index + 1).padStart(4, "0") + ".mp4");
      console.log("Rendering segment " + (index + 1) + "/" + chunks.length + " (" + chunk.length + " scenes)...");
      await renderMedia({
        composition,
        serveUrl,
        codec: "h264",
        scale: qualityScale,
        ...(VIDEO_QUALITY ? { quality: VIDEO_QUALITY } : {}),
        audioCodec: "aac",
        audioBitrate: "128k",
        outputLocation: chunkPath,
        inputProps,
        ...(browserExecutable ? { browserExecutable } : {}),
        concurrency: RENDER_CONCURRENCY,
        onProgress: ({ progress }) => {
          const overall = 10 + ((index + Math.max(0, Math.min(1, progress))) / chunks.length) * 76;
          console.log("PROGRESS: " + Math.round(overall));
        }
      });
      chunkPaths.push(chunkPath);
      console.log("PROGRESS: " + Math.round(10 + ((index + 1) / chunks.length) * 76));
    }

    const hasSceneAudio = Boolean(project.audioFile) || scenes.some((scene) => Boolean(scene.audioSrc));
    console.log("PROGRESS: 89");
    if (chunkPaths.length === 1) {
      await fs.copyFile(chunkPaths[0], finalPath);
    } else {
      const concatFile = path.join(temporaryDirectory, "segments.txt");
      const concatLines = chunkPaths.map((file) => "file '" + file.replace(/\\/g, "/").replace(/'/g, "'\\''") + "'");
      await fs.writeFile(concatFile, concatLines.join(String.fromCharCode(10)) + String.fromCharCode(10), "utf8");
      console.log("Joining rendered segments into one continuous MP4...");
      // Re-encode audio cleanly across concat boundaries to eliminate AAC frame clicks/stutter.
      const concatArgs = hasSceneAudio
        ? ["-y", "-f", "concat", "-safe", "0", "-i", concatFile, "-c:v", "copy", "-c:a", "aac", "-ar", "44100", "-ac", "2", "-b:a", "128k", "-movflags", "+faststart", finalPath]
        : ["-y", "-f", "concat", "-safe", "0", "-i", concatFile, "-c", "copy", "-movflags", "+faststart", finalPath];
      await run(FFMPEG, concatArgs);
    }

    if (project.audioFile) {
      const audioPath = path.resolve(String(project.audioFile));
      await fs.access(audioPath);
      const outputParts = path.parse(finalPath);
      const muxedPath = path.join(outputParts.dir, outputParts.name + ".with-audio" + outputParts.ext);
      console.log("Adding project narration audio...");
      await run(FFMPEG, [
        "-y", "-i", finalPath, "-i", audioPath,
        "-map", "0:v:0", "-map", "1:a:0",
        "-c:v", "copy", "-c:a", "aac", "-ar", "44100", "-ac", "2", "-b:a", "128k",
        "-af", "apad", "-shortest", "-movflags", "+faststart", muxedPath
      ]);
      await fs.rename(muxedPath, finalPath);
    }

    if (project.backgroundMusicPath) {
      const musicPath = path.resolve(String(project.backgroundMusicPath));
      await fs.access(musicPath);
      const musicVol = Math.max(0.05, Math.min(0.8, Number(project.musicVolume ?? 0.18)));
      const fadeInSec = Math.max(0, Math.min(30, Number(project.musicFadeInSec ?? 0) || 0));
      const fadeOutSec = Math.max(0, Math.min(30, Number(project.musicFadeOutSec ?? 0) || 0));
      const totalSceneSec = scenes.reduce((sum, scene) => sum + scene.durationInFrames, 0) / FPS;
      const fadeInChain = fadeInSec > 0 ? `,afade=t=in:st=0:d=${fadeInSec}` : "";
      const fadeOutChain = fadeOutSec > 0 ? `,afade=t=out:st=${Math.max(0, totalSceneSec - fadeOutSec).toFixed(2)}:d=${fadeOutSec}` : "";
      const fadeChain = `${fadeInChain}${fadeOutChain}`;
      const outputParts = path.parse(finalPath);
      const mixedPath = path.join(outputParts.dir, outputParts.name + ".with-music" + outputParts.ext);
      console.log("PROGRESS: 93");
      console.log("Mixing background music track...");
      if (hasSceneAudio) {
        await run(FFMPEG, [
          "-y", "-i", finalPath, "-stream_loop", "-1", "-i", musicPath,
          "-filter_complex", `[1:a]volume=${musicVol.toFixed(2)}${fadeChain}[bgm];[0:a][bgm]amix=inputs=2:duration=first:dropout_transition=2[aout]`,
          "-map", "0:v:0", "-map", "[aout]",
          "-c:v", "copy", "-c:a", "aac", "-ar", "44100", "-ac", "2", "-b:a", "128k", "-shortest", "-movflags", "+faststart", mixedPath
        ]);
      } else {
        await run(FFMPEG, [
          "-y", "-i", finalPath, "-stream_loop", "-1", "-i", musicPath,
          "-filter_complex", `[1:a]volume=${musicVol.toFixed(2)}${fadeChain}[aout]`,
          "-map", "0:v:0", "-map", "[aout]",
          "-c:v", "copy", "-c:a", "aac", "-ar", "44100", "-ac", "2", "-b:a", "128k", "-shortest", "-movflags", "+faststart", mixedPath
        ]);
      }
      await fs.rename(mixedPath, finalPath);
    }

    console.log("PROGRESS: 96");
    const probeText = await runCapture(FFPROBE, [
      "-v", "error", "-show_entries", "format=duration:stream=codec_type",
      "-of", "json", finalPath
    ]);
    const probe = JSON.parse(probeText);
    const streamTypes = new Set((probe.streams ?? []).map((stream) => stream.codec_type));
    const finalDuration = Number(probe.format?.duration);
    const expectedDuration = scenes.reduce((sum, scene) => sum + scene.durationInFrames, 0) / FPS;
    if (!streamTypes.has("video") || !Number.isFinite(finalDuration) || finalDuration <= 0) {
      throw new Error("FFprobe validation failed: the output is not a valid video file.");
    }
    const expectsAudio = hasSceneAudio || Boolean(project.backgroundMusicPath);
    if (expectsAudio && !streamTypes.has("audio")) {
      throw new Error("FFprobe validation failed: audio was expected but the MP4 has no audio stream.");
    }
    if (Math.abs(finalDuration - expectedDuration) > 2.5) {
      throw new Error("FFprobe validation failed: output duration differs from the storyboard by more than 2.5 seconds.");
    }
    console.log("Verified MP4: " + finalDuration.toFixed(2) + "s; streams=" + Array.from(streamTypes).join(","));
    console.log("PROGRESS: 99");

    // Pixel QA gate: never report success for a defective render. In strict
    // mode (default for compose/all) every scene's mid-frame must pass the
    // slot-fill / no-text-over-picture / not-blank checks, and the report
    // is written next to the MP4 for the record.
    if (strictMode) {
      const qaReportPath = args.qaReportPath || finalPath.replace(/\.mp4$/i, "") + ".qa.json";
      const qaReport = await auditVideoScenes({
        videoPath: finalPath,
        plan: project,
        ffmpegPath: FFMPEG,
        ffprobePath: FFPROBE,
        requireTermImages: false
      });
      await writeJsonFile(qaReportPath, qaReport);
      console.log("QA report: " + qaReportPath);
      console.log(`QA scenes: ${qaReport.summary.passed}/${qaReport.summary.total} passed`);
      if (!qaReport.ok) {
        for (const sceneReport of qaReport.scenes) {
          if (sceneReport.issues.length) {
            console.log(`  scene ${sceneReport.sceneId} FAIL: ${sceneReport.issues.join("; ")}`);
          }
        }
        throw new Error("Pixel QA failed after render — the MP4 is defective and must not ship. See " + qaReportPath + " (use --no-strict only to reproduce legacy behaviour).");
      }
      console.log("QA pixel audit: PASS");
    }

    console.log("Completed: " + finalPath);
    console.log("Total scenes: " + scenes.length + " | Render segments: " + chunks.length);
  } finally {
    await fs.rm(temporaryDirectory, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
