"use client";

import { createClient } from "@/lib/supabase/client";

const BUCKET = "studio-files";

function safeFileName(name: string) {
  return name.normalize("NFKC").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(-120) || "lecture";
}

export async function uploadCloudSourceFile(input: {
  projectId: string;
  file: File;
  extractedText?: string | null;
  extractionStatus?: string;
}) {
  const supabase = createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  const user = authData.user;
  if (!user) throw new Error("Sign in before uploading a source lecture.");

  const path = user.id + "/" + input.projectId + "/" + crypto.randomUUID() + "-" + safeFileName(input.file.name);
  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, input.file, {
    contentType: input.file.type || "application/octet-stream",
    upsert: false,
  });
  if (uploadError) throw uploadError;

  const { data, error } = await supabase.from("source_files").insert({
    owner_id: user.id,
    project_id: input.projectId,
    file_name: input.file.name,
    mime_type: input.file.type || null,
    size_bytes: input.file.size,
    storage_path: path,
    extraction_status: input.extractionStatus ?? "pending",
    extracted_text: input.extractedText ?? null,
  }).select("*").single();

  if (error) {
    await supabase.storage.from(BUCKET).remove([path]);
    throw error;
  }
  return data;
}
