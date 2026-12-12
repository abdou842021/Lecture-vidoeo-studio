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

export async function listCloudSourceFiles(projectId: string) {
  const supabase = createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!authData.user) throw new Error("Sign in before loading source lectures.");

  const { data, error } = await supabase
    .from("source_files")
    .select("id,project_id,file_name,mime_type,size_bytes,storage_path,extraction_status,extracted_text,created_at")
    .eq("project_id", projectId)
    .eq("owner_id", authData.user.id)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data;
}

export async function updateCloudSourceExtraction(
  fileId: string,
  extractedText: string,
  status: "done" | "failed" = "done",
) {
  const supabase = createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!authData.user) throw new Error("Sign in before updating lecture extraction.");

  const { data, error } = await supabase
    .from("source_files")
    .update({
      extracted_text: status === "done" ? extractedText : null,
      extraction_status: status,
    })
    .eq("id", fileId)
    .eq("owner_id", authData.user.id)
    .select("id,extraction_status,extracted_text")
    .single();
  if (error) throw error;
  return data;
}

export async function getCloudSourceDownloadUrl(
  storagePath: string,
  expiresInSeconds = 300,
  download = false,
) {
  const supabase = createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!authData.user) throw new Error("Sign in before downloading source lectures.");
  if (!storagePath.startsWith(authData.user.id + "/")) {
    throw new Error("The requested file does not belong to the signed-in user.");
  }
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(storagePath, expiresInSeconds, { download });
  if (error) throw error;
  return data.signedUrl;
}

export async function deleteCloudSourceFile(fileId: string) {
  const supabase = createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!authData.user) throw new Error("Sign in before deleting source lectures.");

  const { data: file, error: readError } = await supabase
    .from("source_files")
    .select("id,storage_path")
    .eq("id", fileId)
    .eq("owner_id", authData.user.id)
    .single();
  if (readError) throw readError;

  const { error: deleteError } = await supabase
    .from("source_files")
    .delete()
    .eq("id", fileId)
    .eq("owner_id", authData.user.id);
  if (deleteError) throw deleteError;

  const { error: storageError } = await supabase.storage.from(BUCKET).remove([file.storage_path]);
  if (storageError) {
    console.warn("Source file metadata was deleted, but its storage object could not be removed.", storageError);
  }
}

export type CloudSourceFileRow = {
  id: string;
  file_name: string;
  mime_type: string | null;
  size_bytes: number | null;
  storage_path: string | null;
  extraction_status: string;
  extracted_text: string | null;
};

export type CloudSourceFile = {
  id: string;
  fileName: string;
  mimeType: string | null;
  sizeBytes: number | null;
  storagePath?: string;
  extractionStatus: "pending" | "processing" | "done" | "failed";
  extractedText: string | null;
};

/** Convert the Supabase row shape to the editor's camelCase source-file model. */
export function mapCloudSourceFile(row: CloudSourceFileRow): CloudSourceFile {
  const extractionStatus = row.extraction_status === "done"
    || row.extraction_status === "failed"
    || row.extraction_status === "processing"
    ? row.extraction_status
    : "pending";
  return {
    id: row.id,
    fileName: row.file_name,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    ...(row.storage_path ? { storagePath: row.storage_path } : {}),
    extractionStatus,
    extractedText: row.extracted_text,
  };
}
