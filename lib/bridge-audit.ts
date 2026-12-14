import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

/**
 * Append-only audit log for mutating AI Bridge operations.
 * Stored as JSON lines next to bridge projects (RENDER_DATA_DIR or tmpdir).
 * Never record secrets (tokens/keys) here — ids and short details only.
 */

export type BridgeAuditEvent = {
  at: string;
  event: string;
  projectId?: string;
  renderId?: string;
  detail?: string;
};

function auditFile() {
  const root = process.env.RENDER_DATA_DIR || path.join(os.tmpdir(), "lecture-studio-renders");
  return path.join(root, "bridge", "audit.jsonl");
}

export async function recordBridgeEvent(
  event: string,
  detail?: { projectId?: string; renderId?: string; detail?: string }
): Promise<void> {
  try {
    const file = auditFile();
    await fs.mkdir(path.dirname(file), { recursive: true });
    const record: BridgeAuditEvent = {
      at: new Date().toISOString(),
      event,
      ...(detail?.projectId ? { projectId: detail.projectId } : {}),
      ...(detail?.renderId ? { renderId: detail.renderId } : {}),
      ...(detail?.detail ? { detail: detail.detail.slice(0, 300) } : {})
    };
    await fs.appendFile(file, JSON.stringify(record) + "\n", "utf8");
  } catch {
    // Auditing must never block the operation it describes.
  }
}

export async function readBridgeEvents(limit = 100): Promise<BridgeAuditEvent[]> {
  try {
    const raw = await fs.readFile(auditFile(), "utf8");
    const lines = raw.split("\n").filter(Boolean).slice(-Math.max(1, Math.min(500, limit)));
    const events: BridgeAuditEvent[] = [];
    for (const line of lines) {
      try {
        const parsed = JSON.parse(line) as BridgeAuditEvent;
        if (parsed && typeof parsed.event === "string" && typeof parsed.at === "string") events.push(parsed);
      } catch {
        // Skip corrupt lines instead of failing the whole read.
      }
    }
    return events;
  } catch {
    return [];
  }
}
