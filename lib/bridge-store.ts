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

export async function readBridgeProject(id: string): Promise<BridgeStoredProject | null> {
  if (!isValidAssetId(id)) return null;
  try {
    const raw = await fs.readFile(path.join(projectsDir(), `${id}.json`), "utf8");
    return JSON.parse(raw) as BridgeStoredProject;
  } catch {
    return null;
  }
}
