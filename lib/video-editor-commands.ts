import type { AspectRatio, VideoScene } from "../video-engine/remotion/types";
import { parseVideoEditorCommand, parseVideoEditorCommandBatch } from "./video-editor-command-schema.ts";

export type VideoProjectDocument = {
  id: string;
  title: string;
  aspectRatio: AspectRatio;
  scenes: VideoScene[];
  revision: number;
};

export type VideoEditorCommand =
  | { type: "project.rename"; title: string }
  | { type: "project.set-aspect-ratio"; aspectRatio: AspectRatio }
  | { type: "scene.add"; scene: VideoScene; at?: number }
  | { type: "scene.patch"; sceneId: string; patch: Partial<Omit<VideoScene, "id">> }
  | { type: "scene.delete"; sceneId: string }
  | { type: "scene.duplicate"; sceneId: string; newId: string }
  | { type: "scene.move"; sceneId: string; toIndex: number }
  | { type: "scene.merge-adjacent"; firstSceneId: string; secondSceneId: string }
  | { type: "scene.split"; sceneId: string; newSceneId: string; atCharacter: number };

export type VideoEditorHistory = {
  past: VideoProjectDocument[];
  present: VideoProjectDocument;
  future: VideoProjectDocument[];
  limit: number;
};

const MIN_FRAMES = 30;
const MAX_FRAMES = 30 * 60 * 30;

function sceneIndex(project: VideoProjectDocument, id: string): number {
  const index = project.scenes.findIndex((scene) => scene.id === id);
  if (index < 0) throw new Error(`Scene not found: ${id}`);
  return index;
}

function validateScene(scene: VideoScene): void {
  if (!scene.id.trim()) throw new Error("Scene ID cannot be empty.");
  if (!Number.isFinite(scene.durationInFrames) || scene.durationInFrames < MIN_FRAMES || scene.durationInFrames > MAX_FRAMES) {
    throw new Error("Scene duration must be between 1 second and 30 minutes.");
  }
  if (!scene.title.trim()) throw new Error("Scene title cannot be empty.");
}

function cloneScene(scene: VideoScene, id = scene.id): VideoScene {
  return {
    ...scene,
    id,
    bullets: [...scene.bullets],
    captions: scene.captions?.map((cue) => ({ ...cue })),
    diagram: scene.diagram ? { nodes: scene.diagram.nodes.map((node) => ({ ...node })), edges: scene.diagram.edges.map((edge) => ({ ...edge })) } : undefined,
    cues: scene.cues?.map((cue) => ({ ...cue })),
    grammarVisual: scene.grammarVisual ? { ...scene.grammarVisual, translations: [...scene.grammarVisual.translations], answer: scene.grammarVisual.answer ? { ...scene.grammarVisual.answer } : undefined } : undefined,
    layers: scene.layers?.map((layer) => ({ ...layer })),
  };
}

export function applyVideoEditorCommand(
  project: VideoProjectDocument,
  command: VideoEditorCommand,
): VideoProjectDocument {
  let next: VideoProjectDocument;
  switch (command.type) {
    case "project.rename": {
      const title = command.title.trim();
      if (!title) throw new Error("Project title cannot be empty.");
      if (title === project.title) return project;
      next = { ...project, title };
      break;
    }
    case "project.set-aspect-ratio":
      if (command.aspectRatio === project.aspectRatio) return project;
      next = { ...project, aspectRatio: command.aspectRatio };
      break;
    case "scene.add": {
      validateScene(command.scene);
      if (project.scenes.some((scene) => scene.id === command.scene.id)) throw new Error("Scene ID already exists.");
      const at = command.at ?? project.scenes.length;
      if (!Number.isInteger(at) || at < 0 || at > project.scenes.length) throw new Error("Scene insertion position is invalid.");
      const scenes = [...project.scenes];
      scenes.splice(at, 0, cloneScene(command.scene));
      next = { ...project, scenes };
      break;
    }
    case "scene.patch": {
      const index = sceneIndex(project, command.sceneId);
      const scenes = [...project.scenes];
      const current = scenes[index]!;
      const patchEntries = Object.entries(command.patch);
      if (patchEntries.every(([key, value]) => Object.is(current[key as keyof VideoScene], value))) return project;
      const updated: VideoScene = {
        ...current,
        ...command.patch,
        id: current.id,
        ...(command.patch.bullets ? { bullets: [...command.patch.bullets] } : {}),
        ...(command.patch.captions ? { captions: command.patch.captions.map((cue) => ({ ...cue })) } : {}),
        ...(command.patch.diagram ? { diagram: { nodes: command.patch.diagram.nodes.map((node) => ({ ...node })), edges: command.patch.diagram.edges.map((edge) => ({ ...edge })) } } : {}),
        ...(command.patch.cues ? { cues: command.patch.cues.map((cue) => ({ ...cue })) } : {}),
        ...(command.patch.grammarVisual ? { grammarVisual: { ...command.patch.grammarVisual, translations: [...command.patch.grammarVisual.translations], answer: command.patch.grammarVisual.answer ? { ...command.patch.grammarVisual.answer } : undefined } } : {}),
        ...(command.patch.layers ? { layers: command.patch.layers.map((layer) => ({ ...layer })) } : {}),
      };
      validateScene(updated);
      scenes[index] = updated;
      next = { ...project, scenes };
      break;
    }
    case "scene.delete": {
      sceneIndex(project, command.sceneId);
      if (project.scenes.length <= 1) throw new Error("A project must retain at least one scene.");
      next = { ...project, scenes: project.scenes.filter((scene) => scene.id !== command.sceneId) };
      break;
    }
    case "scene.duplicate": {
      const index = sceneIndex(project, command.sceneId);
      if (!command.newId.trim()) throw new Error("New scene ID cannot be empty.");
      if (project.scenes.some((scene) => scene.id === command.newId)) throw new Error("New scene ID already exists.");
      const scenes = [...project.scenes];
      scenes.splice(index + 1, 0, cloneScene(project.scenes[index]!, command.newId));
      next = { ...project, scenes };
      break;
    }
    case "scene.move": {
      const index = sceneIndex(project, command.sceneId);
      if (!Number.isInteger(command.toIndex) || command.toIndex < 0 || command.toIndex >= project.scenes.length) {
        throw new Error("Scene destination position is invalid.");
      }
      if (index === command.toIndex) return project;
      const scenes = [...project.scenes];
      const [item] = scenes.splice(index, 1);
      if (item) scenes.splice(command.toIndex, 0, item);
      next = { ...project, scenes };
      break;
    }
    case "scene.merge-adjacent": {
      const first = sceneIndex(project, command.firstSceneId);
      const second = sceneIndex(project, command.secondSceneId);
      if (second !== first + 1) throw new Error("Only adjacent scenes can be merged.");
      const left = project.scenes[first]!;
      const right = project.scenes[second]!;
      const leftLayers = left.layers ?? [];
      const usedLayerIds = new Set(leftLayers.map((layer) => layer.id));
      const rightLayers = (right.layers ?? []).map((layer, index) => {
        const baseId = `${right.id}-merged-${layer.id || index}`;
        let id = baseId;
        let suffix = 2;
        while (usedLayerIds.has(id)) id = `${baseId}-${suffix++}`;
        usedLayerIds.add(id);
        return { ...layer, id };
      });
      const merged: VideoScene = {
        ...left,
        title: left.title || right.title,
        subtitle: [left.subtitle, right.subtitle].filter(Boolean).join(" · ") || undefined,
        bullets: [...left.bullets, ...right.bullets].slice(0, 8),
        narration: [left.narration, right.narration].filter(Boolean).join("\n\n"),
        durationInFrames: left.durationInFrames + right.durationInFrames,
        ...(!left.mediaSrc && !left.diagram && (right.mediaSrc || right.diagram) ? {
          visualKind: right.visualKind,
          layout: right.layout,
          diagramType: right.diagramType,
          diagram: right.diagram,
          mediaSrc: right.mediaSrc,
          mediaType: right.mediaType,
          mediaFit: right.mediaFit,
          background: right.background,
          themeId: right.themeId,
          accent: right.accent,
          overlayOpacity: right.overlayOpacity,
          fontScale: right.fontScale,
          textAlign: right.textAlign,
        } : {}),
        layers: [...leftLayers.map((layer) => ({ ...layer })), ...rightLayers],
        captions: undefined,
        audioSrc: undefined,
      };
      validateScene(merged);
      const scenes = [...project.scenes];
      scenes.splice(first, 2, merged);
      next = { ...project, scenes };
      break;
    }
    case "scene.split": {
      const index = sceneIndex(project, command.sceneId);
      if (!command.newSceneId.trim()) throw new Error("New scene ID cannot be empty.");
      if (project.scenes.some((scene) => scene.id === command.newSceneId)) throw new Error("New scene ID already exists.");
      const source = project.scenes[index]!;
      const narration = source.narration ?? "";
      if (!Number.isInteger(command.atCharacter) || command.atCharacter <= 0 || command.atCharacter >= narration.length) {
        throw new Error("Split position must be inside the narration.");
      }
      const boundary = Math.max(narration.lastIndexOf(". ", command.atCharacter), narration.lastIndexOf("? ", command.atCharacter), narration.lastIndexOf("! ", command.atCharacter));
      const splitAt = boundary >= Math.floor(command.atCharacter * 0.65) ? boundary + 1 : command.atCharacter;
      const firstText = narration.slice(0, splitAt).trim();
      const secondText = narration.slice(splitAt).trim();
      if (!firstText || !secondText) throw new Error("The narration cannot be split into two non-empty parts.");
      const ratio = firstText.length / narration.length;
      if (source.durationInFrames < MIN_FRAMES * 2) {
        throw new Error("A split requires at least two seconds of scene duration.");
      }
      const firstFrames = Math.min(
        source.durationInFrames - MIN_FRAMES,
        Math.max(MIN_FRAMES, Math.round(source.durationInFrames * ratio)),
      );
      const secondFrames = source.durationInFrames - firstFrames;
      const bulletSplit = Math.ceil(source.bullets.length / 2);
      const firstScene: VideoScene = {
        ...source,
        narration: firstText,
        bullets: source.bullets.slice(0, bulletSplit),
        durationInFrames: firstFrames,
        audioSrc: undefined,
        captions: undefined,
      };
      const secondScene: VideoScene = {
        ...source,
        id: command.newSceneId,
        title: source.title + " (continued)",
        subtitle: undefined,
        narration: secondText,
        bullets: source.bullets.slice(bulletSplit),
        durationInFrames: secondFrames,
        audioSrc: undefined,
        captions: undefined,
        layers: source.layers?.map((layer) => ({ ...layer, id: command.newSceneId + "-" + layer.id })),
      };
      const scenes = [...project.scenes];
      scenes.splice(index, 1, firstScene, secondScene);
      next = { ...project, scenes };
      break;
    }
  }
  return { ...next, revision: project.revision + 1 };
}

export function applyVideoEditorBatch(
  project: VideoProjectDocument,
  commands: VideoEditorCommand[],
): VideoProjectDocument {
  if (!commands.length || commands.length > 100) throw new Error("A batch must contain between 1 and 100 commands.");
  // Each command normally advances the document revision. A batch is one
  // logical transaction, so keep intermediate revisions pinned to the input
  // snapshot and advance exactly once after every command succeeds.
  const result = commands.reduce((current, command) => {
    const next = applyVideoEditorCommand(current, command);
    return next === current ? current : { ...next, revision: project.revision };
  }, project);
  return result === project ? project : { ...result, revision: project.revision + 1 };
}

/** Validate unknown input before applying a single editor operation. */
export function applyUntrustedVideoEditorCommand(project: VideoProjectDocument, input: unknown): VideoProjectDocument {
  return applyVideoEditorCommand(project, parseVideoEditorCommand(input));
}

/** Validate the complete transaction before any command is applied. */
export function applyUntrustedVideoEditorBatch(project: VideoProjectDocument, input: unknown): VideoProjectDocument {
  return applyVideoEditorBatch(project, parseVideoEditorCommandBatch(input));
}

export function createVideoEditorHistory(project: VideoProjectDocument, limit = 50): VideoEditorHistory {
  return { past: [], present: project, future: [], limit: Math.max(1, Math.min(100, limit)) };
}

export function commitVideoEditorCommand(history: VideoEditorHistory, command: VideoEditorCommand): VideoEditorHistory {
  const next = applyVideoEditorCommand(history.present, command);
  if (next === history.present) return history;
  return {
    past: [...history.past, history.present].slice(-history.limit),
    present: next,
    future: [],
    limit: history.limit,
  };
}

/** Apply a validated multi-command edit as one undoable history entry. */
export function commitVideoEditorBatch(
  history: VideoEditorHistory,
  commands: VideoEditorCommand[],
): VideoEditorHistory {
  const next = applyVideoEditorBatch(history.present, commands);
  if (next === history.present) return history;
  return {
    past: [...history.past, history.present].slice(-history.limit),
    present: next,
    future: [],
    limit: history.limit,
  };
}

export function undoVideoEditor(history: VideoEditorHistory): VideoEditorHistory {
  if (!history.past.length) return history;
  const previous = history.past[history.past.length - 1]!;
  return { ...history, past: history.past.slice(0, -1), present: previous, future: [history.present, ...history.future].slice(0, history.limit) };
}

export function redoVideoEditor(history: VideoEditorHistory): VideoEditorHistory {
  if (!history.future.length) return history;
  const next = history.future[0]!;
  return { ...history, past: [...history.past, history.present].slice(-history.limit), present: next, future: history.future.slice(1) };
}
