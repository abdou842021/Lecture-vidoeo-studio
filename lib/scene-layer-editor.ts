import type { SceneVisualLayer, VideoScene } from "@/video-engine/remotion/types";

export type SceneLayerPatch = Partial<Omit<SceneVisualLayer, "id">>;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));

export function createSceneVisualLayer(kind: SceneVisualLayer["kind"], id: string, zIndex = 0): SceneVisualLayer {
  if (!id.trim()) throw new Error("A layer needs a stable ID.");
  return {
    id, kind, text: kind === "callout" ? "Key idea" : "New text",
    x: 50, y: kind === "callout" ? 78 : 18, width: kind === "callout" ? 42 : 70,
    height: 14, fontSize: 28, color: "#ffffff",
    backgroundColor: kind === "callout" ? "#2457a6" : "transparent",
    opacity: 1, rotation: 0, zIndex: Math.round(clamp(zIndex, 0, 40)), align: "center"
  };
}

export function normalizeSceneLayers(input: unknown): SceneVisualLayer[] {
  if (!Array.isArray(input)) return [];
  const ids = new Set<string>();
  return input.slice(0, 20).flatMap((value): SceneVisualLayer[] => {
    if (!value || typeof value !== "object") return [];
    const layer = value as Partial<SceneVisualLayer>;
    if (typeof layer.id !== "string" || !layer.id.trim() || ids.has(layer.id) || typeof layer.text !== "string") return [];
    ids.add(layer.id);
    const color = (v: unknown, fallback: string) => typeof v === "string" && (/^#[0-9a-f]{6}$/i.test(v) || v === "transparent") ? v : fallback;
    return [{
      id: layer.id.slice(0, 100), kind: layer.kind === "callout" ? "callout" : "text",
      text: layer.text.slice(0, 500), x: clamp(Number(layer.x), 0, 100 - clamp(Number(layer.width), 5, 100)), y: clamp(Number(layer.y), 0, 100 - clamp(Number(layer.height), 3, 100)),
      width: clamp(Number(layer.width), 5, 100), height: clamp(Number(layer.height), 3, 100),
      fontSize: clamp(Number(layer.fontSize), 10, 100), color: color(layer.color, "#ffffff"),
      backgroundColor: color(layer.backgroundColor, "transparent"), opacity: clamp(Number(layer.opacity), 0, 1),
      rotation: clamp(Number(layer.rotation), -180, 180), zIndex: Math.round(clamp(Number(layer.zIndex), 0, 40)),
      align: layer.align === "left" || layer.align === "right" ? layer.align : "center"
    }];
  });
}

export function addSceneLayer(scene: VideoScene, layer: SceneVisualLayer): VideoScene {
  const layers = normalizeSceneLayers(scene.layers);
  if (layers.length >= 20) throw new Error("A scene can contain at most 20 visual layers.");
  if (layers.some(item => item.id === layer.id)) throw new Error("Layer ID already exists.");
  return { ...scene, layers: [...layers, ...normalizeSceneLayers([layer])] };
}

export function updateSceneLayer(scene: VideoScene, id: string, patch: SceneLayerPatch): VideoScene {
  const layers = normalizeSceneLayers(scene.layers);
  if (!layers.some(layer => layer.id === id)) throw new Error("Layer not found.");
  const next = layers.map(layer => layer.id === id ? { ...layer, ...patch, id } : layer);
  return { ...scene, layers: normalizeSceneLayers(next) };
}

export function removeSceneLayer(scene: VideoScene, id: string): VideoScene {
  return { ...scene, layers: normalizeSceneLayers(scene.layers).filter(layer => layer.id !== id) };
}

export function moveSceneLayer(scene: VideoScene, id: string, direction: -1 | 1): VideoScene {
  const layers = normalizeSceneLayers(scene.layers).sort((a, b) => a.zIndex - b.zIndex);
  const index = layers.findIndex(layer => layer.id === id), target = index + direction;
  if (index < 0) throw new Error("Layer not found.");
  if (target < 0 || target >= layers.length) return { ...scene, layers };
  [layers[index], layers[target]] = [layers[target]!, layers[index]!];
  return { ...scene, layers: layers.map((layer, zIndex) => ({ ...layer, zIndex })) };
}

export function moveSceneLayerToPointer(layer: SceneVisualLayer, clientX: number, clientY: number, rect: { left: number; top: number; width: number; height: number }): SceneVisualLayer {
  if (rect.width <= 0 || rect.height <= 0) return layer;
  return { ...layer, x: Math.round(clamp((clientX - rect.left) / rect.width * 100, 0, 100 - layer.width)), y: Math.round(clamp((clientY - rect.top) / rect.height * 100, 0, 100 - layer.height)) };
}

export function nudgeSceneLayer(layer: SceneVisualLayer, key: "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown", step = 1): SceneVisualLayer {
  const delta = clamp(step, 1, 10);
  return {
    ...layer,
    x: clamp(layer.x + (key === "ArrowLeft" ? -delta : key === "ArrowRight" ? delta : 0), 0, 100 - layer.width),
    y: clamp(layer.y + (key === "ArrowUp" ? -delta : key === "ArrowDown" ? delta : 0), 0, 100 - layer.height)
  };
}
