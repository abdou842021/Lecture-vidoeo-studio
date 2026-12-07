import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export type RenderStatus = "queued" | "rendering" | "completed" | "failed" | "cancelled";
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

export function mayStartRender(ip: string) {
  const state = store();
  const now = Date.now();
  const recent = (state.requests.get(ip) ?? []).filter((time) => now - time < 60 * 60 * 1000);
  if (recent.length >= 3) return false;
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

export async function startRender(project: Record<string, any>, files: Map<number, File>) {
  const state = store();
  if (state.activeJobId) throw new Error("Another video is currently rendering. Wait for it to finish before starting a new export.");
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
    const allowedHosts = ["images.unsplash.com", "plus.unsplash.com", "images.pexels.com", "videos.pexels.com", "cdn.pixabay.com", "upload.wikimedia.org"];
    const isAllowedMediaUrl = (value: string) => {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password && !url.port &&
        allowedHosts.some((host) => url.hostname === host || url.hostname.endsWith("." + host));
    };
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
    const saveAsset = async (scene: Record<string, any>, bytes: Buffer, filename: string) => {
      totalAssetBytes += bytes.byteLength;
      if (bytes.byteLength > 25 * 1024 * 1024 || totalAssetBytes > 50 * 1024 * 1024) {
        throw new Error("Media assets exceed the 25 MB per-file or 50 MB total render upload limit.");
      }
      await fs.writeFile(path.join(assetDir, filename), bytes, { flag: "wx" });
      scene.assetUrl = "/render-assets/" + id + "/" + filename;
    };

    for (const scene of scenes) {
      const file = files.get(Number(scene.id));
      if (file) {
        const expected = scene.kind === "audio" ? "audio/" : scene.kind === "video" ? "video/" : scene.kind === "image" ? "image/" : "";
        if (expected && !file.type.startsWith(expected)) throw new Error("The uploaded file type does not match scene " + String(scene.title ?? scene.id) + ".");
        const ext = path.extname(file.name).toLowerCase().replace(/[^.a-z0-9]/g, "") || (file.type.startsWith("audio/") ? ".mp3" : file.type.startsWith("video/") ? ".mp4" : ".jpg");
        const filename = "scene-" + String(scene.id) + ext;
        await saveAsset(scene, Buffer.from(await file.arrayBuffer()), filename);
        scene.assetName = file.name;
      } else if (typeof scene.assetUrl === "string" && scene.assetUrl.startsWith("blob:")) {
        throw new Error('The local file for scene "' + String(scene.title ?? scene.id) + '" is no longer available. Reattach it before exporting.');
      } else if (typeof scene.assetUrl === "string" && scene.assetUrl.length > 0) {
        if (!["image", "video"].includes(String(scene.kind))) throw new Error("Only image and video scenes can use remote media URLs. Upload audio directly to an audio scene.");
        let currentUrl = scene.assetUrl;
        let response: Response | undefined;
        for (let redirect = 0; redirect <= 4; redirect += 1) {
          if (!isAllowedMediaUrl(currentUrl)) throw new Error("The selected media URL or its redirect target is not on the approved media host list.");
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
        await saveAsset(scene, bytes, "scene-" + String(scene.id) + ext);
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
    const child = spawn(process.execPath, [scriptPath, projectPath, outputPath], {
      cwd: process.cwd(),
      env: { ...process.env, RENDER_CONCURRENCY: process.env.RENDER_CONCURRENCY || "1" },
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
        logTail = (logTail + line + "\\n").slice(-4000);
        const match = /PROGRESS:\s*(\d{1,3})/.exec(line);
        if (match) job.progress = Math.max(job.progress, Math.min(95, Number(match[1])));
        if (line.includes("Bundling Remotion")) job.message = "Preparing video scenes…";
        else if (line.includes("Rendering segment")) job.message = line.trim();
        else if (line.includes("Joining rendered segments")) job.message = "Joining video segments…";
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
        job.error = (logTail.trim() ? logTail.trim() + "\\n" : "") + "Render process exited with code " + String(code) + (signal ? " (signal " + signal + ")" : "") + ". Check the server logs and ensure FFmpeg and the Remotion browser are installed.";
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
