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
