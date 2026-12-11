import type { VideoScene as RemotionScene } from "../video-engine/remotion/types";
import { applyVideoEditorBatch, type VideoEditorCommand, type VideoProjectDocument } from "./video-editor-commands.ts";
import { isValidVideoScene } from "./video-editor-command-schema.ts";

type EditorScene = {
  id: number; title: string; duration: string; kind: "title" | "text" | "diagram" | "image" | "video" | "audio" | "caption";
  layout?: RemotionScene["layout"]; diagramType?: RemotionScene["diagramType"]; diagram?: RemotionScene["diagram"];
  cues?: RemotionScene["cues"]; grammarVisual?: RemotionScene["grammarVisual"]; description: string; visualText: string;
  bullets?: string[]; accentColor?: string; overlayOpacity?: number; fontScale?: RemotionScene["fontScale"];
  textAlign?: RemotionScene["textAlign"]; mediaFit?: RemotionScene["mediaFit"]; assetUrl?: string;
  captions?: RemotionScene["captions"]; layers?: RemotionScene["layers"]; ttsAudioUrl?: string; ttsAudioId?: string; ttsVoice?: string; audioDurationSec?: number; background: string;
  themeId?: RemotionScene["themeId"]; transition: RemotionScene["transition"];
};

const seconds = (value: string) => {
  const [minutes, secs] = value.split(":").map(Number);
  return Math.max(1, (minutes || 0) * 60 + (secs || 0));
};
const duration = (frames: number) => {
  const total = Math.max(1, Math.round(frames / 30));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};
const visualKind = (kind: EditorScene["kind"]): RemotionScene["visualKind"] => ({
  title: "title", text: "concept", diagram: "process", image: "data", video: "data", audio: "concept", caption: "quote",
} as const)[kind];

function toEngineScene(scene: EditorScene): RemotionScene {
  return {
    id: String(scene.id), title: scene.title, subtitle: scene.visualText, bullets: [...(scene.bullets ?? [])],
    narration: scene.description, durationInFrames: seconds(scene.duration) * 30, visualKind: visualKind(scene.kind),
    layout: scene.layout, diagramType: scene.diagramType, diagram: scene.diagram, cues: scene.cues,
    grammarVisual: scene.grammarVisual, background: ["navy", "blue", "light", "dark"].includes(scene.background) ? scene.background as RemotionScene["background"] : "navy",
    themeId: scene.themeId, accent: scene.accentColor, overlayOpacity: scene.overlayOpacity, fontScale: scene.fontScale,
    textAlign: scene.textAlign, mediaFit: scene.mediaFit, mediaSrc: scene.assetUrl,
    mediaType: scene.kind === "video" ? "video" : scene.assetUrl ? "image" : undefined,
    audioSrc: scene.ttsAudioUrl,
    captions: scene.captions, layers: scene.layers, transition: scene.transition,
  };
}

function fromEngineScene(engine: RemotionScene, original?: EditorScene): EditorScene {
  const kindByVisual: Record<RemotionScene["visualKind"], EditorScene["kind"]> = {
    title: "title", concept: "text", process: "diagram", quote: "caption", data: engine.mediaType === "video" ? "video" : "image",
  };
  return {
    ...(original ?? { id: Number(engine.id), duration: "00:15", kind: "text", description: "", visualText: "", background: "navy", transition: "fade" }),
    id: Number(engine.id), title: engine.title, visualText: engine.subtitle ?? original?.visualText ?? "",
    bullets: [...engine.bullets], description: engine.narration ?? original?.description ?? "",
    duration: duration(engine.durationInFrames), kind: original?.kind === "audio" ? "audio" : kindByVisual[engine.visualKind],
    layout: engine.layout, diagramType: engine.diagramType, diagram: engine.diagram, cues: engine.cues,
    grammarVisual: engine.grammarVisual, background: engine.background ?? original?.background ?? "navy",
    themeId: engine.themeId, accentColor: engine.accent, overlayOpacity: engine.overlayOpacity,
    fontScale: engine.fontScale, textAlign: engine.textAlign, mediaFit: engine.mediaFit,
    ...(engine.mediaSrc !== undefined ? { assetUrl: engine.mediaSrc } : {}),
    ttsAudioUrl: engine.audioSrc,
    ...(original && engine.narration !== original.description ? { ttsAudioId: undefined, ttsVoice: undefined, audioDurationSec: undefined } : {}),
    captions: engine.captions, layers: engine.layers, transition: engine.transition ?? "fade",
  };
}

/** Strictly validates untrusted project-backup scenes before they replace an editor project. */
export function validateImportedEditorScenes<T extends EditorScene>(scenes: T[]): void {
  if (!Array.isArray(scenes) || scenes.length < 1 || scenes.length > 120) {
    throw new Error("An imported project must contain between 1 and 120 scenes.");
  }
  const ids = new Set<string>();
  for (const scene of scenes) {
    const mapped = toEngineScene(scene);
    if (ids.has(mapped.id) || !isValidVideoScene(mapped)) {
      throw new Error(`Scene ${mapped.id} contains invalid or unsupported editor data.`);
    }
    ids.add(mapped.id);
  }
}

/** Apply an editor snapshot through the validated, atomic command engine while preserving target-only scene metadata. */
export function applyEditorSceneTransaction<T extends EditorScene>(
  current: T[],
  desired: T[],
  options: { preserveAudioOnNarrationChange?: boolean } = {},
): T[] {
  if (!desired.length) throw new Error("A project must retain at least one scene.");
  const project: VideoProjectDocument = {
    id: "editor", title: "Editor transaction", aspectRatio: "16:9",
    scenes: current.map(toEngineScene), revision: 0,
  };
  const commands: VideoEditorCommand[] = [];
  const desiredIds = new Set(desired.map((scene) => String(scene.id)));
  const currentIds = new Set(current.map((scene) => String(scene.id)));

  const metadataScenes = desired.map((scene) => {
    const previous = current.find((item) => item.id === scene.id);
    return previous && previous.description !== scene.description && !options.preserveAudioOnNarrationChange
      ? { ...scene, ttsAudioId: undefined, ttsAudioUrl: undefined, ttsVoice: undefined, audioDurationSec: undefined, captions: undefined }
      : scene;
  });
  const desiredEngineScenes = metadataScenes.map(toEngineScene);
  for (let index = 0; index < metadataScenes.length; index += 1) {
    const scene = metadataScenes[index]!;
    const id = String(scene.id);
    const previous = current.find((item) => String(item.id) === id);
    const mapped = desiredEngineScenes[index]!;
    if (!previous) {
      commands.push({ type: "scene.add", scene: mapped });
    } else {
      const oldMapped = toEngineScene(previous);
      const patch: Partial<Omit<RemotionScene, "id">> = {};
      for (const key of Object.keys(mapped) as Array<keyof RemotionScene>) {
        if (key === "id") continue;
        const before = oldMapped[key];
        const after = mapped[key];
        if (JSON.stringify(before) !== JSON.stringify(after)) Object.assign(patch, { [key]: after });
      }
      if (Object.keys(patch).length) commands.push({ type: "scene.patch", sceneId: id, patch: patch as Partial<Omit<RemotionScene, "id">> });
    }
  }

  // Add first so a replacement transaction never attempts to delete the final scene.
  const workingIds = [...current.map((scene) => String(scene.id)), ...desired.filter((scene) => !currentIds.has(String(scene.id))).map((scene) => String(scene.id))];
  for (const scene of current) {
    if (!desiredIds.has(String(scene.id))) {
      commands.push({ type: "scene.delete", sceneId: String(scene.id) });
      workingIds.splice(workingIds.indexOf(String(scene.id)), 1);
    }
  }
  for (let index = 0; index < desired.length; index += 1) {
    const id = String(desired[index]!.id);
    const from = workingIds.indexOf(id);
    if (from !== index) {
      commands.push({ type: "scene.move", sceneId: id, toIndex: index });
      workingIds.splice(from, 1);
      workingIds.splice(index, 0, id);
    }
  }

  if (!commands.length) return current;
  const result = applyVideoEditorBatch(project, commands);
  const originals = new Map(metadataScenes.map((scene) => [String(scene.id), scene]));
  return result.scenes.map((scene) => fromEngineScene(scene, originals.get(scene.id)) as T);
}
