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

function parseDuration(value) {
  const match = /^(\d{1,4}):(\d{2})$/.exec(String(value ?? ""));
  if (!match || Number(match[2]) > 59) throw new Error("Invalid scene duration: " + value + ". Expected mm:ss.");
  return Math.max(1, Number(match[1]) * 60 + Number(match[2])) * FPS;
}

function toVideoScene(scene, index, showCaptions = true) {
  const description = String(scene.description ?? "");
  const bullets = description.split(/[.!?؟؛。\n]+/).map((part) => part.trim()).filter(Boolean).slice(0, 5);
  const kind = scene.kind === "diagram" ? "process" : scene.kind === "title" ? "title" : "concept";
  const diagramType = ["flowchart", "comparison", "timeline", "cards"].includes(String(scene.diagramType))
    ? String(scene.diagramType)
    : undefined;
  const background = ["navy", "blue", "light", "dark"].includes(String(scene.background)) ? String(scene.background) : "navy";
  const accents = { navy: "#82aaff", blue: "#55c7ad", light: "#4f75c9", dark: "#f2bd68" };
  const captions = Array.isArray(scene.captions)
    ? scene.captions
        .filter((c) => Number.isFinite(c?.startMs) && Number.isFinite(c?.endMs) && typeof c?.text === "string")
        .map((c) => ({ startMs: Number(c.startMs), endMs: Number(c.endMs), text: String(c.text) }))
    : undefined;
  return {
    id: String(scene.id ?? index + 1),
    title: String(scene.title ?? "Lecture section " + (index + 1)),
    subtitle: String(scene.visualText ?? ""),
    bullets: bullets.length ? bullets : ["Key idea", "Explanation"],
    narration: description,
    durationInFrames: parseDuration(scene.duration),
    visualKind: kind,
    diagramType,
    background,
    accent: accents[background] ?? accents.navy,
    chapterId: scene.chapterId ? String(scene.chapterId) : undefined,
    audioSrc: scene.audioSrc ? String(scene.audioSrc) : scene.kind === "audio" && scene.assetUrl ? String(scene.assetUrl) : undefined,
    mediaSrc: scene.kind !== "audio" && scene.assetUrl ? String(scene.assetUrl) : undefined,
    mediaType: scene.kind === "video" ? "video" : scene.kind !== "audio" && scene.assetUrl ? "image" : undefined,
    captions,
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

    const concatFile = path.join(temporaryDirectory, "segments.txt");
    const concatLines = chunkPaths.map((file) => "file '" + file.replace(/'/g, "'\\''") + "'");
    await fs.writeFile(concatFile, concatLines.join(String.fromCharCode(10)) + String.fromCharCode(10), "utf8");

    console.log("PROGRESS: 89");
    console.log("Joining rendered segments into one continuous MP4...");
    await run("ffmpeg", [
      "-y", "-f", "concat", "-safe", "0", "-i", concatFile,
      "-c", "copy", "-movflags", "+faststart", finalPath
    ]);

    if (project.audioFile) {
      const audioPath = path.resolve(String(project.audioFile));
      await fs.access(audioPath);
      const outputParts = path.parse(finalPath);
      const muxedPath = path.join(outputParts.dir, outputParts.name + ".with-audio" + outputParts.ext);
      console.log("Adding project narration audio...");
      await run("ffmpeg", [
        "-y", "-i", finalPath, "-i", audioPath,
        "-map", "0:v:0", "-map", "1:a:0",
        "-c:v", "copy", "-c:a", "aac", "-b:a", "96k",
        "-af", "apad", "-shortest", "-movflags", "+faststart", muxedPath
      ]);
      await fs.rename(muxedPath, finalPath);
    }

    const hasSceneAudio = Boolean(project.audioFile) || scenes.some((scene) => Boolean(scene.audioSrc));
    if (project.backgroundMusicPath) {
      const musicPath = path.resolve(String(project.backgroundMusicPath));
      await fs.access(musicPath);
      const musicVol = Math.max(0.05, Math.min(0.8, Number(project.musicVolume ?? 0.18)));
      const outputParts = path.parse(finalPath);
      const mixedPath = path.join(outputParts.dir, outputParts.name + ".with-music" + outputParts.ext);
      console.log("PROGRESS: 93");
      console.log("Mixing background music track...");
      if (hasSceneAudio) {
        await run("ffmpeg", [
          "-y", "-i", finalPath, "-stream_loop", "-1", "-i", musicPath,
          "-filter_complex", `[1:a]volume=${musicVol.toFixed(2)}[bgm];[0:a][bgm]amix=inputs=2:duration=first:dropout_transition=2[aout]`,
          "-map", "0:v:0", "-map", "[aout]",
          "-c:v", "copy", "-c:a", "aac", "-b:a", "128k", "-shortest", "-movflags", "+faststart", mixedPath
        ]);
      } else {
        await run("ffmpeg", [
          "-y", "-i", finalPath, "-stream_loop", "-1", "-i", musicPath,
          "-filter_complex", `[1:a]volume=${musicVol.toFixed(2)}[aout]`,
          "-map", "0:v:0", "-map", "[aout]",
          "-c:v", "copy", "-c:a", "aac", "-b:a", "128k", "-shortest", "-movflags", "+faststart", mixedPath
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
    if (Math.abs(finalDuration - expectedDuration) > 2) {
      throw new Error("FFprobe validation failed: output duration differs from the storyboard by more than two seconds.");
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
