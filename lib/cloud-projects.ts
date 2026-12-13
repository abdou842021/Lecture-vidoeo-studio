"use client";

import { getStudioSupabase } from "@/lib/supabase-browser";
import { listProjectMedia } from "@/lib/local-media-vault";
import { validateCloudProjectSave } from "@/lib/cloud-project-validation";

const BUCKET = "lecture-video-private";
const MAX_FILE_SIZE = 50 * 1024 * 1024;

export type CloudProjectSummary = {
  id: string;
  title: string;
  language: "ar" | "en";
  aspect_ratio: "16:9" | "9:16" | "1:1";
  updated_at: string;
  created_at: string;
};

export type CloudScene = {
  id: number;
  title: string;
  duration: string;
  kind: "title" | "text" | "diagram" | "image" | "video" | "audio" | "caption";
  description: string;
  visualText: string;
  background: string;
  transition: "fade" | "slide" | "zoom" | "wipe" | "none";
  [key: string]: unknown;
};

export type CloudProjectSnapshot = {
  id?: string;
  name: string;
  language: "ar" | "en";
  aspectRatio: "16:9" | "9:16" | "1:1";
  showCaptions: boolean;
  musicVolume: number;
  scenes: CloudScene[];
};

export type RestoredCloudProject = CloudProjectSnapshot & {
  id: string;
  backgroundMusicUrl?: string;
  sourceFiles: Array<{
    id: string;
    fileName: string;
    mimeType: string | null;
    sizeBytes: number | null;
    extractionStatus: string;
    extractedText: string | null;
    downloadUrl: string;
  }>;
};

function clientOrThrow() {
  const client = getStudioSupabase();
  if (!client) throw new Error("Configure the Lecture Video Studio Supabase URL and publishable key first.");
  return client;
}

async function requireUser() {
  const client = clientOrThrow();
  const { data, error } = await client.auth.getUser();
  if (error) throw error;
  if (!data.user) throw new Error("Sign in to your private cloud workspace first.");
  return { client, user: data.user };
}

function durationMs(scene: CloudScene) {
  const match = /^(\d{1,4}):(\d{2})$/.exec(scene.duration || "");
  const seconds = match ? Number(match[1]) * 60 + Number(match[2]) : 15;
  return Math.max(1000, Math.min(7_200_000, seconds * 1000));
}

function withoutTemporaryUrls(scene: CloudScene): CloudScene {
  const copy = { ...scene };
  for (const key of ["assetUrl", "ttsAudioUrl"]) {
    const value = copy[key];
    if (typeof value !== "string") continue;
    // Signed Storage URLs are short-lived credentials. Persist the asset row/path,
    // never its bearer token inside the editable scene JSON.
    if (value.startsWith("blob:") || value.includes("/storage/v1/object/sign/") || /[?&]token=/i.test(value)) {
      delete copy[key];
    }
  }
  return copy;
}

export async function listCloudProjects(): Promise<CloudProjectSummary[]> {
  const { client, user } = await requireUser();
  const { data, error } = await client.from("projects")
    .select("id,title,language,aspect_ratio,updated_at,created_at")
    .eq("owner_id", user.id)
    .order("updated_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? []) as CloudProjectSummary[];
}

export async function saveCloudProject(
  snapshot: CloudProjectSnapshot,
  localProjectId: string,
  existingCloudId?: string
): Promise<{ cloudProjectId: string; savedAt: string }> {
  const { client, user } = await requireUser();
  // Validate the complete local snapshot and every media file before the first cloud write.
  // This prevents an oversized or orphaned local file from leaving a half-updated project.
  const mediaItems = (await listProjectMedia(localProjectId)).filter(item =>
    item.record.kind === "music" || snapshot.scenes.some(scene => scene.id === item.record.sceneId)
  );
  validateCloudProjectSave(snapshot, localProjectId, mediaItems);
  let cloudProjectId = existingCloudId;

  if (cloudProjectId) {
    const { data, error } = await client.from("projects").update({
      title: snapshot.name.trim().slice(0, 200) || "Untitled lecture",
      language: snapshot.language,
      aspect_ratio: snapshot.aspectRatio,
      settings: { showCaptions: snapshot.showCaptions, musicVolume: snapshot.musicVolume, localProjectId },
      updated_at: new Date().toISOString()
    }).eq("id", cloudProjectId).eq("owner_id", user.id).select("id").single();
    if (error) throw error;
    cloudProjectId = data.id;
  } else {
    const { data, error } = await client.from("projects").insert({
      owner_id: user.id,
      title: snapshot.name.trim().slice(0, 200) || "Untitled lecture",
      language: snapshot.language,
      aspect_ratio: snapshot.aspectRatio,
      settings: { showCaptions: snapshot.showCaptions, musicVolume: snapshot.musicVolume, localProjectId }
    }).select("id").single();
    if (error) throw error;
    cloudProjectId = data.id;
  }

  if (!cloudProjectId) throw new Error("Cloud project creation did not return an identifier.");

  const { data: previousScenes, error: previousScenesError } = await client.from("scenes")
    .select("id,layout").eq("project_id", cloudProjectId);
  if (previousScenesError) throw previousScenesError;
  const existingIdByLocal = new Map<number, string>();
  for (const row of previousScenes ?? []) {
    const layout = row.layout && typeof row.layout === "object" ? row.layout as Record<string, unknown> : {};
    if (typeof layout.id === "number") existingIdByLocal.set(layout.id, row.id);
  }

  const cloudSceneIds = new Map<number, string>();
  const sceneRows = snapshot.scenes.map((scene, position) => {
    const id = existingIdByLocal.get(scene.id) ?? crypto.randomUUID();
    cloudSceneIds.set(scene.id, id);
    return {
      id,
      owner_id: user.id,
      project_id: cloudProjectId,
      position,
      title: scene.title.slice(0, 200),
      script: scene.description ?? "",
      duration_ms: durationMs(scene),
      layout: withoutTemporaryUrls(scene)
    };
  });
  if (sceneRows.length) {
    const { error } = await client.from("scenes").upsert(sceneRows, { onConflict: "id" });
    if (error) throw error;
  }

  const currentSceneIds = new Set(sceneRows.map(row => row.id));
  const removedSceneIds = (previousScenes ?? []).map(row => row.id).filter(id => !currentSceneIds.has(id));
  if (removedSceneIds.length) {
    const { data: staleAssets, error: staleAssetsError } = await client.from("assets")
      .select("storage_path").eq("project_id", cloudProjectId).in("scene_id", removedSceneIds);
    if (staleAssetsError) throw staleAssetsError;
    const paths = (staleAssets ?? []).flatMap(row => row.storage_path ? [row.storage_path] : []);
    const { error: deleteError } = await client.from("scenes").delete().eq("project_id", cloudProjectId).in("id", removedSceneIds);
    if (deleteError) throw deleteError;
    if (paths.length) {
      const { error: storageError } = await client.storage.from(BUCKET).remove(paths);
      if (storageError) console.warn("Some removed scene media could not be deleted from private storage.", storageError);
    }
  }

  const { data: previousAssets, error: previousAssetsError } = await client.from("assets")
    .select("id,kind,name,storage_path,scene_id,metadata")
    .eq("project_id", cloudProjectId);
  if (previousAssetsError) throw previousAssetsError;
  const previousByKey = new Map<string, { id: string; storage_path: string | null }>();
  for (const asset of previousAssets ?? []) {
    const metadata = asset.metadata && typeof asset.metadata === "object" ? asset.metadata as Record<string, unknown> : {};
    if (typeof metadata.localMediaKey === "string") previousByKey.set(metadata.localMediaKey, { id: asset.id, storage_path: asset.storage_path });
  }

  const liveKeys = new Set(mediaItems.map(item => item.record.key));
  const obsolete = [...previousByKey.entries()].filter(([key]) => !liveKeys.has(key));
  if (obsolete.length) {
    const obsoleteIds = obsolete.map(([, value]) => value.id);
    const obsoletePaths = obsolete.flatMap(([, value]) => value.storage_path ? [value.storage_path] : []);
    const { error } = await client.from("assets").delete().eq("project_id", cloudProjectId).in("id", obsoleteIds);
    if (error) throw error;
    if (obsoletePaths.length) {
      const { error: storageError } = await client.storage.from(BUCKET).remove(obsoletePaths);
      if (storageError) console.warn("Some replaced media could not be removed from private storage.", storageError);
    }
  }

  for (const item of mediaItems) {
    const old = previousByKey.get(item.record.key);
    const assetId = old?.id ?? crypto.randomUUID();
    const path = `${user.id}/${cloudProjectId}/media/${crypto.randomUUID()}-${item.record.kind}`;
    const { error: uploadError } = await client.storage.from(BUCKET).upload(path, item.file, {
      contentType: item.file.type || "application/octet-stream",
      cacheControl: "3600",
      upsert: false
    });
    if (uploadError) throw uploadError;

    const sceneId = typeof item.record.sceneId === "number" ? cloudSceneIds.get(item.record.sceneId) ?? null : null;
    const scene = snapshot.scenes.find(value => value.id === item.record.sceneId);
    const mediaKind = item.record.kind === "music"
      ? "music"
      : item.record.kind === "scene-audio"
        ? "audio"
        : item.file.type.startsWith("video/") ? "video" : "image";
    const metadata = {
      localMediaKey: item.record.key,
      originalFileName: item.file.name,
      originalMimeType: item.file.type || null,
      assetAuthor: scene?.assetAuthor ?? null,
      assetAuthorUrl: scene?.assetAuthorUrl ?? null,
      assetProvider: scene?.assetProvider ?? null,
      assetSourceUrl: scene?.assetSourceUrl ?? null,
      assetLicense: scene?.assetLicense ?? null,
      assetLicenseUrl: scene?.assetLicenseUrl ?? null
    };
    const { error: assetError } = await client.from("assets").upsert({
      id: assetId,
      owner_id: user.id,
      project_id: cloudProjectId,
      scene_id: sceneId,
      kind: mediaKind,
      name: item.file.name.slice(0, 300),
      storage_path: path,
      metadata
    }, { onConflict: "id" });
    if (assetError) {
      await client.storage.from(BUCKET).remove([path]);
      throw assetError;
    }
    if (old?.storage_path && old.storage_path !== path) {
      const { error: cleanupError } = await client.storage.from(BUCKET).remove([old.storage_path]);
      if (cleanupError) console.warn("A replaced media object could not be removed.", cleanupError);
    }
  }

  return { cloudProjectId, savedAt: new Date().toISOString() };
}

export async function loadCloudProject(cloudProjectId: string): Promise<RestoredCloudProject> {
  const { client, user } = await requireUser();
  const { data: project, error: projectError } = await client.from("projects")
    .select("id,title,language,aspect_ratio,settings")
    .eq("id", cloudProjectId).eq("owner_id", user.id).single();
  if (projectError) throw projectError;

  const [sceneResult, assetResult, sourceResult] = await Promise.all([
    client.from("scenes").select("id,position,layout").eq("project_id", cloudProjectId).order("position"),
    client.from("assets").select("id,kind,name,storage_path,scene_id,metadata,created_at").eq("project_id", cloudProjectId).order("created_at"),
    client.from("source_files").select("id,file_name,mime_type,size_bytes,storage_path,extraction_status,extracted_text").eq("project_id", cloudProjectId).order("created_at", { ascending: false })
  ]);
  if (sceneResult.error) throw sceneResult.error;
  if (assetResult.error) throw assetResult.error;
  if (sourceResult.error) throw sourceResult.error;

  const signedAssets = await Promise.all((assetResult.data ?? []).map(async asset => {
    if (!asset.storage_path) return { ...asset, signedUrl: undefined as string | undefined };
    const { data, error } = await client.storage.from(BUCKET).createSignedUrl(asset.storage_path, 3600);
    if (error || !data?.signedUrl) throw new Error(`Could not restore "${asset.name}": ${error?.message ?? "No signed URL returned"}`);
    return { ...asset, signedUrl: data.signedUrl };
  }));

  const scenes: CloudScene[] = (sceneResult.data ?? []).map((row, index) => {
    const layout = row.layout && typeof row.layout === "object" && !Array.isArray(row.layout)
      ? { ...(row.layout as Record<string, unknown>) } : {};
    const attached = signedAssets.filter(asset => asset.scene_id === row.id);
    const latest = (kind: string) => attached.filter(asset => asset.kind === kind).at(-1);
    const image = latest("image") ?? latest("video");
    const audio = latest("audio");
    const imageMetadata = image?.metadata && typeof image.metadata === "object" ? image.metadata as Record<string, unknown> : {};
    return {
      ...layout,
      id: typeof layout.id === "number" ? layout.id : index + 1,
      title: typeof layout.title === "string" ? layout.title : "",
      duration: typeof layout.duration === "string" ? layout.duration : "00:15",
      kind: (typeof layout.kind === "string" ? layout.kind : "text") as CloudScene["kind"],
      description: typeof layout.description === "string" ? layout.description : "",
      visualText: typeof layout.visualText === "string" ? layout.visualText : "",
      background: typeof layout.background === "string" ? layout.background : "navy",
      transition: (typeof layout.transition === "string" ? layout.transition : "fade") as CloudScene["transition"],
      ...(image?.signedUrl ? { assetUrl: image.signedUrl, assetName: image.name } : {}),
      ...(audio?.signedUrl ? { ttsAudioUrl: audio.signedUrl } : {}),
      ...(typeof imageMetadata.assetAuthor === "string" ? { assetAuthor: imageMetadata.assetAuthor } : {}),
      ...(typeof imageMetadata.assetAuthorUrl === "string" ? { assetAuthorUrl: imageMetadata.assetAuthorUrl } : {}),
      ...(typeof imageMetadata.assetProvider === "string" ? { assetProvider: imageMetadata.assetProvider } : {}),
      ...(typeof imageMetadata.assetSourceUrl === "string" ? { assetSourceUrl: imageMetadata.assetSourceUrl } : {}),
      ...(typeof imageMetadata.assetLicense === "string" ? { assetLicense: imageMetadata.assetLicense } : {}),
      ...(typeof imageMetadata.assetLicenseUrl === "string" ? { assetLicenseUrl: imageMetadata.assetLicenseUrl } : {})
    } as CloudScene;
  });

  const settings = project.settings && typeof project.settings === "object" ? project.settings as Record<string, unknown> : {};
  const music = signedAssets.filter(asset => asset.kind === "music").at(-1);
  const sourceFiles = await Promise.all((sourceResult.data ?? []).map(async file => {
    const { data, error } = await client.storage.from(BUCKET).createSignedUrl(file.storage_path, 3600, { download: file.file_name });
    if (error || !data?.signedUrl) throw new Error(`Could not create a download link for "${file.file_name}".`);
    return {
      id: file.id,
      fileName: file.file_name,
      mimeType: file.mime_type,
      sizeBytes: file.size_bytes,
      extractionStatus: file.extraction_status,
      extractedText: file.extracted_text,
      downloadUrl: data.signedUrl
    };
  }));

  return {
    id: project.id,
    name: project.title,
    language: project.language === "ar" ? "ar" : "en",
    aspectRatio: project.aspect_ratio === "9:16" || project.aspect_ratio === "1:1" ? project.aspect_ratio : "16:9",
    showCaptions: settings.showCaptions !== false,
    musicVolume: typeof settings.musicVolume === "number" ? Math.max(0, Math.min(0.5, settings.musicVolume)) : 0.18,
    scenes,
    ...(music?.signedUrl ? { backgroundMusicUrl: music.signedUrl } : {}),
    sourceFiles
  };
}

export async function deleteCloudProject(cloudProjectId: string): Promise<void> {
  const { client, user } = await requireUser();
  const { data: assets, error: assetsError } = await client.from("assets")
    .select("storage_path").eq("project_id", cloudProjectId).eq("owner_id", user.id);
  if (assetsError) throw assetsError;
  const { data: sources, error: sourcesError } = await client.from("source_files")
    .select("storage_path").eq("project_id", cloudProjectId).eq("owner_id", user.id);
  if (sourcesError) throw sourcesError;
  const paths = [...(assets ?? []), ...(sources ?? [])].flatMap(item => item.storage_path ? [item.storage_path] : []);
  const { error } = await client.from("projects").delete().eq("id", cloudProjectId).eq("owner_id", user.id);
  if (error) throw error;
  if (paths.length) {
    const { error: storageError } = await client.storage.from(BUCKET).remove(paths);
    if (storageError) console.warn("The project rows were deleted, but some private files remain for cleanup.", storageError);
  }
}

export async function uploadCloudSourceFile(cloudProjectId: string, file: File) {
  const { client, user } = await requireUser();
  if (!file.size || file.size > MAX_FILE_SIZE) throw new Error("Source files must be between 1 byte and 50 MB.");
  const id = crypto.randomUUID();
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 180) || "source-file";
  const path = `${user.id}/${cloudProjectId}/sources/${id}-${safeName}`;
  const { error: uploadError } = await client.storage.from(BUCKET).upload(path, file, {
    contentType: file.type || "application/octet-stream", upsert: false
  });
  if (uploadError) throw uploadError;
  const { data, error } = await client.from("source_files").insert({
    id, owner_id: user.id, project_id: cloudProjectId, file_name: file.name.slice(0, 300),
    mime_type: file.type || null, size_bytes: file.size, storage_path: path,
    extraction_status: "pending"
  }).select("id,file_name,mime_type,size_bytes,extraction_status").single();
  if (error) {
    await client.storage.from(BUCKET).remove([path]);
    throw error;
  }
  return data;
}

export async function updateCloudSourceExtraction(fileId: string, extractedText: string, status: "done" | "failed" = "done") {
  const { client, user } = await requireUser();
  const { error } = await client.from("source_files").update({
    extracted_text: status === "done" ? extractedText : null,
    extraction_status: status
  }).eq("id", fileId).eq("owner_id", user.id);
  if (error) throw error;
}

export async function deleteCloudSourceFile(sourceFileId: string): Promise<void> {
  const { client, user } = await requireUser();
  const { data, error } = await client.from("source_files")
    .select("storage_path").eq("id", sourceFileId).eq("owner_id", user.id).single();
  if (error) throw error;
  const { error: deleteError } = await client.from("source_files")
    .delete().eq("id", sourceFileId).eq("owner_id", user.id);
  if (deleteError) throw deleteError;
  if (data.storage_path) {
    const { error: storageError } = await client.storage.from(BUCKET).remove([data.storage_path]);
    if (storageError) throw storageError;
  }
}

export type CloudSourceFileSummary = {
  id: string;
  file_name: string;
  mime_type: string | null;
  size_bytes: number | null;
  extraction_status: string;
  extracted_text: string | null;
  download_url: string;
};

export async function listCloudSourceFiles(projectId: string): Promise<CloudSourceFileSummary[]> {
  const { client, user } = await requireUser();
  const { data, error } = await client.from("source_files")
    .select("id,file_name,mime_type,size_bytes,storage_path,extraction_status,extracted_text")
    .eq("project_id", projectId).eq("owner_id", user.id)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return Promise.all((data ?? []).map(async row => {
    const { data: signed, error: signedError } = await client.storage.from(BUCKET)
      .createSignedUrl(row.storage_path, 3600, { download: row.file_name });
    if (signedError || !signed?.signedUrl) throw new Error(`Could not create a private download link for "${row.file_name}".`);
    return {
      id: row.id, file_name: row.file_name, mime_type: row.mime_type,
      size_bytes: row.size_bytes, extraction_status: row.extraction_status,
      extracted_text: row.extracted_text, download_url: signed.signedUrl
    };
  }));
}
