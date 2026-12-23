import { execFile, spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { isValidAssetId, readGeneratedImage, readGeneratedVideo, readTtsAudio } from "@/lib/asset-store";
import { isRenderableMediaUrl } from "@/lib/media-search";
import { getStylePreset } from "@/lib/style-presets";
import { buildCuesFromWordTimings } from "@/lib/subtitles";
import { buildAutoCues, cleanWordTimings, countNarrationWords, normalizeVisualCues } from "@/lib/visual-cues";

export type RenderStatus = "queued" | "rendering" | "completed" | "failed" | "cancelled";

export const RENDER_HOST_MESSAGE = "MP4 rendering (Remotion + Chrome + FFmpeg) cannot run inside Vercel serverless functions: it needs minutes of CPU and a writable workspace. The editor, analysis, media search, and voiceover work normally on Vercel — render the final MP4 on your local machine or a small VPS running this same app (see docs/deploy-vercel.md).";

export function renderUnavailableOnHost(): boolean {
  return Boolean(process.env.VERCEL);
}
export type RenderJob = {
  id: string;
  status: RenderStatus;
  progress: number;
  message: string;
  createdAt: number;
  updatedAt: number;
  outputPath: string;
  error?: string;
  child?: ChildProcess;
};

type Store = { jobs: Map<string, RenderJob>; activeJobId: string | null; requests: Map<string, number[]> };
declare global { var __lectureStudioRenderStore: Store | undefined; }

function store(): Store {
  if (!globalThis.__lectureStudioRenderStore) {
    globalThis.__lectureStudioRenderStore = { jobs: new Map(), activeJobId: null, requests: new Map() };
  }
  return globalThis.__lectureStudioRenderStore;
}

export function publicJob(job: RenderJob) {
  return { id: job.id, status: job.status, progress: job.progress, message: job.message, createdAt: job.createdAt, updatedAt: job.updatedAt, error: job.error };
}

async function persistJob(job: RenderJob) {
  const directory = path.dirname(job.outputPath);
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(path.join(directory, "job.json"), JSON.stringify({
    ...publicJob(job),
    outputPath: job.outputPath
  }), "utf8");
}

// Prefer Remotion's bundled compositor ffprobe so duration probing works
// on hosts without FFmpeg on PATH; bare "ffprobe" remains the fallback.
function compositorFfprobe(): string {
  if (process.platform !== "win32") return "ffprobe";
  const candidate = path.join(process.cwd(), "node_modules", "@remotion", "compositor-win32-x64-msvc", "ffprobe.exe");
  try { if (existsSync(candidate)) return candidate; } catch { /* fall through to PATH */ }
  return "ffprobe";
}

async function probeAudioDurationSec(filePath: string): Promise<number | null> {
  try {
    const output = await new Promise<string>((resolve, reject) => {
      execFile(
        compositorFfprobe(),
        ["-v", "error", "-show_entries", "format=duration", "-of", "json", filePath],
        { timeout: 8000 },
        (err, stdout) => (err ? reject(err) : resolve(stdout))
      );
    });
    const duration = Number.parseFloat((JSON.parse(output) as { format?: { duration?: string } }).format?.duration ?? "");
    return Number.isFinite(duration) && duration > 0 ? duration : null;
  } catch {
    return null;
  }
}

export function mayStartRender(ip: string) {
  const state = store();
  const now = Date.now();
  const recent = (state.requests.get(ip) ?? []).filter((time) => now - time < 60 * 60 * 1000);
  if (recent.length >= 6) return false;
  recent.push(now);
  state.requests.set(ip, recent);
  if (state.requests.size > 1000) {
    for (const [key, times] of state.requests) {
      if (!times.some((time) => now - time < 60 * 60 * 1000)) state.requests.delete(key);
    }
  }
  return true;
}

export function activeRenderExists() { return store().activeJobId !== null; }

function durationSeconds(value: unknown) {
  if (typeof value !== "string") return null;
  const match = /^(\d{1,4}):(\d{2})$/.exec(value);
  if (!match || Number(match[2]) > 59) return null;
  return Math.max(1, Number(match[1]) * 60 + Number(match[2]));
}

export function validateProjectPayload(project: Record<string, any>) {
  delete project.audioFile;
  delete project.backgroundMusicPath;
  if (typeof project.name === "string" && project.name.length > 200) {
    throw new Error("Project name is too long.");
  }
  if (project.aspectRatio !== undefined && !["16:9", "9:16", "1:1"].includes(String(project.aspectRatio))) {
    throw new Error("Unsupported aspect ratio. Use 16:9, 9:16, or 1:1.");
  }
  if (project.quality !== undefined && !["720p", "1080p"].includes(String(project.quality))) {
    throw new Error("Unsupported quality. Use 720p or 1080p.");
  }
  if (project.schemaVersion !== 1 || !Array.isArray(project.scenes) || project.scenes.length < 1 || project.scenes.length > 120) {
    throw new Error("The project must contain between 1 and 120 scenes and use schemaVersion 1.");
  }
  if (project.stylePreset !== undefined) {
    const preset = getStylePreset(project.stylePreset);
    if (!preset) throw new Error("Unsupported style preset. Use one of the presets in config/styles (modern_teal, dark_pro, playful_edu).");
    project.stylePreset = preset.key;
  }

  let totalSeconds = 0;
  const sceneIds = new Set<number>();
  const allowedKinds = ["title", "text", "diagram", "image", "video", "audio", "caption"];
  const allowedLayouts = ["hero-title", "split-media", "fullscreen-cinematic", "diagram-visual", "quote-spotlight", "recap-checklist"];
  const allowedDiagramTypes = ["flowchart", "comparison", "timeline", "cards", "concept-map", "table", "chart", "hierarchy", "venn", "matrix", "quiz", "vocabulary", "pyramid", "steps", "waveform"];
  const allowedTransitions = ["fade", "slide", "zoom", "wipe", "flip", "push", "none"];
  const allowedBackgrounds = ["navy", "blue", "light", "dark", "paper", "teal", "purple", "board"];

  for (const scene of project.scenes) {
    if (!Number.isSafeInteger(scene?.id) || sceneIds.has(Number(scene.id))) {
      throw new Error("Every scene must have a unique numeric ID.");
    }
    sceneIds.add(Number(scene.id));
    if (!allowedKinds.includes(scene.kind) || !allowedTransitions.includes(scene.transition) || !allowedBackgrounds.includes(scene.background)) {
      throw new Error("A scene contains an unsupported type, transition, or background.");
    }
    if (scene.layout !== undefined && !allowedLayouts.includes(String(scene.layout))) {
      throw new Error("A scene contains an unsupported Canva layout.");
    }
    if (scene.diagramType !== undefined && !allowedDiagramTypes.includes(String(scene.diagramType))) {
      throw new Error("A scene contains an unsupported diagram type.");
    }
    delete scene.audioSrc;

    const seconds = durationSeconds(scene?.duration);
    if (seconds === null || typeof scene.title !== "string" || typeof scene.description !== "string" || typeof scene.visualText !== "string") {
      throw new Error("One or more scenes contain invalid text or duration values.");
    }
    if (scene.title.length > 240 || scene.description.length > 5000 || scene.visualText.length > 3000) {
      throw new Error("A scene contains text that exceeds the export limits.");
    }
    totalSeconds += seconds;

    if (Array.isArray(scene.bullets)) {
      // Match the renderer caps: table shows header + 6 rows (7), quiz shows
      // question + up to 5 options + answer (7), chart/vocabulary show 6,
      // every other diagram/layout shows at most 4 bullets.
      const bulletCap = scene.diagramType === "table" || scene.diagramType === "quiz" ? 7 : scene.diagramType === "chart" || scene.diagramType === "vocabulary" || scene.diagramType === "waveform" ? 6 : scene.diagramType === "pyramid" || scene.diagramType === "steps" ? 5 : 4;
      scene.bullets = scene.bullets.map((b: unknown) => String(b).slice(0, 240)).filter(Boolean).slice(0, bulletCap);
    } else {
      delete scene.bullets;
    }

    if (Array.isArray(scene.terms)) {
      scene.terms = scene.terms
        .slice(0, 6)
        .map((t: any) => ({
          term: String(t?.term || "").trim().slice(0, 80),
          ...(t?.meaning ? { meaning: String(t.meaning).trim().slice(0, 200) } : {}),
          ...(typeof t?.imageUrl === "string" && t.imageUrl && (/^https:\/\//i.test(t.imageUrl) ? isRenderableMediaUrl(t.imageUrl) : t.imageUrl.startsWith("/")) ? { imageUrl: t.imageUrl.slice(0, 2000) } : {}),
          ...(typeof t?.imageTitle === "string" && t.imageTitle.trim() ? { imageTitle: t.imageTitle.trim().slice(0, 300) } : {})
        }))
        .filter((t: any) => t.term);
      if (!scene.terms.length) delete scene.terms;
    } else {
      delete scene.terms;
    }

    if (scene.ttsAudioId !== undefined && !isValidAssetId(scene.ttsAudioId)) {
      throw new Error("Invalid server voiceover reference on scene " + String(scene.title) + ".");
    }
    if (scene.generatedImageId !== undefined && !isValidAssetId(scene.generatedImageId)) {
      throw new Error("Invalid generated image reference on scene " + String(scene.title) + ".");
    }
    if (Array.isArray(scene.wordTimings) && scene.wordTimings.length) {
      const cleanedTimings = cleanWordTimings(scene.wordTimings).slice(0, 4000);
      if (cleanedTimings.length) scene.wordTimings = cleanedTimings;
      else delete scene.wordTimings;
    } else {
      delete scene.wordTimings;
    }

    // Word-anchored visual cues: normalize planner/LLM output, else derive
    // deterministic auto cues from the narration (spoken title/terms/bullet).
    const narrationForCues = typeof scene.description === "string" && scene.description.trim()
      ? scene.description
      : typeof scene.narration === "string" ? scene.narration : "";
    const cueWordCount = countNarrationWords(narrationForCues);
    const normalizedCues = normalizeVisualCues(scene.visualCues, cueWordCount);
    const resolvedCues = normalizedCues.length
      ? normalizedCues
      : normalizeVisualCues(
          buildAutoCues({
            narration: narrationForCues,
            title: typeof scene.title === "string" ? scene.title : undefined,
            bullets: Array.isArray(scene.bullets) ? scene.bullets.map(String) : undefined,
            terms: Array.isArray(scene.terms) ? scene.terms.filter((t: any) => t && typeof t.term === "string") : undefined,
            diagramType: typeof scene.diagramType === "string" ? scene.diagramType : undefined
          }),
          cueWordCount
        );
    if (resolvedCues.length) scene.visualCues = resolvedCues;
    else delete scene.visualCues;

    if (Array.isArray(scene.captions) && scene.captions.length) {
      scene.captions = scene.captions
        .slice(0, 120)
        .filter((cue: any) => Number.isFinite(cue?.startMs) && Number.isFinite(cue?.endMs) && typeof cue?.text === "string")
        .map((cue: any) => {
          const startMs = Math.max(0, Number(cue.startMs));
          return {
            startMs,
            endMs: Math.max(startMs, Number(cue.endMs)),
            text: String(cue.text).slice(0, 240)
          };
        })
        .sort((a: any, b: any) => a.startMs - b.startMs);
    } else if (Array.isArray(scene.wordTimings) && scene.wordTimings.length) {
      // Real Whisper word timings become the burned/exported cues (exact
      // karaoke sync) when the scene has no TTS captions of its own.
      const derived = buildCuesFromWordTimings(scene.wordTimings).slice(0, 120);
      if (derived.length) scene.captions = derived;
      else delete scene.captions;
    } else {
      delete scene.captions;
    }

    if (Array.isArray(scene.layers)) {
      // Same approved-host rule as scene media: an absolute layer image URL
      // must be renderable (startRender already rejects https offenders;
      // this also closes the http path before it reaches the renderer).
      for (const layer of scene.layers) {
        if (layer && typeof layer.assetUrl === "string" && /^https?:\/\//i.test(layer.assetUrl) && !isRenderableMediaUrl(layer.assetUrl)) {
          throw new Error("A layer image host is not on the approved media host list.");
        }
      }
      scene.layers = scene.layers
        .filter((layer: any) => layer && ["image", "text", "shape"].includes(String(layer.kind)))
        .slice(0, 12)
        .map((layer: any, layerIndex: number) => ({
          id: Number.isSafeInteger(Number(layer.id)) ? Number(layer.id) : layerIndex + 1,
          kind: String(layer.kind),
          x: Number.isFinite(Number(layer.x)) ? Math.max(0, Math.min(95, Number(layer.x))) : 10,
          y: Number.isFinite(Number(layer.y)) ? Math.max(0, Math.min(95, Number(layer.y))) : 10,
          width: Number.isFinite(Number(layer.width)) ? Math.max(5, Math.min(100, Number(layer.width))) : 40,
          ...(typeof layer.text === "string" ? { text: layer.text.slice(0, 500) } : {}),
          ...(typeof layer.assetUrl === "string" ? { assetUrl: layer.assetUrl.slice(0, 2000) } : {}),
          ...(typeof layer.assetName === "string" ? { assetName: layer.assetName.slice(0, 300) } : {}),
          ...(Number.isFinite(Number(layer.fontSize)) ? { fontSize: Math.max(10, Math.min(120, Number(layer.fontSize))) } : {}),
          ...(typeof layer.color === "string" && /^#[0-9a-f]{6}$/i.test(layer.color) ? { color: layer.color } : {}),
          ...(Number.isFinite(Number(layer.opacity)) ? { opacity: Math.max(0.1, Math.min(1, Number(layer.opacity))) } : {}),
          ...(layer.blobMask === true ? { blobMask: true } : {}),
          ...(["none", "fade", "slide", "zoom"].includes(String(layer.animation)) ? { animation: String(layer.animation) } : {}),
          ...(Number.isFinite(Number(layer.animationDelayMs)) ? { animationDelayMs: Math.max(0, Math.min(10000, Number(layer.animationDelayMs))) } : {}),
          ...(Number.isFinite(Number(layer.animationDurationMs)) ? { animationDurationMs: Math.max(100, Math.min(5000, Number(layer.animationDurationMs))) } : {})
        }));
    } else {
      delete scene.layers;
    }

    scene.captionPosition = ["bottom", "top"].includes(String(scene.captionPosition)) ? scene.captionPosition : undefined;
    scene.captionStyle = ["pill", "big", "tiktok"].includes(String(scene.captionStyle)) ? scene.captionStyle : undefined;
    if (scene.captionStyle === undefined) delete scene.captionStyle;
    scene.captionSize = ["sm", "md", "lg"].includes(String(scene.captionSize)) ? scene.captionSize : undefined;
    scene.captionKaraoke = typeof scene.captionKaraoke === "boolean" ? scene.captionKaraoke : undefined;
    if (scene.captionPosition === undefined) delete scene.captionPosition;
    scene.mediaMotion = ["none", "zoom-in", "zoom-out", "pan-left", "pan-right", "float"].includes(String(scene.mediaMotion)) ? scene.mediaMotion : undefined;
    if (scene.mediaMotion === undefined) delete scene.mediaMotion;
    scene.mediaFilter = ["none", "vivid", "cinematic", "noir", "warm", "cool", "mono"].includes(String(scene.mediaFilter)) ? scene.mediaFilter : undefined;
    if (scene.mediaFilter === undefined) delete scene.mediaFilter;
    if (scene.captionSize === undefined) delete scene.captionSize;
    if (scene.captionKaraoke === undefined) delete scene.captionKaraoke;

    if (
      scene.assetUrl &&
      !String(scene.assetUrl).startsWith("blob:") &&
      !String(scene.assetUrl).startsWith("/api/media/generated/") &&
      !String(scene.assetUrl).startsWith("/api/media/generated-video/")
    ) {
      if (!isRenderableMediaUrl(String(scene.assetUrl))) {
        throw new Error("This media host cannot be rendered directly. Upload the media file to the scene instead.");
      }
    }
  }

  if (totalSeconds > 7200) {
    throw new Error("A single export is limited to 120 minutes. Split longer lectures into separate projects.");
  }
}

export async function startRender(
  project: Record<string, any>,
  files: Map<number, File>,
  audioFiles: Map<number, File> = new Map(),
  backgroundMusicFile?: File
) {
  const state = store();
  if (state.activeJobId) throw new Error("Another video is currently rendering. Wait for it to finish before starting a new export.");
  if (renderUnavailableOnHost()) {
    // Serverless functions have no Chrome/FFmpeg workspace and hard time
    // caps; a long Remotion render cannot succeed there. Fail fast with a
    // clear message instead of a cryptic mid-render failure. The editor,
    // analysis, media search, and voiceover are unaffected.
    throw new Error(RENDER_HOST_MESSAGE);
  }
  const now = Date.now();
  for (const [oldId, oldJob] of state.jobs) {
    if (!oldJob.child && now - oldJob.updatedAt > 6 * 60 * 60 * 1000) {
      state.jobs.delete(oldId);
      await fs.rm(path.dirname(oldJob.outputPath), { recursive: true, force: true }).catch(() => undefined);
    }
  }

  const id = randomUUID();
  const root = process.env.RENDER_DATA_DIR || path.join(os.tmpdir(), "lecture-studio-renders");
  const jobDir = path.join(root, id);
  const outputPath = path.join(jobDir, "final-video.mp4");
  const assetDir = path.join(process.cwd(), "public", "render-assets", id);
  await fs.mkdir(jobDir, { recursive: true });
  await fs.mkdir(assetDir, { recursive: true });

  try {
    const scenes = project.scenes as Array<Record<string, any>>;
    let totalAssetBytes = 0;

    const extensionFor = (mime: string, kind: string) => {
      const type = mime.split(";")[0].trim().toLowerCase();
      const known: Record<string, string> = {
        "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif",
        "image/avif": ".avif", "video/mp4": ".mp4", "video/webm": ".webm", "video/quicktime": ".mov"
      };
      if (kind === "image" && !type.startsWith("image/")) throw new Error("The selected image URL did not return an image file.");
      if (kind === "video" && !type.startsWith("video/") && type !== "application/octet-stream") throw new Error("The selected video URL did not return a video file.");
      if (known[type]) return known[type];
      if (kind === "video" && type === "application/octet-stream") return ".mp4";
      throw new Error("The selected media format is not supported for rendering (" + type + ").");
    };

    const saveAsset = async (scene: Record<string, any>, bytes: Buffer, filename: string, targetField: "assetUrl" | "audioSrc" = "assetUrl") => {
      totalAssetBytes += bytes.byteLength;
      if (bytes.byteLength > 25 * 1024 * 1024 || totalAssetBytes > 50 * 1024 * 1024) {
        throw new Error("Media assets exceed the 25 MB per-file or 50 MB total render upload limit.");
      }
      await fs.writeFile(path.join(assetDir, filename), bytes, { flag: "wx" });
      scene[targetField] = "/render-assets/" + id + "/" + filename;
    };

    if (backgroundMusicFile) {
      const bytes = Buffer.from(await backgroundMusicFile.arrayBuffer());
      totalAssetBytes += bytes.byteLength;
      if (bytes.byteLength > 25 * 1024 * 1024 || totalAssetBytes > 50 * 1024 * 1024) {
        throw new Error("Background music exceeds the upload limit.");
      }
      const ext = path.extname(backgroundMusicFile.name).toLowerCase().replace(/[^.a-z0-9]/g, "") || ".mp3";
      const musicPath = path.join(jobDir, "bgm" + ext);
      await fs.writeFile(musicPath, bytes, { flag: "wx" });
      project.backgroundMusicPath = musicPath;
    }

    for (const scene of scenes) {
      const file = files.get(Number(scene.id));
      const attachedAudio = audioFiles.get(Number(scene.id));

      if (attachedAudio) {
        if (!attachedAudio.type.startsWith("audio/")) {
          throw new Error("The uploaded narration file for scene " + String(scene.title ?? scene.id) + " is not audio.");
        }
        const ext = path.extname(attachedAudio.name).toLowerCase().replace(/[^.a-z0-9]/g, "") || ".mp3";
        const audioFilename = "audio-" + String(scene.id) + ext;
        await saveAsset(scene, Buffer.from(await attachedAudio.arrayBuffer()), audioFilename, "audioSrc");
        const probed = await probeAudioDurationSec(path.join(assetDir, audioFilename));
        if (probed) scene.audioDurationSec = probed;
      } else if (typeof scene.ttsAudioUrl === "string" && scene.ttsAudioUrl.startsWith("data:audio")) {
        const commaIndex = scene.ttsAudioUrl.indexOf(",");
        const dataBytes = Buffer.from(scene.ttsAudioUrl.slice(commaIndex + 1), "base64");
        const dataExt = scene.ttsAudioUrl.startsWith("data:audio/wav") ? ".wav" : ".mp3";
        const dataFilename = "tts-" + String(scene.id) + dataExt;
        await saveAsset(scene, dataBytes, dataFilename, "audioSrc");
        // Sync scene length to the embedded narration even when the payload
        // carried no audioDurationSec (same probe as attached audio files).
        const probed = await probeAudioDurationSec(path.join(assetDir, dataFilename));
        if (probed) scene.audioDurationSec = probed;
      } else if (isValidAssetId(scene.ttsAudioId) || (typeof scene.ttsAudioUrl === "string" && scene.ttsAudioUrl.startsWith("/api/video/tts/"))) {
        const derivedTtsId = isValidAssetId(scene.ttsAudioId) ? scene.ttsAudioId : scene.ttsAudioUrl.slice("/api/video/tts/".length).split(/[?#]/)[0];
        const ttsItem = isValidAssetId(derivedTtsId) ? await readTtsAudio(derivedTtsId) : null;
        if (!ttsItem) {
          throw new Error('The generated voiceover for scene "' + String(scene.title ?? scene.id) + '" has expired. Regenerate voiceover before exporting.');
        }
        const ttsExt = ttsItem.meta?.mimeType === "audio/wav" ? ".wav" : ".mp3";
        await saveAsset(scene, ttsItem.buffer, "tts-" + String(scene.id) + ttsExt, "audioSrc");
        if (Number.isFinite(Number(ttsItem.meta?.durationSeconds))) {
          scene.audioDurationSec = Number(ttsItem.meta?.durationSeconds);
        } else {
          const probed = await probeAudioDurationSec(path.join(assetDir, "tts-" + String(scene.id) + ttsExt));
          if (probed) scene.audioDurationSec = probed;
        }
      } else if (typeof scene.ttsAudioUrl === "string" && scene.ttsAudioUrl.startsWith("blob:")) {
        throw new Error('The attached narration file for scene "' + String(scene.title ?? scene.id) + '" was not included in the export. Regenerate its voiceover before exporting.');
      }

      if (file) {
        const expected = scene.kind === "audio" ? "audio/" : scene.kind === "video" ? "video/" : scene.kind === "image" ? "image/" : "";
        if (expected && !file.type.startsWith(expected)) throw new Error("The uploaded file type does not match scene " + String(scene.title ?? scene.id) + ".");
        const ext = path.extname(file.name).toLowerCase().replace(/[^.a-z0-9]/g, "") || (file.type.startsWith("audio/") ? ".mp3" : file.type.startsWith("video/") ? ".mp4" : ".jpg");
        const filename = "scene-" + String(scene.id) + ext;
        await saveAsset(scene, Buffer.from(await file.arrayBuffer()), filename, "assetUrl");
        scene.assetName = file.name;
      } else if (isValidAssetId(scene.generatedImageId)) {
        const genImg = await readGeneratedImage(scene.generatedImageId);
        if (!genImg) {
          throw new Error('The AI image for scene "' + String(scene.title ?? scene.id) + '" has expired. Regenerate it before exporting.');
        }
        await saveAsset(scene, genImg, "gen-" + String(scene.id) + ".png", "assetUrl");
      } else if (typeof scene.assetUrl === "string" && scene.assetUrl.startsWith("blob:")) {
        throw new Error('The local file for scene "' + String(scene.title ?? scene.id) + '" is no longer available. Reattach it before exporting.');
      } else if (typeof scene.assetUrl === "string" && scene.assetUrl.startsWith("/api/media/generated-video/")) {
        const extractedId = scene.assetUrl.slice("/api/media/generated-video/".length);
        const genVideo = isValidAssetId(extractedId) ? await readGeneratedVideo(extractedId) : null;
        if (!genVideo) {
          throw new Error('The AI video clip for scene "' + String(scene.title ?? scene.id) + '" has expired. Regenerate it before exporting.');
        }
        await saveAsset(scene, genVideo, "gen-video-" + String(scene.id) + ".mp4", "assetUrl");
      } else if (typeof scene.assetUrl === "string" && scene.assetUrl.startsWith("/api/media/generated/")) {
        const extractedId = scene.assetUrl.slice("/api/media/generated/".length);
        const genImg = isValidAssetId(extractedId) ? await readGeneratedImage(extractedId) : null;
        if (!genImg) {
          throw new Error('The AI image for scene "' + String(scene.title ?? scene.id) + '" has expired. Regenerate it before exporting.');
        }
        await saveAsset(scene, genImg, "gen-" + String(scene.id) + ".png", "assetUrl");
      } else if (typeof scene.assetUrl === "string" && scene.assetUrl.length > 0) {
        if (!["image", "video"].includes(String(scene.kind))) throw new Error("Only image and video scenes can use remote media URLs. Upload audio directly to an audio scene.");
        let currentUrl = scene.assetUrl;
        let response: Response | undefined;
        for (let redirect = 0; redirect <= 4; redirect += 1) {
          if (!isRenderableMediaUrl(currentUrl)) throw new Error("The selected media URL or its redirect target is not on the approved media host list.");
          response = await fetch(currentUrl, { redirect: "manual", signal: AbortSignal.timeout(20000) });
          if ([301, 302, 303, 307, 308].includes(response.status)) {
            const location = response.headers.get("location");
            if (!location || redirect === 4) throw new Error("The media provider returned too many redirects.");
            currentUrl = new URL(location, currentUrl).toString();
            continue;
          }
          break;
        }
        if (!response?.ok) throw new Error("Could not download selected media (HTTP " + String(response?.status ?? "unknown") + ").");
        const contentType = response.headers.get("content-type") || "application/octet-stream";
        const ext = extensionFor(contentType, String(scene.kind));
        const declaredSize = Number(response.headers.get("content-length") || 0);
        if (declaredSize > 25 * 1024 * 1024) throw new Error("A selected stock-media file exceeds the 25 MB per-file limit.");
        const reader = response.body?.getReader();
        if (!reader) throw new Error("The media provider returned an empty response.");
        const parts: Uint8Array[] = [];
        let downloaded = 0;
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          downloaded += part.value.byteLength;
          if (downloaded > 25 * 1024 * 1024) {
            await reader.cancel();
            throw new Error("A selected stock-media file exceeds the 25 MB per-file limit.");
          }
          parts.push(part.value);
        }
        const bytes = Buffer.concat(parts.map((part) => Buffer.from(part)));
        await saveAsset(scene, bytes, "scene-" + String(scene.id) + ext, "assetUrl");
      }

      if (Array.isArray(scene.layers)) {
        for (const layer of scene.layers) {
          if (!layer || layer.kind !== "image" || typeof layer.assetUrl !== "string" || !layer.assetUrl) continue;
          if (layer.assetUrl.startsWith("blob:")) {
            throw new Error(`Layer image on scene "${String(scene.title ?? scene.id)}" is a local file that was not included in the export. Reattach it before exporting.`);
          }
          if (layer.assetUrl.startsWith("/api/media/generated/")) {
            const genId = layer.assetUrl.slice("/api/media/generated/".length);
            const img = isValidAssetId(genId) ? await readGeneratedImage(genId) : null;
            if (!img) throw new Error(`The AI layer image on scene "${String(scene.title ?? scene.id)}" has expired. Regenerate it before exporting.`);
            await saveAsset(layer as Record<string, any>, img, `layer-${scene.id}-${layer.id}.png`, "assetUrl");
          } else if (/^https:\/\//.test(layer.assetUrl)) {
            if (!isRenderableMediaUrl(layer.assetUrl)) throw new Error("A layer image host is not on the approved media host list.");
            const layerResponse = await fetch(layer.assetUrl, { signal: AbortSignal.timeout(20_000) });
            if (!layerResponse.ok) throw new Error(`Could not download layer image for scene "${String(scene.title ?? scene.id)}" (HTTP ${layerResponse.status}).`);
            const layerBytes = Buffer.from(await layerResponse.arrayBuffer());
            if (layerBytes.byteLength > 25 * 1024 * 1024) throw new Error("A layer image exceeds the 25 MB limit.");
            const layerExt = extensionFor(layerResponse.headers.get("content-type") || "application/octet-stream", "image");
            await saveAsset(layer as Record<string, any>, layerBytes, `layer-${scene.id}-${layer.id}${layerExt}`, "assetUrl");
          }
        }
      }
    }

    const projectPath = path.join(jobDir, "project.json");
    await fs.writeFile(projectPath, JSON.stringify(project), "utf8");
    const job: RenderJob = {
      id, status: "queued", progress: 1, message: "Preparing the Remotion render…",
      createdAt: Date.now(), updatedAt: Date.now(), outputPath
    };
    state.jobs.set(id, job);
    state.activeJobId = id;
    await persistJob(job);

    const scriptPath = path.join(process.cwd(), "video-engine", "render-long-lecture.mjs");
    // The in-app exporter must stay usable for arbitrary editor projects:
    // the CLI's strict media gate (semantic match + live reachability +
    // pixel audit) is a delivery gate for curated plans, not a hard wall
    // for user exports. Pass --no-strict explicitly so spawn honours the
    // caller's intent instead of inheriting the CLI default. Strict QA
    // remains available via the qa stage for projects that opt in.
    const child = spawn(process.execPath, [scriptPath, projectPath, outputPath, "--no-strict"], {
      cwd: process.cwd(),
      env: { ...process.env, RENDER_CONCURRENCY: process.env.RENDER_CONCURRENCY || "2" },
      stdio: ["ignore", "pipe", "pipe"],
      detached: process.platform !== "win32"
    });
    job.child = child;
    job.status = "rendering";
    job.message = "Rendering MP4 with Remotion…";
    job.updatedAt = Date.now();
    await persistJob(job);

    let stdoutBuffer = "";
    let logTail = "";
    let lastPersistAt = 0;
    const consume = (chunk: Buffer) => {
      stdoutBuffer += chunk.toString();
      const lines = stdoutBuffer.split(/\r?\n/);
      stdoutBuffer = lines.pop() ?? "";
      for (const line of lines) {
        logTail = (logTail + line + "\n").slice(-4000);
        const match = /PROGRESS:\s*(\d{1,3})/.exec(line);
        if (match) job.progress = Math.max(job.progress, Math.min(95, Number(match[1])));
        if (line.includes("Bundling Remotion")) job.message = "Preparing video scenes…";
        else if (line.includes("Rendering segment")) job.message = line.trim();
        else if (line.includes("Joining rendered segments")) job.message = "Joining video segments…";
        else if (line.includes("Mixing background music")) job.message = "Mixing background music…";
        job.updatedAt = Date.now();
      }
      if (Date.now() - lastPersistAt > 1000) {
        lastPersistAt = Date.now();
        void persistJob(job).catch(() => undefined);
      }
    };
    child.stdout?.on("data", consume);
    child.stderr?.on("data", consume);
    child.once("error", async (error) => {
      job.status = "failed";
      job.error = error.message;
      job.message = "The render worker could not start.";
      job.updatedAt = Date.now();
      state.activeJobId = null;
      await fs.rm(assetDir, { recursive: true, force: true }).catch(() => undefined);
      await persistJob(job).catch(() => undefined);
    });
    child.once("close", async (code, signal) => {
      job.child = undefined;
      state.activeJobId = null;
      await fs.rm(assetDir, { recursive: true, force: true }).catch(() => undefined);
      if (job.status === "cancelled") return;
      if (code === 0) {
        job.status = "completed";
        job.progress = 100;
        job.message = "MP4 is ready to download.";
      } else {
        job.status = "failed";
        job.error = (logTail.trim() ? logTail.trim() + "\n" : "") + "Render process exited with code " + String(code) + (signal ? " (signal " + signal + ")" : "") + ". Check the server logs and ensure FFmpeg and the Remotion browser are installed.";
        job.message = "Video rendering failed.";
      }
      job.updatedAt = Date.now();
      await persistJob(job).catch(() => undefined);
    });
    return job;
  } catch (error) {
    if (state.activeJobId === id) state.activeJobId = null;
    state.jobs.delete(id);
    await fs.rm(jobDir, { recursive: true, force: true }).catch(() => undefined);
    await fs.rm(assetDir, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
}

export async function getRenderJob(id: string) {
  const existing = store().jobs.get(id);
  if (existing) return existing;
  const root = process.env.RENDER_DATA_DIR || path.join(os.tmpdir(), "lecture-studio-renders");
  const metadataPath = path.join(root, id, "job.json");
  try {
    const saved = JSON.parse(await fs.readFile(metadataPath, "utf8")) as RenderJob;
    const job: RenderJob = { ...saved, child: undefined };
    if (job.status === "queued" || job.status === "rendering") {
      job.status = "failed";
      job.message = "The server restarted while this render was running. Start a new export.";
      job.error = "Active render processes cannot resume after a server restart.";
      job.updatedAt = Date.now();
      await persistJob(job);
    } else if (job.status === "completed") {
      const output = await fs.stat(job.outputPath).catch(() => null);
      if (!output?.isFile() || output.size === 0) {
        job.status = "failed";
        job.message = "The completed MP4 is no longer available.";
        job.error = "The render output file is missing from the configured storage directory.";
        job.updatedAt = Date.now();
        await persistJob(job);
      }
    }
    store().jobs.set(id, job);
    return job;
  } catch {
    return undefined;
  }
}

export function cancelRender(id: string) {
  const job = store().jobs.get(id);
  if (!job || job.status !== "rendering") return false;
  job.status = "cancelled";
  job.message = "Render cancelled.";
  job.updatedAt = Date.now();
  void persistJob(job).catch(() => undefined);
  if (job.child?.pid && process.platform !== "win32") {
    try { process.kill(-job.child.pid, "SIGTERM"); } catch { job.child.kill("SIGTERM"); }
  } else job.child?.kill("SIGTERM");
  return true;
}

export async function readRenderedVideo(id: string) {
  const job = await getRenderJob(id);
  if (!job || job.status !== "completed") return null;
  try {
    return await fs.readFile(job.outputPath);
  } catch {
    job.status = "failed";
    job.message = "The MP4 file is no longer available.";
    job.error = "The completed render output could not be read from storage.";
    job.updatedAt = Date.now();
    await persistJob(job).catch(() => undefined);
    return null;
  }
}

/**
 * Stream a completed render for download without loading the whole MP4
 * into memory (a 300s lecture can be 60MB+). Supports single-range
 * requests so browsers/media players can seek and resume downloads.
 * Returns null when the job is not completed or the file is gone.
 */
export async function readRenderedVideoStream(
  id: string,
  rangeHeader?: string | null
): Promise<{
  stream: import("node:stream").Readable;
  status: number;
  size: number;
  start: number;
  end: number;
  contentRange: string | null;
} | null> {
  const job = await getRenderJob(id);
  if (!job || job.status !== "completed") return null;
  let size: number;
  try {
    const stat = await fs.stat(job.outputPath);
    if (!stat.isFile() || stat.size === 0) return null;
    size = stat.size;
  } catch {
    job.status = "failed";
    job.message = "The MP4 file is no longer available.";
    job.error = "The completed render output could not be read from storage.";
    job.updatedAt = Date.now();
    await persistJob(job).catch(() => undefined);
    return null;
  }

  const { createReadStream } = await import("node:fs");
  if (!rangeHeader) {
    return {
      stream: createReadStream(job.outputPath),
      status: 200,
      size,
      start: 0,
      end: size - 1,
      contentRange: null
    };
  }
  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
  if (!match || (!match[1] && !match[2])) {
    return {
      stream: createReadStream(job.outputPath),
      status: 200,
      size,
      start: 0,
      end: size - 1,
      contentRange: null
    };
  }
  let start: number;
  let end: number;
  if (!match[1]) {
    // Suffix range: last N bytes.
    const suffix = Number(match[2]);
    if (!Number.isFinite(suffix) || suffix <= 0) {
      return {
        stream: createReadStream(job.outputPath),
        status: 200,
        size,
        start: 0,
        end: size - 1,
        contentRange: null
      };
    }
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Number(match[2]) : size - 1;
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) {
    // Serve an empty 416-compatible stream via a zero-length read.
    return {
      stream: createReadStream(job.outputPath, { start: 0, end: -1 }),
      status: 416,
      size,
      start,
      end,
      contentRange: `bytes */${size}`
    };
  }
  end = Math.min(end, size - 1);
  return {
    stream: createReadStream(job.outputPath, { start, end }),
    status: 206,
    size,
    start,
    end,
    contentRange: `bytes ${start}-${end}/${size}`
  };
}
