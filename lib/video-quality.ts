import type { VideoScene } from "@/video-engine/remotion/types";
import { contrastRatio, getLessonTheme } from "@/lib/lesson-themes";

export type VideoQualitySeverity = "error" | "warning" | "info";
export type VideoQualityIssue = {
  code: string;
  severity: VideoQualitySeverity;
  sceneId?: string;
  message: string;
  suggestion: string;
};

export type VideoQualityReport = {
  issues: VideoQualityIssue[];
  sceneCount: number;
  totalDurationSeconds: number;
  errorCount: number;
  warningCount: number;
  score: number;
};

const WORDS_PER_MINUTE = 145;

function words(value: string): number {
  return value.trim().split(/\s+/).filter(Boolean).length;
}

export function inspectEducationalVideo(scenes: VideoScene[]): VideoQualityReport {
  const issues: VideoQualityIssue[] = [];
  let totalFrames = 0;
  const ids = new Set<string>();
  const previousMedia = new Set<string>();
  let previousVisualKind: string | undefined;
  let consecutiveVisualKinds = 0;

  if (!scenes.length) {
    issues.push({ code: "project.empty", severity: "error", message: "The video has no scenes.", suggestion: "Create at least one scene before preview or export." });
  }

  for (const scene of scenes) {
    const sceneId = scene.id;
    if (!sceneId || ids.has(sceneId)) {
      issues.push({ code: "scene.identity", severity: "error", sceneId, message: "A scene has a missing or duplicated identifier.", suggestion: "Assign a unique stable ID to every scene." });
    }
    ids.add(sceneId);
    const duration = Number.isFinite(scene.durationInFrames) ? Math.max(0, scene.durationInFrames) : 0;
    totalFrames += duration;
    if (duration < 30) {
      issues.push({ code: "scene.duration.short", severity: "warning", sceneId, message: "This scene is shorter than one second.", suggestion: "Give the learner enough time to read and understand the visual." });
    }
    if (!scene.title.trim()) {
      issues.push({ code: "scene.title.empty", severity: "warning", sceneId, message: "The scene has no title.", suggestion: "Add a concise title or remove the empty heading area." });
    }
    const inferredThemeId = scene.background === "light" ? "clear-light" : scene.background === "blue" ? "calm-blue" : scene.background === "dark" || scene.background === "navy" ? "dark-lecture" : undefined;
    const theme = getLessonTheme(scene.themeId ?? inferredThemeId);
    if (contrastRatio(theme.foreground, theme.background) < 4.5) issues.push({ code: "scene.contrast.low", severity: "warning", sceneId, message: "Text contrast may be insufficient for comfortable reading.", suggestion: "Use a high-contrast theme or adjust foreground/background colors." });
    if (scene.accent && /^#[0-9a-f]{6}$/i.test(scene.accent) && contrastRatio(scene.accent, theme.background) < 3) {
      issues.push({ code: "scene.accent.contrast", severity: "warning", sceneId, message: "The scene accent may be difficult to distinguish from its background.", suggestion: "Choose a stronger accent color or a theme with clearer separation." });
    }
    if ((scene.layers?.length ?? 0) > 4) {
      issues.push({ code: "scene.layers.dense", severity: "warning", sceneId, message: "This scene contains many overlay layers.", suggestion: "Keep only the overlays that directly support the lesson." });
    }
    if (scene.layout === "diagram-visual" && scene.bullets.length < 2) {
      issues.push({ code: "scene.diagram.sparse", severity: "warning", sceneId, message: "A diagram layout has too little structured content.", suggestion: "Add at least two related points or choose a simpler visual layout." });
    }
    if (scene.diagram) {
      const nodes = scene.diagram.nodes ?? [];
      const nodeIds = new Set(nodes.map((node) => node.id));
      if (nodes.length < 2) issues.push({ code: "scene.diagram.nodes.few", severity: "warning", sceneId, message: "A semantic diagram needs at least two nodes.", suggestion: "Add related nodes or use a simpler visual layout." });
      if (nodeIds.size !== nodes.length || nodes.some((node) => !node.id.trim() || !node.label.trim())) {
        issues.push({ code: "scene.diagram.nodes.invalid", severity: "warning", sceneId, message: "Diagram nodes contain empty or duplicate identifiers or labels.", suggestion: "Give every node a unique ID and a readable label." });
      }
      if ((scene.diagram.edges ?? []).some((edge) => !nodeIds.has(edge.from) || !nodeIds.has(edge.to))) {
        issues.push({ code: "scene.diagram.edges.invalid", severity: "warning", sceneId, message: "One or more diagram connections point to a missing node.", suggestion: "Connect each edge only to nodes present in this diagram." });
      }
    }
    if (scene.cues?.some((cue) => !Number.isFinite(cue.atMs) || cue.atMs < 0 || cue.atMs >= duration / 30 * 1000)) {
      issues.push({ code: "scene.cue.timing", severity: "warning", sceneId, message: "A visual cue falls outside the scene duration.", suggestion: "Move each cue into the scene's actual timeline range." });
    }
    if (scene.grammarVisual?.stage === "practice" && scene.grammarVisual.answer && scene.grammarVisual.answer.revealAtMs >= duration / 30 * 1000) {
      issues.push({ code: "scene.grammar.answer.timing", severity: "warning", sceneId, message: "The practice answer is scheduled after the scene ends.", suggestion: "Reveal the answer before the end of the scene." });
    }
    if (scene.subtitle && scene.subtitle.trim().length > 120) {
      issues.push({ code: "scene.subtitle.long", severity: "warning", sceneId, message: "The scene subtitle may be too long for comfortable viewing.", suggestion: "Shorten it and move the explanation into narration." });
    }
    if (scene.mediaSrc && previousMedia.has(scene.mediaSrc)) issues.push({ code: "scene.media.repeated", severity: "info", sceneId, message: "This scene reuses a visual asset already used earlier.", suggestion: "Consider a different visual where it improves understanding." });
    if (scene.mediaSrc) previousMedia.add(scene.mediaSrc);
    consecutiveVisualKinds = previousVisualKind === scene.visualKind ? consecutiveVisualKinds + 1 : 1;
    if (consecutiveVisualKinds >= 3) issues.push({ code: "scene.visual.repetitive", severity: "info", sceneId, message: "Three or more consecutive scenes use the same visual mode.", suggestion: "Vary the visual explanation when it helps clarify the lesson." });
    previousVisualKind = scene.visualKind;
    if (scene.captions?.some(cue => !Number.isFinite(cue.startMs) || !Number.isFinite(cue.endMs) || cue.startMs < 0 || cue.endMs <= cue.startMs || cue.endMs > duration / 30 * 1000)) issues.push({ code: "scene.caption.timing", severity: "warning", sceneId, message: "One or more caption cues have invalid timing or exceed the scene duration.", suggestion: "Keep each caption cue within the scene and ensure its end follows its start." });
    const narrationWords = words(scene.narration ?? "");
    const estimatedSeconds = narrationWords / WORDS_PER_MINUTE * 60;
    const durationSeconds = duration / 30;
    if (narrationWords > 0 && estimatedSeconds > durationSeconds * 1.18) {
      issues.push({ code: "scene.narration.overflow", severity: "warning", sceneId, message: "The narration may be cut off or feel rushed.", suggestion: "Increase scene duration or shorten the spoken script." });
    }
    if (narrationWords > 0 && narrationWords < 5 && durationSeconds > 20) {
      issues.push({ code: "scene.narration.sparse", severity: "info", sceneId, message: "A long scene contains very little narration.", suggestion: "Add explanation, a useful pause, or shorten the scene." });
    }
    if (scene.bullets.length > 5) {
      issues.push({ code: "scene.text.dense", severity: "warning", sceneId, message: "The scene contains too many on-screen points.", suggestion: "Split the content into multiple scenes or keep only the essential points." });
    }
    if (scene.bullets.some((item) => words(item) > 18)) {
      issues.push({ code: "scene.bullet.long", severity: "warning", sceneId, message: "At least one bullet is too long for quick reading.", suggestion: "Rewrite long bullets as short phrases and explain the detail in narration." });
    }
    if (!scene.mediaSrc && scene.visualKind !== "title" && scene.visualKind !== "quote" && scene.bullets.length === 0) {
      issues.push({ code: "scene.visual.empty", severity: "warning", sceneId, message: "This scene may render as a mostly empty visual.", suggestion: "Add a diagram, visual asset, or concise supporting points." });
    }
    for (const layer of scene.layers ?? []) {
      if (!layer.id || !layer.text.trim()) {
        issues.push({ code: "layer.content.empty", severity: "warning", sceneId, message: "A visual layer is missing an ID or visible text.", suggestion: "Remove the empty layer or give it valid content." });
      }
      if ([layer.x, layer.y, layer.width, layer.height, layer.opacity, layer.rotation].some((value) => !Number.isFinite(value))) {
        issues.push({ code: "layer.geometry.invalid", severity: "error", sceneId, message: "A visual layer has invalid geometry or opacity.", suggestion: "Use finite numeric values and keep positions within the canvas." });
      }
      else if (layer.x < 0 || layer.y < 0 || layer.width < 5 || layer.height < 3 || layer.x + layer.width > 100 || layer.y + layer.height > 100) {
        issues.push({ code: "layer.geometry.outside", severity: "warning", sceneId, message: "A visual layer extends beyond the scene canvas.", suggestion: "Move or resize the layer so its full bounds remain visible." });
      }
    }
  }

  const errorCount = issues.filter((item) => item.severity === "error").length;
  const warningCount = issues.filter((item) => item.severity === "warning").length;
  const score = Math.max(0, Math.round(100 - errorCount * 25 - warningCount * 7 - issues.filter((item) => item.severity === "info").length * 2));
  return { issues, sceneCount: scenes.length, totalDurationSeconds: Math.round(totalFrames / 30), errorCount, warningCount, score };
}
