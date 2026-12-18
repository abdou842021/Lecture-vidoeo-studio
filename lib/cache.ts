/**
 * Deterministic disk hash cache.
 *
 * Same input key -> same cached artifact across reruns (TTS audio, AI images).
 * Storage location:
 *   - RENDER_CACHE_DIR when explicitly set
 *   - temp dir on Vercel (serverless filesystem is read-only elsewhere)
 *   - <cwd>/data/cache locally (gitignored, persists between runs)
 *
 * Every write is atomic (temp file + rename) and failures are swallowed:
 * a cache problem must never break production, it only costs a recompute.
 */

import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export function cacheRoot(): string {
  const explicit = (process.env.RENDER_CACHE_DIR || "").trim();
  if (explicit) return explicit;
  if (process.env.VERCEL) return path.join(os.tmpdir(), "lecture-studio-cache");
  return path.join(process.cwd(), "data", "cache");
}

/** Stable JSON stringify: object keys sorted recursively, undefined dropped. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  const record = value as Record<string, unknown>;
  const entries = Object.keys(record)
    .filter((key) => record[key] !== undefined)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`);
  return `{${entries.join(",")}}`;
}

/** sha256 hex of the canonical JSON form of any key parts. */
export function cacheKey(parts: unknown): string {
  return createHash("sha256").update(canonicalJson(parts)).digest("hex");
}

function safeNamespace(namespace: string): string {
  const clean = String(namespace || "default").replace(/[^a-zA-Z0-9_-]/g, "_");
  return clean || "default";
}

export function cachePath(namespace: string, key: string, suffix = ""): string {
  return path.join(cacheRoot(), safeNamespace(namespace), `${key}${suffix}`);
}

async function readFileSafe(file: string): Promise<Buffer | null> {
  try {
    return await fs.readFile(file);
  } catch {
    return null;
  }
}

async function writeFileAtomic(file: string, data: Buffer | string): Promise<void> {
  try {
    await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
    await fs.writeFile(tmp, data);
    await fs.rename(tmp, file);
  } catch {
    // Read-only filesystem or crashed write: cache miss next time.
  }
}

export async function readJsonCache<T>(namespace: string, key: string): Promise<T | null> {
  const raw = await readFileSafe(cachePath(namespace, key, ".json"));
  if (!raw) return null;
  try {
    return JSON.parse(raw.toString("utf8")) as T;
  } catch {
    return null;
  }
}

export async function writeJsonCache(namespace: string, key: string, value: unknown): Promise<void> {
  await writeFileAtomic(cachePath(namespace, key, ".json"), JSON.stringify(value));
}

export async function readBufferCache(namespace: string, key: string): Promise<Buffer | null> {
  const raw = await readFileSafe(cachePath(namespace, key, ".bin"));
  return raw && raw.byteLength > 0 ? raw : null;
}

export async function writeBufferCache(namespace: string, key: string, data: Buffer): Promise<void> {
  await writeFileAtomic(cachePath(namespace, key, ".bin"), data);
}

/** Remove one cached entry (tests / invalidation). */
export async function clearCacheEntry(namespace: string, key: string): Promise<void> {
  await Promise.all([
    fs.rm(cachePath(namespace, key, ".json"), { force: true }).catch(() => undefined),
    fs.rm(cachePath(namespace, key, ".bin"), { force: true }).catch(() => undefined)
  ]);
}
