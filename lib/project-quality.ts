/**
 * Deterministic project quality review.
 *
 * Pure function shared by the AI Bridge review endpoints (and usable from
 * future editor surfaces). It checks structural/educational completeness of
 * a scene list without any AI provider, so agents and users get the same
 * verifiable report every time.
 */

export type QualityIssue = {
  severity: "error" | "warning";
  code: string;
  sceneId?: number;
  sceneTitle?: string;
  message: string;
  suggestion?: string;
};

export type ProjectQualityReport = {
  score: number;
  passed: boolean;
  summary: {
    scenes: number;
    voicedScenes: number;
    captionedScenes: number;
    mediaScenes: number;
    diagramScenes: number;
    totalDurationSeconds: number;
  };
  issues: QualityIssue[];
};

function durationSeconds(value: unknown): number | null {
  const match = /^(\d{1,4}):(\d{2})$/.exec(String(value ?? ""));
  if (!match) return null;
  const minutes = Number(match[1]);
  const seconds = Number(match[2]);
  if (!Number.isSafeInteger(minutes) || seconds > 59) return null;
  return Math.max(1, minutes * 60 + seconds);
}

function wordCount(value: unknown): number {
  return typeof value === "string" ? value.trim().split(/\s+/).filter(Boolean).length : 0;
}

export function reviewProject(scenesInput: unknown): ProjectQualityReport {
  const issues: QualityIssue[] = [];
  const summary = {
    scenes: 0,
    voicedScenes: 0,
    captionedScenes: 0,
    mediaScenes: 0,
    diagramScenes: 0,
    totalDurationSeconds: 0
  };

  if (!Array.isArray(scenesInput) || scenesInput.length === 0) {
    return {
      score: 0,
      passed: false,
      summary,
      issues: [{
        severity: "error",
        code: "no-scenes",
        message: "The project contains no scenes.",
        suggestion: "Create at least one scene (for example via the Bridge create operation or the local storyboard planner)."
      }]
    };
  }

  summary.scenes = scenesInput.length;
  const seenIds = new Set<number>();

  scenesInput.forEach((rawValue, index) => {
    const scene = (rawValue && typeof rawValue === "object" ? rawValue : {}) as Record<string, any>;
    const sceneId = Number.isSafeInteger(Number(scene.id)) ? Number(scene.id) : undefined;
    const sceneTitle = typeof scene.title === "string" && scene.title.trim() ? scene.title.trim() : `Scene ${index + 1}`;
    const where = { sceneId, sceneTitle };

    if (sceneId !== undefined) {
      if (seenIds.has(sceneId)) {
        issues.push({ severity: "error", code: "duplicate-scene-id", ...where, message: `Scene ID ${sceneId} is duplicated.`, suggestion: "Assign unique numeric IDs to every scene." });
      }
      seenIds.add(sceneId);
    }

    const seconds = durationSeconds(scene.duration);
    if (seconds === null) {
      issues.push({ severity: "error", code: "invalid-duration", ...where, message: `Scene "${sceneTitle}" has an invalid duration (expected mm:ss).`, suggestion: "Set duration like \"00:18\" (seconds 00-59)." });
    } else {
      summary.totalDurationSeconds += seconds;
    }

    if (typeof scene.title !== "string" || !scene.title.trim()) {
      issues.push({ severity: "warning", code: "missing-title", ...where, message: `Scene ${index + 1} has no title.`, suggestion: "Give the scene a short meaningful title." });
    }
    if (typeof scene.visualText !== "string" || !scene.visualText.trim()) {
      issues.push({ severity: "warning", code: "missing-visual-text", ...where, message: `Scene "${sceneTitle}" has no on-screen headline.`, suggestion: "Add a concise visual headline; narration text alone makes a weak slide." });
    }
    if (typeof scene.description !== "string" || !scene.description.trim()) {
      issues.push({ severity: "warning", code: "missing-narration", ...where, message: `Scene "${sceneTitle}" has no narration script.`, suggestion: "Write narration for this scene, or keep it intentionally silent." });
    }

    const hasMedia = Boolean(scene.assetUrl || scene.generatedImageId);
    if (hasMedia) summary.mediaScenes += 1;
    if ((scene.kind === "image" || scene.kind === "video") && !hasMedia) {
      issues.push({ severity: "warning", code: "missing-media", ...where, message: `Scene "${sceneTitle}" is a ${scene.kind} scene without attached media.`, suggestion: "Attach stock/AI media, or change the scene kind to text/diagram." });
    }

    const bullets = Array.isArray(scene.bullets) ? scene.bullets.map((b: unknown) => String(b).trim()).filter(Boolean) : [];
    if (scene.kind === "diagram") {
      summary.diagramScenes += 1;
      if (bullets.length < 2) {
        issues.push({ severity: "warning", code: "diagram-needs-bullets", ...where, message: `Diagram scene "${sceneTitle}" has fewer than 2 bullets to draw.`, suggestion: "Add 2-4 short bullets; the diagram is built from them." });
      }
    }

    const hasVoice = Boolean(scene.ttsAudioUrl || scene.ttsAudioId || (scene.kind === "audio" && scene.assetUrl));
    const captions = Array.isArray(scene.captions) ? scene.captions : [];
    if (hasVoice) summary.voicedScenes += 1;
    if (captions.length) summary.captionedScenes += 1;
    if (hasVoice && !captions.length) {
      issues.push({ severity: "warning", code: "missing-captions", ...where, message: `Voiced scene "${sceneTitle}" has no timed captions.`, suggestion: "Regenerate the voice to produce word-timed captions, or add captions manually." });
    }

    if (scene.assetUrl && scene.assetProvider && !scene.assetLicense && !scene.assetLicenseUrl) {
      issues.push({ severity: "warning", code: "missing-attribution", ...where, message: `Scene "${sceneTitle}" media from ${String(scene.assetProvider)} has no recorded license.`, suggestion: "Record the license/attribution for this asset before publishing." });
    }

    if (Array.isArray(scene.layers)) {
      for (const layer of scene.layers as Array<Record<string, any>>) {
        if (layer?.kind === "image" && !layer.assetUrl && !layer.generatedImageId) {
          issues.push({ severity: "warning", code: "layer-missing-media", ...where, message: `Image layer on "${sceneTitle}" has no attached image.`, suggestion: "Attach an image to the layer or remove it." });
        }
        if (layer?.kind === "text" && !(typeof layer.text === "string" && layer.text.trim())) {
          issues.push({ severity: "warning", code: "layer-empty-text", ...where, message: `Text layer on "${sceneTitle}" is empty.`, suggestion: "Write the layer text or remove the layer." });
        }
      }
    }

    if (seconds !== null && !hasVoice && !Number.isFinite(Number(scene.audioDurationSec))) {
      const words = wordCount(scene.description);
      if (words > seconds * 3) {
        issues.push({ severity: "warning", code: "duration-too-short-for-narration", ...where, message: `Scene "${sceneTitle}" has ~${words} narration words in ${seconds}s; speech will feel rushed or be truncated without voice sync.`, suggestion: "Lengthen the scene duration or shorten the narration, then generate the voice." });
      }
    }
  });

  const errors = issues.filter((issue) => issue.severity === "error").length;
  const warnings = issues.length - errors;
  const score = Math.max(0, 100 - errors * 12 - warnings * 4);

  return {
    score,
    passed: errors === 0,
    summary,
    issues
  };
}
