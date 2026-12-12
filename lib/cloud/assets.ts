"use client";

import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/database.types";

const BUCKET = "studio-files";

function safeFileName(name: string) {
  return name.normalize("NFKC").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(-120) || "file";
}

export async function uploadCloudAsset(input: {
  projectId: string;
  file: File;
  kind: string;
  sceneId?: string | null;
  metadata?: Json;
}) {
  const supabase = createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  const user = authData.user;
  if (!user) throw new Error("Sign in before uploading project assets.");

  const path = user.id + "/" + input.projectId + "/" + crypto.randomUUID() + "-" + safeFileName(input.file.name);
  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, input.file, {
    contentType: input.file.type || "application/octet-stream",
    upsert: false,
  });
  if (uploadError) throw uploadError;

  const { data, error } = await supabase.from("assets").insert({
    owner_id: user.id,
    project_id: input.projectId,
    scene_id: input.sceneId ?? null,
    kind: input.kind,
    name: input.file.name,
    storage_path: path,
    metadata: input.metadata ?? {},
  }).select("*").single();

  if (error) {
    await supabase.storage.from(BUCKET).remove([path]);
    throw error;
  }
  return data;
}

export async function getCloudAssetDownloadUrl(path: string, expiresInSeconds = 300) {
  const supabase = createClient();
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, expiresInSeconds);
  if (error) throw error;
  return data.signedUrl;
}

export async function listCloudAssets(projectId: string, sceneId?: string) {
  const supabase = createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!authData.user) throw new Error("Sign in before loading project media.");

  let query = supabase.from("assets")
    .select("id,project_id,scene_id,kind,name,storage_path,metadata,created_at")
    .eq("project_id", projectId)
    .eq("owner_id", authData.user.id)
    .order("created_at", { ascending: false });
  if (sceneId) query = query.eq("scene_id", sceneId);
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

/** Remove all private background-music assets belonging to the signed-in user's project. */
export async function deleteCloudProjectMusic(projectId: string) {
  const supabase = createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!authData.user) throw new Error("Sign in before removing cloud background music.");

  const { data: assets, error: readError } = await supabase
    .from("assets")
    .select("id,storage_path")
    .eq("project_id", projectId)
    .eq("owner_id", authData.user.id)
    .eq("kind", "music");
  if (readError) throw readError;
  if (!assets?.length) return;

  const { error: deleteError } = await supabase.from("assets")
    .delete()
    .eq("project_id", projectId)
    .eq("owner_id", authData.user.id)
    .eq("kind", "music");
  if (deleteError) throw deleteError;

  const paths = assets.flatMap(asset => asset.storage_path ? [asset.storage_path] : []);
  if (paths.length) {
    const { error } = await supabase.storage.from(BUCKET).remove(paths);
    if (error) console.warn("Cloud music records were removed, but some storage objects remain.", error);
  }
}

export async function deleteCloudAsset(assetId: string) {
  const supabase = createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!authData.user) throw new Error("Sign in before deleting project media.");

  const { data: asset, error: readError } = await supabase
    .from("assets")
    .select("id,storage_path")
    .eq("id", assetId)
    .eq("owner_id", authData.user.id)
    .single();
  if (readError) throw readError;

  const { error: deleteError } = await supabase.from("assets")
    .delete()
    .eq("id", assetId)
    .eq("owner_id", authData.user.id);
  if (deleteError) throw deleteError;

  if (asset.storage_path) {
    const { error: storageError } = await supabase.storage.from(BUCKET).remove([asset.storage_path]);
    if (storageError) console.warn("Media record was deleted, but its storage object could not be removed.", storageError);
  }
}

export type CloudAssetRecord = {
  kind: string;
  created_at: string;
};

/** Returns the newest asset of a kind without mutating the source collection. */
export function newestAssetOfKind<T extends CloudAssetRecord>(
  assets: readonly T[],
  kind: string,
): T | undefined {
  return assets
    .filter((asset) => asset.kind === kind)
    .slice()
    .sort((left, right) => Date.parse(right.created_at) - Date.parse(left.created_at))[0];
}

const MAX_CLOUD_MEDIA_BYTES = 50 * 1024 * 1024;

type SessionMediaScene = {
  id: string;
  title: string;
  imageUrl?: string;
  imageStoragePath?: string;
  videoUrl?: string;
  videoStoragePath?: string;
  narrationAudioUrl?: string;
  narrationAudioStoragePath?: string;
};

type SessionMediaProject<TScene extends SessionMediaScene> = {
  scenes: TScene[];
  assets: { id: string; kind: string; name: string }[];
  backgroundMusicUrl?: string;
  backgroundMusicStoragePath?: string;
  musicVolume?: number;
};

/**
 * Promotes temporary browser blob URLs into private Supabase Storage.
 * Pass the sceneIdMap returned by saveCloudProjectSnapshot so asset rows
 * reference database UUIDs rather than editor-only scene identifiers.
 */
export async function persistSessionMediaToCloud<TScene extends SessionMediaScene>(
  project: SessionMediaProject<TScene>,
  projectId: string,
  sceneIdMap: Record<string, string> = {},
): Promise<SessionMediaProject<TScene>> {
  const supabase = createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  const user = authData.user;
  if (!user) throw new Error("Sign in before syncing session media.");

  const scenes = [...project.scenes];
  const createdPaths: string[] = [];
  const createdAssetIds: string[] = [];
  const addedAssets: SessionMediaProject<TScene>["assets"] = [];

  const uploadBlob = async (blob: Blob, name: string, kind: string, sceneId?: string) => {
    if (!blob.size || blob.size > MAX_CLOUD_MEDIA_BYTES) {
      throw new Error("Media is empty or exceeds the 50 MB cloud upload limit.");
    }
    const extension = (blob.type.split("/")[1] || (kind === "audio" || kind === "music" ? "mpeg" : kind === "video" ? "mp4" : "jpg"))
      .replace(/[^a-z0-9]/gi, "");
    const path = user.id + "/" + projectId + "/" + crypto.randomUUID() + "-" + kind + "." + extension;
    const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, blob, {
      contentType: blob.type || "application/octet-stream",
      cacheControl: "3600",
      upsert: false,
    });
    if (uploadError) throw uploadError;
    createdPaths.push(path);

    const assetId = crypto.randomUUID();
    const { error: rowError } = await supabase.from("assets").insert({
      id: assetId,
      owner_id: user.id,
      project_id: projectId,
      scene_id: sceneId ?? null,
      kind,
      name,
      storage_path: path,
      metadata: { provider: "session-upload", originalMimeType: blob.type || null },
    });
    if (rowError) throw rowError;
    createdAssetIds.push(assetId);

    const { data: signed, error: signedError } = await supabase.storage.from(BUCKET).createSignedUrl(path, 3600);
    if (signedError || !signed?.signedUrl) throw signedError ?? new Error("Could not create a private media preview URL.");
    addedAssets.push({ id: assetId, kind, name });
    return { path, url: signed.signedUrl };
  };

  try {
    for (let index = 0; index < scenes.length; index++) {
      const scene = scenes[index];
      if (!scene) continue;
      const fields = [
        { url: scene.imageUrl, path: scene.imageStoragePath, kind: "image", name: scene.title + " image" },
        { url: scene.videoUrl, path: scene.videoStoragePath, kind: "video", name: scene.title + " video" },
        { url: scene.narrationAudioUrl, path: scene.narrationAudioStoragePath, kind: "audio", name: scene.title + " narration" },
      ] as const;
      let next = { ...scene };
      for (const field of fields) {
        if (!field.url?.startsWith("blob:") || field.path) continue;
        const response = await fetch(field.url);
        if (!response.ok) throw new Error("Could not read temporary media for " + scene.title + ".");
        const result = await uploadBlob(await response.blob(), field.name, field.kind, sceneIdMap[scene.id] ?? scene.id);
        if (field.kind === "image") next = { ...next, imageUrl: result.url, imageStoragePath: result.path };
        if (field.kind === "video") next = { ...next, videoUrl: result.url, videoStoragePath: result.path };
        if (field.kind === "audio") next = { ...next, narrationAudioUrl: result.url, narrationAudioStoragePath: result.path };
      }
      scenes[index] = next as TScene;
    }

    let backgroundMusicUrl = project.backgroundMusicUrl;
    let backgroundMusicStoragePath = project.backgroundMusicStoragePath;
    if (backgroundMusicUrl?.startsWith("blob:") && !backgroundMusicStoragePath) {
      const response = await fetch(backgroundMusicUrl);
      if (!response.ok) throw new Error("Could not read temporary background music.");
      const result = await uploadBlob(await response.blob(), "Background music", "music");
      backgroundMusicUrl = result.url;
      backgroundMusicStoragePath = result.path;
    }

    return {
      ...project,
      scenes,
      assets: [...project.assets, ...addedAssets],
      backgroundMusicUrl,
      backgroundMusicStoragePath,
    };
  } catch (error) {
    if (createdAssetIds.length) {
      await supabase.from("assets").delete().eq("owner_id", user.id).in("id", createdAssetIds);
    }
    if (createdPaths.length) await supabase.storage.from(BUCKET).remove(createdPaths);
    throw error;
  }
}
