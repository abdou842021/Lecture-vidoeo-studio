import type { VideoScene } from "@/video-engine/remotion/types";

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
    }
  }

  const errorCount = issues.filter((item) => item.severity === "error").length;
  const warningCount = issues.filter((item) => item.severity === "warning").length;
  const score = Math.max(0, Math.round(100 - errorCount * 25 - warningCount * 7 - issues.filter((item) => item.severity === "info").length * 2));
  return { issues, sceneCount: scenes.length, totalDurationSeconds: Math.round(totalFrames / 30), errorCount, warningCount, score };
}
