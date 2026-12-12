"use server";

import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";

const BUCKET = "studio-files";

type JsonObject = { [key: string]: Json | undefined };

function asObject(value: Json | null): JsonObject {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as JsonObject
    : {};
}

function statusOf(value: string): "pending" | "processing" | "done" | "failed" {
  return value === "processing" || value === "done" || value === "failed" ? value : "pending";
}

/**
 * Restores the cloud-backed editor data in one authenticated operation.
 * Private storage objects are converted to short-lived signed URLs; storage
 * paths are retained so the editor can re-sync without relying on those URLs.
 */
export async function loadCloudStudioProject(projectId: string) {
  const supabase = await createClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError) throw authError;
  const ownerId = claims?.claims?.sub;
  if (!ownerId) throw new Error("Sign in before opening a cloud project.");
  if (!projectId.trim()) throw new Error("A project ID is required.");

  const [
    { data: project, error: projectError },
    { data: sceneRows, error: scenesError },
    { data: sourceRows, error: sourceError },
    { data: assetRows, error: assetsError },
  ] = await Promise.all([
    supabase.from("projects").select("id,title,language,aspect_ratio,settings,updated_at")
      .eq("id", projectId).eq("owner_id", ownerId).single(),
    supabase.from("scenes").select("id,position,title,script,duration_ms,layout")
      .eq("project_id", projectId).eq("owner_id", ownerId).order("position", { ascending: true }),
    supabase.from("source_files").select("id,file_name,mime_type,size_bytes,storage_path,extraction_status,extracted_text,created_at")
      .eq("project_id", projectId).eq("owner_id", ownerId).order("created_at", { ascending: false }),
    supabase.from("assets").select("id,scene_id,kind,name,storage_path,metadata,created_at")
      .eq("project_id", projectId).eq("owner_id", ownerId).order("created_at", { ascending: true }),
  ]);

  if (projectError) throw projectError;
  if (scenesError) throw scenesError;
  if (sourceError) throw sourceError;
  if (assetsError) throw assetsError;

  const assets = await Promise.all((assetRows ?? []).map(async (asset) => {
    let url: string | undefined;
    if (asset.storage_path) {
      const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(asset.storage_path, 3600);
      if (error || !data?.signedUrl) {
        throw new Error(`Could not restore cloud asset "${asset.name}": ${error?.message ?? "signed URL unavailable"}`);
      }
      url = data.signedUrl;
    }
    return { ...asset, url };
  }));

  const newest = (items: typeof assets, kind: string) =>
    items.filter((asset) => asset.kind === kind)
      .slice()
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0];

  const scenes = (sceneRows ?? []).map((row) => {
    const layout = asObject(row.layout);
    const attached = assets.filter((asset) => asset.scene_id === row.id);
    const image = newest(attached, "image");
    const video = newest(attached, "video");
    const audio = newest(attached, "audio");
    const restored: Record<string, unknown> = {
      ...layout,
      id: typeof layout.editorSceneId === "string" || typeof layout.editorSceneId === "number"
        ? layout.editorSceneId
        : typeof layout.id === "string" || typeof layout.id === "number" ? layout.id : row.id,
      title: row.title,
      script: row.script,
      durationMs: row.duration_ms,
      imageUrl: image?.url ?? layout.imageUrl,
      imageStoragePath: image?.storage_path ?? layout.imageStoragePath,
      videoUrl: video?.url ?? layout.videoUrl,
      videoStoragePath: video?.storage_path ?? layout.videoStoragePath,
      narrationAudioUrl: audio?.url ?? layout.narrationAudioUrl,
      narrationAudioStoragePath: audio?.storage_path ?? layout.narrationAudioStoragePath,
    };
    delete restored.editorSceneId;
    return restored;
  });

  const music = newest(assets, "music");
  const musicMetadata = asObject(music?.metadata ?? null);
  const projectSettings = asObject(project.settings);
  const savedMusicVolume = typeof musicMetadata.volume === "number"
    ? musicMetadata.volume
    : typeof projectSettings.musicVolume === "number" ? projectSettings.musicVolume : 0.12;
  const sourceFiles = (sourceRows ?? []).map((file) => ({
    id: file.id,
    fileName: file.file_name,
    mimeType: file.mime_type,
    sizeBytes: file.size_bytes,
    storagePath: file.storage_path,
    extractionStatus: statusOf(file.extraction_status),
    extractedText: file.extracted_text,
    createdAt: file.created_at,
  }));

  return {
    id: project.id,
    name: project.title,
    language: project.language,
    aspectRatio: project.aspect_ratio,
    settings: project.settings,
    updatedAt: project.updated_at,
    scenes,
    sourceFiles,
    assets: assets.map((asset) => ({
      id: asset.id,
      sceneId: asset.scene_id,
      kind: asset.kind,
      name: asset.name,
      storagePath: asset.storage_path,
      url: asset.url,
      metadata: asset.metadata,
      createdAt: asset.created_at,
    })),
    backgroundMusicUrl: music?.url,
    backgroundMusicStoragePath: music?.storage_path ?? undefined,
    musicVolume: Math.min(1, Math.max(0, savedMusicVolume)),
  };
}

/** Restores the most recently updated owned project, or null when none exists. */
export async function loadLatestCloudStudioProject() {
  const supabase = await createClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError) throw authError;
  const ownerId = claims?.claims?.sub;
  if (!ownerId) throw new Error("Sign in before opening cloud projects.");

  const { data, error } = await supabase.from("projects").select("id")
    .eq("owner_id", ownerId)
    .neq("title", "Lecture Studio Media Library")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data?.id ? loadCloudStudioProject(data.id) : null;
}
