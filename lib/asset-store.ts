import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export type TtsCaptionCue = {
  startMs: number;
  endMs: number;
  text: string;
};

export type StoredTtsMeta = {
  id: string;
  voice: string;
  durationSeconds: number;
  captions: TtsCaptionCue[];
  mimeType?: "audio/mpeg" | "audio/wav";
  engine?: "groq-orpheus" | "edge-ws" | "google-translate" | "espeak-ng-local";
  requestedVoice?: string;
  createdAt: number;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TTL_MS = 12 * 60 * 60 * 1000;

function cacheRoot() {
  const base = process.env.RENDER_DATA_DIR || path.join(os.tmpdir(), "lecture-studio-renders");
  return path.join(base, "asset-cache");
}

// Optional persistent storage (Vercel Blob, free tier): when
// BLOB_READ_WRITE_TOKEN is set (auto-created when a Blob store is linked
// in Vercel), generated voices/images survive across serverless instances
// instead of living in one instance's temp dir. Without it, the local
// temp cache below is used unchanged (local dev / single-node hosts).
function blobToken() {
  return process.env.BLOB_READ_WRITE_TOKEN || undefined;
}

async function blobPut(pathname: string, body: Buffer | string, contentType: string): Promise<boolean> {
  const token = blobToken();
  if (!token) return false;
  try {
    const { put } = await import("@vercel/blob");
    await put(pathname, body, { access: "public", token, addRandomSuffix: false, contentType });
    return true;
  } catch {
    return false;
  }
}

async function blobGetBuffer(pathname: string): Promise<Buffer | null> {
  const token = blobToken();
  if (!token) return null;
  try {
    const { get } = await import("@vercel/blob");
    const res = await get(pathname, { access: "public", token });
    if (!res || res.statusCode !== 200 || !res.stream) return null;
    return Buffer.from(await new Response(res.stream).arrayBuffer());
  } catch {
    return null;
  }
}

export function isValidAssetId(id: unknown): id is string {
  return typeof id === "string" && UUID_RE.test(id);
}

async function pruneExpired(dir: string) {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const now = Date.now();
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const full = path.join(dir, entry.name);
      const stat = await fs.stat(full).catch(() => null);
      if (stat && now - stat.mtimeMs > TTL_MS) {
        await fs.rm(full, { force: true }).catch(() => undefined);
      }
    }
  } catch {
    // Ignore cleanup errors on missing directories.
  }
}

// Content-addressed id: identical audio+voice+engine+duration+captions
// always maps to the same stored asset, so a TTS cache hit never rewrites
// a duplicate copy under a fresh random id (the old behaviour on every
// saveTtsAudio call site). requestedVoice is deliberately excluded — the
// same audio reached via "auto" or an explicit voice is one asset.
function contentAddressedId(audio: Buffer, meta: Omit<StoredTtsMeta, "id" | "createdAt">, mimeType: string): string {
  const hash = createHash("sha256");
  hash.update(audio);
  hash.update(JSON.stringify([meta.voice, meta.engine || "", meta.durationSeconds, mimeType, meta.captions || []]));
  const hex = hash.digest("hex").slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export async function saveTtsAudio(audio: Buffer, meta: Omit<StoredTtsMeta, "id" | "createdAt">): Promise<StoredTtsMeta> {
  const dir = path.join(cacheRoot(), "tts");
  await fs.mkdir(dir, { recursive: true });
  void pruneExpired(dir);
  const mimeType = meta.mimeType === "audio/wav" ? "audio/wav" : "audio/mpeg";
  const ext = mimeType === "audio/wav" ? "wav" : "mp3";
  const id = contentAddressedId(audio, meta, mimeType);
  // Dedupe: same content already stored (locally or in Blob) — return the
  // existing meta without rewriting either copy.
  try {
    const existingMeta = JSON.parse(await fs.readFile(path.join(dir, `${id}.json`), "utf8")) as StoredTtsMeta;
    await fs.access(path.join(dir, `${id}.${ext}`));
    return existingMeta;
  } catch { /* not stored locally yet */ }
  if (blobToken()) {
    const metaBuffer = await blobGetBuffer(`tts/${id}.json`);
    if (metaBuffer) {
      try { return JSON.parse(metaBuffer.toString("utf8")) as StoredTtsMeta; } catch { /* fall through and rewrite */ }
    }
  }
  const fullMeta: StoredTtsMeta = { ...meta, mimeType, id, createdAt: Date.now() };
  if (blobToken()) {
    const [audioOk, metaOk] = await Promise.all([
      blobPut(`tts/${id}.${ext}`, audio, mimeType),
      blobPut(`tts/${id}.json`, JSON.stringify(fullMeta), "application/json")
    ]);
    if (audioOk && metaOk) return fullMeta;
  }
  await fs.writeFile(path.join(dir, `${id}.${ext}`), audio);
  await fs.writeFile(path.join(dir, `${id}.json`), JSON.stringify(fullMeta), "utf8");
  return fullMeta;
}

export async function readTtsAudio(id: string): Promise<{ buffer: Buffer; meta?: StoredTtsMeta } | null> {
  if (!isValidAssetId(id)) return null;
  const dir = path.join(cacheRoot(), "tts");
  let meta: StoredTtsMeta | undefined;
  try {
    meta = JSON.parse(await fs.readFile(path.join(dir, `${id}.json`), "utf8")) as StoredTtsMeta;
  } catch {
    meta = undefined;
  }
  const preferredExt = meta?.mimeType === "audio/wav" ? "wav" : "mp3";
  try {
    const buffer = await fs.readFile(path.join(dir, `${id}.${preferredExt}`)).catch(async () => {
      const altExt = preferredExt === "wav" ? "mp3" : "wav";
      return fs.readFile(path.join(dir, `${id}.${altExt}`));
    });
    return { buffer, meta };
  } catch {
    // Not in this instance's temp cache: try persistent Blob storage.
  }
  if (blobToken()) {
    if (!meta) {
      const metaBuffer = await blobGetBuffer(`tts/${id}.json`);
      if (metaBuffer) {
        try { meta = JSON.parse(metaBuffer.toString("utf8")) as StoredTtsMeta; } catch { meta = undefined; }
      }
    }
    const extensions = meta?.mimeType === "audio/wav" ? ["wav", "mp3"] : ["mp3", "wav"];
    for (const ext of extensions) {
      const buffer = await blobGetBuffer(`tts/${id}.${ext}`);
      if (buffer) return { buffer, meta };
    }
  }
  return null;
}

export async function saveGeneratedImage(image: Buffer): Promise<string> {
  const dir = path.join(cacheRoot(), "images");
  await fs.mkdir(dir, { recursive: true });
  void pruneExpired(dir);
  const id = randomUUID();
  if (blobToken() && await blobPut(`images/${id}.png`, image, "image/png")) return id;
  await fs.writeFile(path.join(dir, `${id}.png`), image);
  return id;
}

export async function readGeneratedImage(id: string): Promise<Buffer | null> {
  if (!isValidAssetId(id)) return null;
  const dir = path.join(cacheRoot(), "images");
  try {
    return await fs.readFile(path.join(dir, `${id}.png`));
  } catch {
    return blobGetBuffer(`images/${id}.png`);
  }
}

export async function saveGeneratedVideo(video: Buffer): Promise<string> {
  const dir = path.join(cacheRoot(), "videos");
  await fs.mkdir(dir, { recursive: true });
  void pruneExpired(dir);
  const id = randomUUID();
  if (blobToken() && await blobPut(`videos/${id}.mp4`, video, "video/mp4")) return id;
  await fs.writeFile(path.join(dir, `${id}.mp4`), video);
  return id;
}

export async function readGeneratedVideo(id: string): Promise<Buffer | null> {
  if (!isValidAssetId(id)) return null;
  const dir = path.join(cacheRoot(), "videos");
  try {
    return await fs.readFile(path.join(dir, `${id}.mp4`));
  } catch {
    return blobGetBuffer(`videos/${id}.mp4`);
  }
}
