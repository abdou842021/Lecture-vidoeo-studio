import { createClient } from "@/lib/supabase/server";

const BUCKET = "studio-files";

function safeFileName(name: string) {
  return name.normalize("NFKC").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(-120) || "file";
}

export async function createOwnedUploadPath(projectId: string, fileName: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error) throw error;
  const userId = data?.claims?.sub;
  if (!userId) throw new Error("Sign in before uploading project files.");
  return { userId, path: userId + "/" + projectId + "/" + crypto.randomUUID() + "-" + safeFileName(fileName) };
}

export async function createPrivateDownloadUrl(path: string, expiresInSeconds = 300) {
  const supabase = await createClient();
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, expiresInSeconds);
  if (error) throw error;
  return data.signedUrl;
}
