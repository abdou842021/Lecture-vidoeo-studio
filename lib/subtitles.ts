import type { TtsCaptionCue } from "@/lib/asset-store";

type TimedSceneInput = {
  title?: string;
  duration: string;
  description?: string;
  captions?: TtsCaptionCue[];
  audioDurationSec?: number;
};

type SubtitleCue = { startMs: number; endMs: number; text: string };

function parseDurationMs(duration: string): number {
  const match = /^(\d{1,4}):(\d{2})$/.exec(duration);
  if (!match || Number(match[2]) > 59) return 15_000;
  return Math.max(1, Number(match[1]) * 60 + Number(match[2])) * 1000;
}

function formatSrtTime(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const hours = Math.floor(clamped / 3_600_000);
  const minutes = Math.floor((clamped % 3_600_000) / 60_000);
  const seconds = Math.floor((clamped % 60_000) / 1000);
  const millis = clamped % 1000;
  return (
    `${String(hours).padStart(2, "0")}:` +
    `${String(minutes).padStart(2, "0")}:` +
    `${String(seconds).padStart(2, "0")},` +
    `${String(millis).padStart(3, "0")}`
  );
}

function formatVttTime(ms: number): string {
  return formatSrtTime(ms).replace(",", ".");
}

// Match the renderer: a scene lasts max(manual duration, narration + 0.4s tail) at 30fps.
function sceneDurationMs(scene: TimedSceneInput): number {
  const audioMs = Number.isFinite(Number(scene.audioDurationSec))
    ? Math.ceil((Number(scene.audioDurationSec) + 0.4) * 30) * (1000 / 30)
    : 0;
  return Math.max(parseDurationMs(scene.duration), audioMs);
}

function buildCues(scenes: TimedSceneInput[]): SubtitleCue[] {
  const cues: SubtitleCue[] = [];
  let offsetMs = 0;

  for (const scene of scenes) {
    const sceneMs = sceneDurationMs(scene);
    if (scene.captions && scene.captions.length > 0) {
      for (const cue of scene.captions) {
        const startRel = Math.max(0, cue.startMs);
        // A cue starting at/after the scene end (renderer cuts the scene
        // there) would otherwise be emitted with endMs < startMs.
        if (!cue.text.trim() || startRel >= sceneMs) continue;
        const endRel = Math.min(sceneMs, Math.max(startRel + 400, cue.endMs));
        cues.push({ startMs: offsetMs + startRel, endMs: offsetMs + endRel, text: cue.text.trim() });
      }
    } else if (scene.description?.trim()) {
      cues.push({ startMs: offsetMs, endMs: offsetMs + sceneMs, text: scene.description.trim() });
    }
    offsetMs += sceneMs;
  }

  return cues;
}

export function buildProjectSrt(scenes: TimedSceneInput[]): string {
  return buildCues(scenes)
    .map((cue, index) => `${index + 1}\n${formatSrtTime(cue.startMs)} --> ${formatSrtTime(cue.endMs)}\n${cue.text}\n`)
    .join("\n");
}

export function buildProjectVtt(scenes: TimedSceneInput[]): string {
  const body = buildCues(scenes)
    .map((cue) => `${formatVttTime(cue.startMs)} --> ${formatVttTime(cue.endMs)}\n${cue.text}\n`)
    .join("\n");
  return `WEBVTT\n\n${body}`;
}

export type SceneChapter = { title: string; startSec: number; endSec: number };

export function buildSceneChapters(scenes: TimedSceneInput[]): SceneChapter[] {
  let offsetMs = 0;
  return scenes.map((scene, index) => {
    const sceneMs = sceneDurationMs(scene);
    const chapter: SceneChapter = {
      title: (scene.title || `Scene ${index + 1}`).trim(),
      startSec: offsetMs / 1000,
      endSec: (offsetMs + sceneMs) / 1000
    };
    offsetMs += sceneMs;
    return chapter;
  });
}
