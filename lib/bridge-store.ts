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

export async function saveBridgeProject(project: Record<string, any>): Promise<BridgeStoredProject> {
  const dir = projectsDir();
  await fs.mkdir(dir, { recursive: true });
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
  await fs.writeFile(path.join(projectsDir(), `${id}.json`), JSON.stringify(record, null, 2), "utf8");
  return record;
}

export async function deleteBridgeProject(id: string): Promise<boolean> {
  if (!isValidAssetId(id)) return false;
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

export async function listBridgeProjects(): Promise<BridgeProjectSummary[]> {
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
      summaries.push({
        id: record.id,
        name: typeof record.project?.name === "string" && record.project.name.trim() ? record.project.name : "Untitled bridge project",
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
        scenesCount: Array.isArray(record.project?.scenes) ? record.project.scenes.length : 0,
        ...(typeof record.project?.aspectRatio === "string" ? { aspectRatio: record.project.aspectRatio as string } : {})
      });
    } catch {
      // Skip unreadable project files instead of failing the whole list.
    }
  }
  return summaries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function readBridgeProject(id: string): Promise<BridgeStoredProject | null> {
  if (!isValidAssetId(id)) return null;
  try {
    const raw = await fs.readFile(path.join(projectsDir(), `${id}.json`), "utf8");
    return JSON.parse(raw) as BridgeStoredProject;
  } catch {
    return null;
  }
}
