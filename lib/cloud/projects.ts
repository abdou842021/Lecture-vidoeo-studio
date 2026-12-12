import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";

export type CloudProjectInput = {
  title: string;
  language?: string;
  aspectRatio?: string;
  settings?: Json;
};

export async function listCloudProjects() {
  const supabase = await createClient();
  const { data: claimsData, error: authError } = await supabase.auth.getClaims();
  if (authError) throw authError;
  const userId = claimsData?.claims?.sub;
  if (!userId) throw new Error("Sign in before loading cloud projects.");

  const { data, error } = await supabase
    .from("projects")
    .select("*")
    .eq("owner_id", userId)
    .order("updated_at", { ascending: false });
  if (error) throw error;
  return data;
}

export async function createCloudProject(input: CloudProjectInput) {
  const supabase = await createClient();
  const { data: claimsData, error: authError } = await supabase.auth.getClaims();
  if (authError) throw authError;
  const userId = claimsData?.claims?.sub;
  if (!userId) throw new Error("Sign in before saving a cloud project.");

  const { data, error } = await supabase
    .from("projects")
    .insert({
      owner_id: userId,
      title: input.title.trim(),
      language: input.language ?? "en",
      aspect_ratio: input.aspectRatio ?? "16:9",
      settings: input.settings ?? {},
    })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function updateCloudProject(projectId: string, changes: Partial<CloudProjectInput>) {
  const supabase = await createClient();
  const { data: claimsData, error: authError } = await supabase.auth.getClaims();
  if (authError) throw authError;
  const userId = claimsData?.claims?.sub;
  if (!userId) throw new Error("Sign in before updating a cloud project.");

  const update = {
    ...(changes.title !== undefined ? { title: changes.title.trim() } : {}),
    ...(changes.language !== undefined ? { language: changes.language } : {}),
    ...(changes.aspectRatio !== undefined ? { aspect_ratio: changes.aspectRatio } : {}),
    ...(changes.settings !== undefined ? { settings: changes.settings } : {}),
  };
  const { data, error } = await supabase
    .from("projects")
    .update(update)
    .eq("id", projectId)
    .eq("owner_id", userId)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}
