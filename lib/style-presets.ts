/**
 * JSON style presets (config/styles/*.json).
 *
 * Presets mirror the editor's whole-project visual styles using a simple,
 * portable JSON schema so both the studio API and the standalone CLI can
 * apply the exact same look from the same files.
 */

import modernTeal from "../config/styles/modern_teal.json";
import darkPro from "../config/styles/dark_pro.json";
import playfulEdu from "../config/styles/playful_edu.json";

export type StylePresetBackground =
  | "navy"
  | "blue"
  | "light"
  | "dark"
  | "paper"
  | "teal"
  | "purple"
  | "board";

export type StylePreset = {
  key: string;
  name: string;
  description: string;
  backgroundFor: Record<string, StylePresetBackground>;
  accentColor: string;
  transition: "fade" | "slide" | "zoom" | "wipe" | "flip" | "push" | "none";
  mediaMotion: "none" | "zoom-in" | "zoom-out" | "pan-left" | "pan-right" | "float";
  mediaFilter?: "none" | "vivid" | "cinematic" | "noir" | "warm" | "cool" | "mono";
  fontScale?: "sm" | "md" | "lg" | "xl";
  captionStyle?: "pill" | "big" | "tiktok";
  captionPosition?: "bottom" | "top";
  captionSize?: "sm" | "md" | "lg";
};

export const STYLE_PRESETS: StylePreset[] = [
  modernTeal as StylePreset,
  darkPro as StylePreset,
  playfulEdu as StylePreset
];

export function getStylePreset(key: unknown): StylePreset | null {
  if (typeof key !== "string") return null;
  const normalized = key.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return STYLE_PRESETS.find((preset) => preset.key === normalized) ?? null;
}

export function getStylePresetKeys(): string[] {
  return STYLE_PRESETS.map((preset) => preset.key);
}
