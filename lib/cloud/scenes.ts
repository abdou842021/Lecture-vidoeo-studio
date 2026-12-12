import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";

export type CloudSceneInput = {
  id: string;
  position: number;
  title: string;
  script: string;
  durationMs: number;
  layout: Json;
};

async function getOwnedClient() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error) throw error;
  const ownerId = data?.claims?.sub;
  if (!ownerId) throw new Error("Sign in before syncing scenes.");
  return { supabase, ownerId };
}

export async function listCloudScenes(projectId: string) {
  const { supabase, ownerId } = await getOwnedClient();
  const { data, error } = await supabase
    .from("scenes")
    .select("*")
    .eq("project_id", projectId)
    .eq("owner_id", ownerId)
    .order("position", { ascending: true });
  if (error) throw error;
  return data;
}

export async function upsertCloudScenes(projectId: string, scenes: CloudSceneInput[]) {
  const { supabase, ownerId } = await getOwnedClient();
  if (scenes.length === 0) return [];

  const rows = scenes.map((scene) => ({
    id: scene.id,
    owner_id: ownerId,
    project_id: projectId,
    position: scene.position,
    title: scene.title,
    script: scene.script,
    duration_ms: scene.durationMs,
    layout: scene.layout,
  }));

  const { data, error } = await supabase
    .from("scenes")
    .upsert(rows, { onConflict: "id" })
    .select("*");
  if (error) throw error;
  return data;
}
