import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/database.types";

const BUCKET = "studio-files";

export type CloudSceneSnapshot = {
  id: string | number;
  title: string;
  description?: string;
  script?: string;
  duration?: string;
  durationMs?: number;
  [key: string]: unknown;
};

export type CloudProjectSnapshot = {
  id?: string;
  name: string;
  language?: string;
  aspectRatio?: "16:9" | "9:16" | "1:1";
  scenes: CloudSceneSnapshot[];
  settings?: Record<string, unknown>;
};

function durationMilliseconds(scene: CloudSceneSnapshot): number {
  if (Number.isFinite(scene.durationMs)) return Math.max(1000, Math.round(scene.durationMs!));
  const match = /^(\d{1,4}):(\d{2})$/.exec(scene.duration ?? "");
  if (!match || Number(match[2]) > 59) return 8000;
  return Math.max(1000, (Number(match[1]) * 60 + Number(match[2])) * 1000);
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function asJson(value: unknown): Json {
  return JSON.parse(JSON.stringify(value)) as Json;
}

/**
 * Persist a complete editor snapshot. The original editor scene ID is stored
 * inside layout.editorSceneId, while the database receives a stable UUID.
 * Deleted scenes and their scene-owned asset records are cleaned up.
 */
export async function saveCloudProjectSnapshot(snapshot: CloudProjectSnapshot) {
  const supabase = createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!auth.user) throw new Error("Sign in before saving to cloud.");

  let projectId = snapshot.id;
  if (projectId) {
    const { data, error } = await supabase
      .from("projects")
      .update({
        title: snapshot.name.trim() || "Untitled educational video",
        language: snapshot.language ?? "en",
        aspect_ratio: snapshot.aspectRatio ?? "16:9",
        settings: asJson(snapshot.settings ?? {}),
      })
      .eq("id", projectId)
      .eq("owner_id", auth.user.id)
      .select("id")
      .single();
    if (error) throw error;
    projectId = data.id;
  } else {
    const { data, error } = await supabase
      .from("projects")
      .insert({
        owner_id: auth.user.id,
        title: snapshot.name.trim() || "Untitled educational video",
        language: snapshot.language ?? "en",
        aspect_ratio: snapshot.aspectRatio ?? "16:9",
        settings: asJson(snapshot.settings ?? {}),
      })
      .select("id")
      .single();
    if (error) throw error;
    projectId = data.id;
  }

  const { data: existing, error: existingError } = await supabase
    .from("scenes")
    .select("id,layout")
    .eq("project_id", projectId)
    .eq("owner_id", auth.user.id);
  if (existingError) throw existingError;

  const existingIds = new Map<string, string>();
  for (const row of existing ?? []) {
    const layout = row.layout && typeof row.layout === "object" && !Array.isArray(row.layout)
      ? row.layout as Record<string, Json>
      : {};
    const editorId = layout.editorSceneId;
    if (typeof editorId === "string" || typeof editorId === "number") {
      existingIds.set(String(editorId), row.id);
    }
  }

  const sceneIdMap: Record<string, string> = {};
  const rows = snapshot.scenes.map((scene, position) => {
    const editorId = String(scene.id);
    const stableId = isUuid(editorId) ? editorId : existingIds.get(editorId) ?? crypto.randomUUID();
    sceneIdMap[editorId] = stableId;
    const fullLayout = { ...scene, editorSceneId: editorId };
    return {
      id: stableId,
      owner_id: auth.user.id,
      project_id: projectId!,
      position,
      title: scene.title,
      script: scene.script ?? scene.description ?? "",
      duration_ms: durationMilliseconds(scene),
      layout: asJson(fullLayout),
    };
  });

  if (rows.length) {
    const { error } = await supabase.from("scenes").upsert(rows, { onConflict: "id" });
    if (error) throw error;
  }

  const activeIds = new Set(rows.map((row) => row.id));
  const removedIds = (existing ?? []).map((row) => row.id).filter((id) => !activeIds.has(id));
  if (removedIds.length) {
    const { data: assets, error: assetReadError } = await supabase
      .from("assets")
      .select("storage_path")
      .eq("project_id", projectId)
      .in("scene_id", removedIds);
    if (assetReadError) throw assetReadError;

    const { error: assetDeleteError } = await supabase
      .from("assets")
      .delete()
      .eq("project_id", projectId)
      .in("scene_id", removedIds);
    if (assetDeleteError) throw assetDeleteError;

    const { error: sceneDeleteError } = await supabase
      .from("scenes")
      .delete()
      .eq("project_id", projectId)
      .in("id", removedIds);
    if (sceneDeleteError) throw sceneDeleteError;

    const paths = (assets ?? []).flatMap((asset) => asset.storage_path ? [asset.storage_path] : []);
    if (paths.length) {
      const { error } = await supabase.storage.from(BUCKET).remove(paths);
      if (error) console.warn("Cloud scene rows were removed, but some storage objects remain.", error);
    }
  }

  return { projectId, sceneIdMap, savedAt: new Date().toISOString() };
}

/** Restore a complete project snapshot, including all editor-specific scene fields. */
export async function loadCloudProjectSnapshot(projectId: string) {
  const supabase = createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!auth.user) throw new Error("Sign in before opening cloud projects.");

  const [{ data: project, error: projectError }, { data: rows, error: scenesError }] = await Promise.all([
    supabase.from("projects").select("*").eq("id", projectId).eq("owner_id", auth.user.id).single(),
    supabase.from("scenes").select("id,position,title,script,duration_ms,layout")
      .eq("project_id", projectId).eq("owner_id", auth.user.id).order("position"),
  ]);
  if (projectError) throw projectError;
  if (scenesError) throw scenesError;

  const scenes = (rows ?? []).map((row) => {
    const saved = row.layout && typeof row.layout === "object" && !Array.isArray(row.layout)
      ? row.layout as Record<string, Json>
      : {};
    const editorId = saved.editorSceneId;
    const restored = { ...saved, id: editorId ?? row.id, title: row.title, script: row.script, durationMs: row.duration_ms };
    delete (restored as Record<string, unknown>).editorSceneId;
    return restored;
  });

  return {
    id: project.id,
    name: project.title,
    language: project.language,
    aspectRatio: project.aspect_ratio,
    settings: project.settings,
    scenes,
    updatedAt: project.updated_at,
  };
}
