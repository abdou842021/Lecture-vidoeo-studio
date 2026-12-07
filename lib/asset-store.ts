import { randomUUID } from "node:crypto";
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
  createdAt: number;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TTL_MS = 12 * 60 * 60 * 1000;

function cacheRoot() {
  const base = process.env.RENDER_DATA_DIR || path.join(os.tmpdir(), "lecture-studio-renders");
  return path.join(base, "asset-cache");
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

export async function saveTtsAudio(audio: Buffer, meta: Omit<StoredTtsMeta, "id" | "createdAt">): Promise<StoredTtsMeta> {
  const dir = path.join(cacheRoot(), "tts");
  await fs.mkdir(dir, { recursive: true });
  void pruneExpired(dir);
  const id = randomUUID();
  const mimeType = meta.mimeType === "audio/wav" ? "audio/wav" : "audio/mpeg";
  const ext = mimeType === "audio/wav" ? "wav" : "mp3";
  const fullMeta: StoredTtsMeta = { ...meta, mimeType, id, createdAt: Date.now() };
  await fs.writeFile(path.join(dir, `${id}.${ext}`), audio);
  await fs.writeFile(path.join(dir, `${id}.json`), JSON.stringify(fullMeta), "utf8");
  return fullMeta;
}

export async function readTtsAudio(id: string): Promise<{ buffer: Buffer; meta?: StoredTtsMeta } | null> {
  if (!isValidAssetId(id)) return null;
  const dir = path.join(cacheRoot(), "tts");
  try {
    let meta: StoredTtsMeta | undefined;
    try {
      meta = JSON.parse(await fs.readFile(path.join(dir, `${id}.json`), "utf8")) as StoredTtsMeta;
    } catch {
      meta = undefined;
    }
    const preferredExt = meta?.mimeType === "audio/wav" ? "wav" : "mp3";
    const buffer = await fs.readFile(path.join(dir, `${id}.${preferredExt}`)).catch(async () => {
      const altExt = preferredExt === "wav" ? "mp3" : "wav";
      return fs.readFile(path.join(dir, `${id}.${altExt}`));
    });
    return { buffer, meta };
  } catch {
    return null;
  }
}

export async function saveGeneratedImage(image: Buffer): Promise<string> {
  const dir = path.join(cacheRoot(), "images");
  await fs.mkdir(dir, { recursive: true });
  void pruneExpired(dir);
  const id = randomUUID();
  await fs.writeFile(path.join(dir, `${id}.png`), image);
  return id;
}

export async function readGeneratedImage(id: string): Promise<Buffer | null> {
  if (!isValidAssetId(id)) return null;
  const dir = path.join(cacheRoot(), "images");
  try {
    return await fs.readFile(path.join(dir, `${id}.png`));
  } catch {
    return null;
  }
}
