import type { CSSProperties } from "react";

export type StudioVisualLayer = {
  id: string;
  kind: "text" | "callout";
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  color: string;
  backgroundColor: string;
  opacity: number;
  rotation: number;
  zIndex: number;
  align: "left" | "center" | "right";
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));

export function createVisualLayer(kind: StudioVisualLayer["kind"], id: string): StudioVisualLayer {
  return { id, kind, text: kind === "callout" ? "Key idea" : "New text layer", x: 10, y: kind === "callout" ? 72 : 12, width: kind === "callout" ? 42 : 80, height: 14, fontSize: kind === "callout" ? 22 : 30, color: "#ffffff", backgroundColor: "#2457a6", opacity: 1, rotation: 0, zIndex: 1, align: "center" };
}

export function normalizeVisualLayers(input: unknown): StudioVisualLayer[] {
  if (!Array.isArray(input)) return [];
  return input.slice(0, 40).flatMap((item): StudioVisualLayer[] => {
    if (!item || typeof item !== "object") return [];
    const layer = item as Partial<StudioVisualLayer>;
    if (typeof layer.id !== "string" || typeof layer.text !== "string") return [];
    return [{ id: layer.id.slice(0, 100), kind: layer.kind === "callout" ? "callout" : "text", text: layer.text.slice(0, 1200), x: clamp(Number(layer.x), 0, 100), y: clamp(Number(layer.y), 0, 100), width: clamp(Number(layer.width), 5, 100), height: clamp(Number(layer.height), 3, 100), fontSize: clamp(Number(layer.fontSize), 10, 100), color: typeof layer.color === "string" && /^#[0-9a-f]{6}$/i.test(layer.color) ? layer.color : "#ffffff", backgroundColor: typeof layer.backgroundColor === "string" && /^#[0-9a-f]{6}$/i.test(layer.backgroundColor) ? layer.backgroundColor : "#2457a6", opacity: clamp(Number(layer.opacity), 0, 1), rotation: clamp(Number(layer.rotation), -180, 180), zIndex: Math.round(clamp(Number(layer.zIndex), -100, 100)), align: layer.align === "left" || layer.align === "right" ? layer.align : "center" }];
  });
}

export function visualLayerStyle(layer: StudioVisualLayer): CSSProperties {
  return { position: "absolute", left: `${layer.x}%`, top: `${layer.y}%`, width: `${layer.width}%`, minHeight: `${layer.height}%`, zIndex: layer.zIndex, transform: `rotate(${layer.rotation}deg)`, opacity: layer.opacity, color: layer.color, background: layer.kind === "callout" ? layer.backgroundColor : "transparent", fontSize: layer.fontSize, fontWeight: 700, textAlign: layer.align, padding: layer.kind === "callout" ? 10 : 2, borderRadius: 10, overflowWrap: "anywhere", whiteSpace: "pre-wrap" };
}

export function reorderVisualLayer(layers: StudioVisualLayer[], id: string, direction: -1 | 1): StudioVisualLayer[] {
  const sorted = normalizeVisualLayers(layers).sort((a, b) => a.zIndex - b.zIndex);
  const index = sorted.findIndex((layer) => layer.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= sorted.length) return sorted;
  [sorted[index], sorted[target]] = [sorted[target], sorted[index]];
  return sorted.map((layer, zIndex) => ({ ...layer, zIndex }));
}
