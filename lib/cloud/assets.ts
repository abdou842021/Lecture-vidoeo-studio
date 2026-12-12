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
