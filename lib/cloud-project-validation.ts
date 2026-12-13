export type CloudSaveMedia = {
  record: {
    key: string;
    projectId: string;
    kind: "music" | "scene-media" | "scene-audio";
    sceneId?: number;
  };
  file: { name: string; size: number; type: string };
};

export type CloudSaveScene = {
  id: number;
  title: string;
  duration: string;
  kind: "title" | "text" | "diagram" | "image" | "video" | "audio" | "caption";
  description: string;
  visualText: string;
  background: string;
  transition: "fade" | "slide" | "zoom" | "wipe" | "none";
};

export type CloudSaveSnapshot = {
  name: string;
  language: "ar" | "en";
  aspectRatio: "16:9" | "9:16" | "1:1";
  showCaptions: boolean;
  musicVolume: number;
  scenes: CloudSaveScene[];
};

const MAX_MEDIA_BYTES = 50 * 1024 * 1024;
const MAX_SCENES = 300;
const sceneKinds = new Set(["title", "text", "diagram", "image", "video", "audio", "caption"]);
const transitions = new Set(["fade", "slide", "zoom", "wipe", "none"]);

export function validateCloudProjectSave(
  snapshot: CloudSaveSnapshot,
  localProjectId: string,
  mediaItems: CloudSaveMedia[],
): void {
  if (!localProjectId.trim()) throw new Error("Choose a local project before saving to cloud.");
  if (!snapshot || typeof snapshot !== "object") throw new Error("The cloud project snapshot is invalid.");
  if (typeof snapshot.name !== "string" || snapshot.name.trim().length > 200) {
    throw new Error("The project name must contain no more than 200 characters.");
  }
  if (snapshot.language !== "ar" && snapshot.language !== "en") throw new Error("The project language is invalid.");
  if (!["16:9", "9:16", "1:1"].includes(snapshot.aspectRatio)) throw new Error("The project aspect ratio is invalid.");
  if (typeof snapshot.showCaptions !== "boolean") throw new Error("The caption setting is invalid.");
  if (!Number.isFinite(snapshot.musicVolume) || snapshot.musicVolume < 0 || snapshot.musicVolume > 0.5) {
    throw new Error("Background music volume must be between 0 and 0.5.");
  }
  if (!Array.isArray(snapshot.scenes) || snapshot.scenes.length === 0 || snapshot.scenes.length > MAX_SCENES) {
    throw new Error(`A cloud project must contain between 1 and ${MAX_SCENES} scenes.`);
  }

  const sceneIds = new Set<number>();
  for (const [index, scene] of snapshot.scenes.entries()) {
    if (!scene || !Number.isSafeInteger(scene.id) || scene.id < 0 || sceneIds.has(scene.id)) {
      throw new Error(`Scene ${index + 1} has a missing, invalid, or duplicate ID.`);
    }
    sceneIds.add(scene.id);
    if (typeof scene.title !== "string" || !scene.title.trim() || scene.title.length > 200) {
      throw new Error(`Scene ${index + 1} needs a title of 1–200 characters.`);
    }
    if (typeof scene.description !== "string" || typeof scene.visualText !== "string" || typeof scene.background !== "string") {
      throw new Error(`Scene ${index + 1} contains invalid text or visual settings.`);
    }
    if (!sceneKinds.has(scene.kind) || !transitions.has(scene.transition)) {
      throw new Error(`Scene ${index + 1} uses an unsupported scene type or transition.`);
    }
    const duration = /^(\\d{1,4}):([0-5]\\d)$/.exec(scene.duration);
    if (!duration || Number(duration[1]) * 60 + Number(duration[2]) < 1) {
      throw new Error(`Scene ${index + 1} has an invalid duration.`);
    }
  }

  const mediaKeys = new Set<string>();
  for (const item of mediaItems) {
    if (!item || !item.record || !item.file || item.record.projectId !== localProjectId) {
      throw new Error("The local media library contains an invalid project reference.");
    }
    if (!item.record.key.trim() || mediaKeys.has(item.record.key)) {
      throw new Error("The local media library contains a missing or duplicate media key.");
    }
    mediaKeys.add(item.record.key);
    if (!["music", "scene-media", "scene-audio"].includes(item.record.kind)) {
      throw new Error(`Media "${item.file.name}" has an unsupported media type.`);
    }
    if (item.record.kind !== "music" && (!Number.isSafeInteger(item.record.sceneId) || !sceneIds.has(item.record.sceneId!))) {
      throw new Error(`Media "${item.file.name}" is linked to a scene that no longer exists.`);
    }
    if (!Number.isFinite(item.file.size) || item.file.size <= 0 || item.file.size > MAX_MEDIA_BYTES) {
      throw new Error(`The file "${item.file.name}" is empty or exceeds the 50 MB cloud limit.`);
    }
  }
}
