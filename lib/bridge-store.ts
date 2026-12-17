import { randomBytes, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { isValidAssetId } from "@/lib/asset-store";

export type BridgeStoredProject = {
  id: string;
  viewToken: string;
  createdAt: string;
  updatedAt: string;
  project: Record<string, any>;
};

function projectsDir() {
  const root = process.env.RENDER_DATA_DIR || path.join(os.tmpdir(), "lecture-studio-renders");
  return path.join(root, "bridge-projects");
}

// Persistent storage (Vercel Blob) when BLOB_READ_WRITE_TOKEN is set: bridge
// projects are JSON records shared across serverless instances, unlike the
// per-instance temp dir fallback below (which loses projects between
// instances — e.g. a project created by ChatGPT over MCP is invisible to the
// next request landing on a different instance). Records live at
// bridge-projects/<uuid>.json (public access, same pattern as
// lib/asset-store.ts; the UUID pathname is unguessable).
function blobToken(): string | undefined {
  return process.env.BLOB_READ_WRITE_TOKEN || undefined;
}

function blobPathname(id: string): string {
  return `bridge-projects/${id}.json`;
}

async function blobPutRecord(record: BridgeStoredProject): Promise<boolean> {
  const token = blobToken();
  if (!token) return false;
  const { put } = await import("@vercel/blob");
  // Dashboard stores may be public or private; try the asset-store pattern
  // (public) first, then private, so either store type works.
  for (const access of ["public", "private"] as const) {
    try {
      await put(blobPathname(record.id), JSON.stringify(record), {
        access,
        token,
        addRandomSuffix: false,
        contentType: "application/json"
      });
      return true;
    } catch {
      // try the other access mode
    }
  }
  return false;
}

async function blobFindUrl(id: string): Promise<string | null> {
  const token = blobToken();
  if (!token) return null;
  try {
    const { list } = await import("@vercel/blob");
    const { blobs } = await list({ prefix: "bridge-projects/", token, limit: 1000 });
    return blobs.find((b) => b.pathname === blobPathname(id))?.url ?? null;
  } catch {
    return null;
  }
}

async function blobGetRecord(id: string): Promise<BridgeStoredProject | null> {
  const token = blobToken();
  if (!token) return null;
  try {
    const { get } = await import("@vercel/blob");
    // Public stores read by pathname directly; private stores need the
    // resolved blob URL from list() first.
    try {
      const res = await get(blobPathname(id), { access: "public", token });
      if (res && res.statusCode === 200 && res.stream) {
        return JSON.parse(await new Response(res.stream).text()) as BridgeStoredProject;
      }
    } catch { /* fall through to private lookup */ }
    const url = await blobFindUrl(id);
    if (!url) return null;
    const res = await get(url, { access: "private", token });
    if (!res || res.statusCode !== 200 || !res.stream) return null;
    const text = await new Response(res.stream).text();
    return JSON.parse(text) as BridgeStoredProject;
  } catch {
    return null;
  }
}

async function blobDelete(id: string): Promise<boolean> {
  const token = blobToken();
  if (!token) return false;
  try {
    const url = await blobFindUrl(id);
    if (!url) return false;
    const { del } = await import("@vercel/blob");
    await del(url, { token });
    return true;
  } catch {
    return false;
  }
}

async function blobListRecords(): Promise<BridgeStoredProject[]> {
  const token = blobToken();
  if (!token) return [];
  try {
    const { list } = await import("@vercel/blob");
    const { blobs } = await list({ prefix: "bridge-projects/", token, limit: 1000 });
    const records: BridgeStoredProject[] = [];
    for (const blob of blobs) {
      try {
        const record = await blobGetRecord(blob.pathname.replace(/^bridge-projects\//, "").replace(/\.json$/, ""));
        if (record) records.push(record);
      } catch {
        // Skip unreadable project blobs instead of failing the whole list.
      }
    }
    return records;
  } catch {
    return [];
  }
}

export async function saveBridgeProject(project: Record<string, any>): Promise<BridgeStoredProject> {
  const id = randomUUID();
  const viewToken = randomBytes(18).toString("hex");
  const now = new Date().toISOString();
  const record: BridgeStoredProject = {
    id,
    viewToken,
    createdAt: now,
    updatedAt: now,
    project
  };
  if (await blobPutRecord(record)) return record;
  const dir = projectsDir();
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, `${id}.json`), JSON.stringify(record, null, 2), "utf8");
  return record;
}

export async function updateBridgeProject(id: string, project: Record<string, any>): Promise<BridgeStoredProject | null> {
  const existing = await readBridgeProject(id);
  if (!existing) return null;
  const record: BridgeStoredProject = {
    ...existing,
    project,
    updatedAt: new Date().toISOString()
  };
  if (await blobPutRecord(record)) return record;
  await fs.writeFile(path.join(projectsDir(), `${id}.json`), JSON.stringify(record, null, 2), "utf8");
  return record;
}

export async function deleteBridgeProject(id: string): Promise<boolean> {
  if (!isValidAssetId(id)) return false;
  if (blobToken()) return blobDelete(id);
  try {
    await fs.rm(path.join(projectsDir(), `${id}.json`));
    return true;
  } catch {
    return false;
  }
}

export type BridgeProjectSummary = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  scenesCount: number;
  aspectRatio?: string;
};

function toSummary(record: BridgeStoredProject): BridgeProjectSummary {
  return {
    id: record.id,
    name: typeof record.project?.name === "string" && record.project.name.trim() ? record.project.name : "Untitled bridge project",
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    scenesCount: Array.isArray(record.project?.scenes) ? record.project.scenes.length : 0,
    ...(typeof record.project?.aspectRatio === "string" ? { aspectRatio: record.project.aspectRatio as string } : {})
  };
}

export async function listBridgeProjects(): Promise<BridgeProjectSummary[]> {
  if (blobToken()) {
    const records = await blobListRecords();
    return records.map(toSummary).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  const dir = projectsDir();
  let files: string[] = [];
  try {
    files = await fs.readdir(dir);
  } catch {
    return [];
  }
  const summaries: BridgeProjectSummary[] = [];
  for (const file of files) {
    if (!file.endsWith(".json")) continue;
    const id = file.slice(0, -5);
    if (!isValidAssetId(id)) continue;
    try {
      const raw = await fs.readFile(path.join(dir, file), "utf8");
      const record = JSON.parse(raw) as BridgeStoredProject;
      summaries.push(toSummary(record));
    } catch {
      // Skip unreadable project files instead of failing the whole list.
    }
  }
  return summaries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function readBridgeProject(id: string): Promise<BridgeStoredProject | null> {
  if (!isValidAssetId(id)) return null;
  if (blobToken()) return blobGetRecord(id);
  try {
    const raw = await fs.readFile(path.join(projectsDir(), `${id}.json`), "utf8");
    return JSON.parse(raw) as BridgeStoredProject;
  } catch {
    return null;
  }
}
