import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";

const FPS = 30;
const MAX_CHUNK_SECONDS = 300;
const configuredConcurrency = Number(process.env.RENDER_CONCURRENCY || 1);
const RENDER_CONCURRENCY = Number.isInteger(configuredConcurrency)
  ? Math.max(1, Math.min(2, configuredConcurrency))
  : 1;

function clampNumber(value, min, max, fallback = min) {
  const number = Number(value);
  return Math.min(max, Math.max(min, Number.isFinite(number) ? number : fallback));
}

function sanitizeLayers(input) {
  if (!Array.isArray(input)) return undefined;
  const clamp = (value, min, max, fallback = min) => {
    const number = Number(value);
    return Math.min(max, Math.max(min, Number.isFinite(number) ? number : fallback));
  };
  const ids = new Set();
  return input.slice(0, 20).flatMap((item) => {
    if (!item || typeof item !== "object" || typeof item.id !== "string" || !item.id.trim() || ids.has(item.id) || typeof item.text !== "string") return [];
    ids.add(item.id);
    const color = (value, fallback) => typeof value === "string" && (/^#[0-9a-f]{6}$/i.test(value) || value === "transparent") ? value : fallback;
    return [{
      id: item.id.slice(0, 100),
      kind: item.kind === "callout" ? "callout" : "text",
      text: item.text.slice(0, 500),
      x: clamp(item.x, 0, 100 - clamp(item.width, 5, 100, 40)), y: clamp(item.y, 0, 100 - clamp(item.height, 3, 100, 14)),
      width: clamp(item.width, 5, 100, 40), height: clamp(item.height, 3, 100, 14),
      fontSize: clamp(item.fontSize, 10, 100, 30),
      color: color(item.color, "#ffffff"),
      backgroundColor: color(item.backgroundColor, "transparent"),
      opacity: clamp(item.opacity, 0, 1, 1),
      rotation: clamp(item.rotation, -180, 180),
      zIndex: Math.round(clamp(item.zIndex, 0, 40)),
      align: ["left", "right", "center"].includes(item.align) ? item.align : "center"
    }];
  });
}

function parseDuration(value) {
  const match = /^(\d{1,4}):(\d{2})$/.exec(String(value ?? ""));
  if (!match || Number(match[2]) > 59) throw new Error("Invalid scene duration: " + value + ". Expected mm:ss.");
  return Math.max(1, Number(match[1]) * 60 + Number(match[2])) * FPS;
}

function sanitizeDiagram(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const rawNodes = Array.isArray(value.nodes) ? value.nodes.slice(0, 12) : [];
  const nodes = rawNodes.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const id = String(item.id ?? "").trim().slice(0, 40);
    const label = String(item.label ?? "").trim().slice(0, 160);
    if (!id || !label) return [];
    const x = Number(item.x), y = Number(item.y);
    return [{ id, label, ...(Number.isFinite(x) ? { x: Math.max(0, Math.min(100, x)) } : {}), ...(Number.isFinite(y) ? { y: Math.max(0, Math.min(100, y)) } : {}) }];
  }).filter((node, index, all) => all.findIndex((other) => other.id === node.id) === index);
  if (nodes.length < 2) return undefined;
  const ids = new Set(nodes.map((node) => node.id));
  const edges = (Array.isArray(value.edges) ? value.edges : []).slice(0, 16).flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const from = String(item.from ?? ""), to = String(item.to ?? "");
    if (!ids.has(from) || !ids.has(to)) return [];
    const label = String(item.label ?? "").trim().slice(0, 120);
    return [{ from, to, ...(label ? { label } : {}) }];
  });
  return { nodes, edges };
}

function sanitizeCues(value, durationMs) {
  if (!Array.isArray(value)) return undefined;
  const allowed = new Set(["show-title", "show-bullet", "highlight-node", "show-caption"]);
  return value.slice(0, 100).flatMap((item) => {
    if (!item || typeof item !== "object" || !Number.isFinite(Number(item.atMs))) return [];
    const atMs = Math.max(0, Math.min(durationMs, Number(item.atMs)));
    if (!allowed.has(String(item.kind))) return [];
    return [{ atMs, kind: String(item.kind), ...(item.target ? { target: String(item.target).slice(0, 80) } : {}), ...(item.text ? { text: String(item.text).slice(0, 300) } : {}) }];
  }).sort((a, b) => a.atMs - b.atMs);
}

function toVideoScene(scene, index, showCaptions = true) {
  const description = String(scene.description ?? "");
  const explicitBullets = Array.isArray(scene.bullets)
    ? scene.bullets.map((b) => String(b).trim()).filter(Boolean).slice(0, 5)
    : [];
  const bullets = explicitBullets.length
    ? explicitBullets
    : description.split(/[.!?؟؛。\n]+/).map((part) => part.trim()).filter(Boolean).slice(0, 5);
  const kind = scene.kind === "diagram" ? "process" : scene.kind === "title" ? "title" : "concept";
  const diagramType = ["flowchart", "comparison", "timeline", "cards"].includes(String(scene.diagramType))
    ? String(scene.diagramType)
    : undefined;
  const layout = ["hero-title", "split-media", "fullscreen-cinematic", "diagram-visual", "quote-spotlight", "recap-checklist"].includes(String(scene.layout))
    ? String(scene.layout)
    : undefined;
  const background = ["navy", "blue", "light", "dark"].includes(String(scene.background)) ? String(scene.background) : "navy";
  const accents = { navy: "#82aaff", blue: "#55c7ad", light: "#4f75c9", dark: "#f2bd68" };
  const accent = typeof scene.accentColor === "string" && /^#[0-9a-f]{6}$/i.test(scene.accentColor)
    ? scene.accentColor
    : accents[background] ?? accents.navy;
  const captions = Array.isArray(scene.captions)
    ? scene.captions
        .filter((c) => Number.isFinite(c?.startMs) && Number.isFinite(c?.endMs) && typeof c?.text === "string")
        .map((c) => ({ startMs: Number(c.startMs), endMs: Number(c.endMs), text: String(c.text) }))
    : undefined;
  const audioFrames = Number.isFinite(Number(scene.audioDurationSec))
    ? Math.ceil((Number(scene.audioDurationSec) + 0.4) * FPS)
    : 0;
  const durationInFrames = Math.max(parseDuration(scene.duration), audioFrames);

  return {
    id: String(scene.id ?? index + 1),
    title: String(scene.title ?? "Lecture section " + (index + 1)),
    subtitle: String(scene.visualText ?? ""),
    bullets: bullets.length ? bullets : ["Key idea", "Explanation"],
    narration: description,
    durationInFrames,
    visualKind: kind,
    layout,
    diagramType,
    diagram: sanitizeDiagram(scene.diagram),
    cues: sanitizeCues(scene.cues, durationInFrames * 1000 / FPS),
    grammarVisual: scene.grammarVisual && ["title", "usage", "formula", "affirmative", "negative", "question", "spelling", "keywords", "practice"].includes(String(scene.grammarVisual.stage)) ? { stage: scene.grammarVisual.stage, translations: Array.isArray(scene.grammarVisual.translations) ? scene.grammarVisual.translations.map((value) => String(value).slice(0, 300)).slice(0, 12) : [], ...(scene.grammarVisual.answer ? { answer: { english: String(scene.grammarVisual.answer.english ?? "").slice(0, 500), arabic: String(scene.grammarVisual.answer.arabic ?? "").slice(0, 500), revealAtMs: Math.max(0, Number(scene.grammarVisual.answer.revealAtMs) || 0) } } : {}) } : undefined,
    background,
    themeId: ["clear-light", "calm-blue", "high-contrast", "dark-lecture"].includes(String(scene.themeId)) ? String(scene.themeId) : undefined,
    accent,
    overlayOpacity: Number.isFinite(Number(scene.overlayOpacity)) ? Number(scene.overlayOpacity) : undefined,
    motionKeyframes: Array.isArray(scene.motionKeyframes) ? scene.motionKeyframes.slice(0, 12).flatMap((key) => {
      if (!key || typeof key !== "object") return [];
      return [{ at: clampNumber(key.at, 0, 1), x: clampNumber(key.x, -1000, 1000), y: clampNumber(key.y, -1000, 1000), scale: clampNumber(key.scale, 0.1, 4, 1), opacity: clampNumber(key.opacity, 0, 1, 1) }];
    }) : undefined,
    audioVolume: clampNumber(scene.audioVolume, 0, 1.5, 1),
    audioFadeInFrames: Math.round(clampNumber(scene.audioFadeInFrames, 0, 180)),
    audioFadeOutFrames: Math.round(clampNumber(scene.audioFadeOutFrames, 0, 180)),
    transitionDurationFrames: Math.round(clampNumber(scene.transitionDurationFrames, 1, 90, 18)),
    captionTheme: ["solid", "outline", "highlight"].includes(String(scene.captionTheme)) ? scene.captionTheme : "solid",
    fontScale: ["sm", "md", "lg", "xl"].includes(String(scene.fontScale)) ? String(scene.fontScale) : undefined,
    textAlign: ["start", "center"].includes(String(scene.textAlign)) ? String(scene.textAlign) : undefined,
    mediaFit: ["cover", "contain"].includes(String(scene.mediaFit)) ? String(scene.mediaFit) : undefined,
    chapterId: scene.chapterId ? String(scene.chapterId) : undefined,
    audioSrc: scene.audioSrc ? String(scene.audioSrc) : scene.kind === "audio" && scene.assetUrl ? String(scene.assetUrl) : undefined,
    mediaSrc: scene.kind !== "audio" && scene.assetUrl ? String(scene.assetUrl) : undefined,
    mediaType: scene.kind === "video" ? "video" : scene.kind !== "audio" && scene.assetUrl ? "image" : undefined,
    captions,
    layers: sanitizeLayers(scene.layers),
    showCaptions,
    transition: ["fade", "slide", "zoom", "wipe", "none"].includes(String(scene.transition)) ? scene.transition : "fade"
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

async function main() {
  const inputPath = process.argv[2];
  const outputPath = process.argv[3];
  if (!inputPath || !outputPath) {
    throw new Error("Usage: npm run video:render:lecture -- <project.json> <final-video.mp4>");
  }

  const project = JSON.parse(await fs.readFile(path.resolve(inputPath), "utf8"));
  if (project.schemaVersion !== 1 || !Array.isArray(project.scenes) || project.scenes.length === 0) {
    throw new Error("Unsupported project file: expected schemaVersion 1 and at least one scene.");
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
        inputProps
      });
      const chunkPath = path.join(temporaryDirectory, "part-" + String(index + 1).padStart(4, "0") + ".mp4");
      console.log("Rendering segment " + (index + 1) + "/" + chunks.length + " (" + chunk.length + " scenes)...");
      await renderMedia({
        composition,
        serveUrl,
        codec: "h264",
        scale: qualityScale,
        audioCodec: "aac",
        audioBitrate: "128k",
        outputLocation: chunkPath,
        inputProps,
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
      const concatLines = chunkPaths.map((file) => "file '" + file.replace(/'/g, "'\\''") + "'");
      await fs.writeFile(concatFile, concatLines.join(String.fromCharCode(10)) + String.fromCharCode(10), "utf8");
      console.log("Joining rendered segments into one continuous MP4...");
      // Re-encode audio cleanly across concat boundaries to eliminate AAC frame clicks/stutter.
      const concatArgs = hasSceneAudio
        ? ["-y", "-f", "concat", "-safe", "0", "-i", concatFile, "-c:v", "copy", "-c:a", "aac", "-ar", "44100", "-ac", "2", "-b:a", "128k", "-movflags", "+faststart", finalPath]
        : ["-y", "-f", "concat", "-safe", "0", "-i", concatFile, "-c", "copy", "-movflags", "+faststart", finalPath];
      await run("ffmpeg", concatArgs);
    }

    if (project.audioFile) {
      const audioPath = path.resolve(String(project.audioFile));
      await fs.access(audioPath);
      const outputParts = path.parse(finalPath);
      const muxedPath = path.join(outputParts.dir, outputParts.name + ".with-audio" + outputParts.ext);
      console.log("Adding project narration audio...");
      await run("ffmpeg", [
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
      const requestedMusicVolume = Number(project.musicVolume ?? 0.18);
      const musicVol = Number.isFinite(requestedMusicVolume) ? Math.min(0.8, Math.max(0, requestedMusicVolume)) : 0.18;
      const outputParts = path.parse(finalPath);
      const mixedPath = path.join(outputParts.dir, outputParts.name + ".with-music" + outputParts.ext);
      console.log("PROGRESS: 93");
      console.log("Mixing background music track...");
      if (hasSceneAudio) {
        await run("ffmpeg", [
          "-y", "-i", finalPath, "-stream_loop", "-1", "-i", musicPath,
          "-filter_complex", `[1:a]volume=${musicVol.toFixed(2)}[bgm];[0:a][bgm]amix=inputs=2:duration=first:dropout_transition=2[aout]`,
          "-map", "0:v:0", "-map", "[aout]",
          "-c:v", "copy", "-c:a", "aac", "-ar", "44100", "-ac", "2", "-b:a", "128k", "-shortest", "-movflags", "+faststart", mixedPath
        ]);
      } else {
        await run("ffmpeg", [
          "-y", "-i", finalPath, "-stream_loop", "-1", "-i", musicPath,
          "-filter_complex", `[1:a]volume=${musicVol.toFixed(2)}[aout]`,
          "-map", "0:v:0", "-map", "[aout]",
          "-c:v", "copy", "-c:a", "aac", "-ar", "44100", "-ac", "2", "-b:a", "128k", "-shortest", "-movflags", "+faststart", mixedPath
        ]);
      }
      await fs.rename(mixedPath, finalPath);
    }

    console.log("PROGRESS: 96");
    const probeText = await runCapture("ffprobe", [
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
