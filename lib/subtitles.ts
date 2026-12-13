import type { TtsCaptionCue } from "@/lib/asset-store";

type TimedSceneInput = {
  duration: string;
  description?: string;
  captions?: TtsCaptionCue[];
  audioDurationSec?: number;
};

function parseDurationMs(duration: string): number {
  const match = /^(\d{1,4}):(\d{2})$/.exec(duration);
  if (!match) return 15_000;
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

export function buildProjectSrt(scenes: TimedSceneInput[]): string {
  const lines: string[] = [];
  let offsetMs = 0;
  let index = 1;

  for (const scene of scenes) {
    // Match the renderer: a scene lasts max(manual duration, narration + 0.4s tail) at 30fps.
    const audioMs = Number.isFinite(Number(scene.audioDurationSec))
      ? Math.ceil((Number(scene.audioDurationSec) + 0.4) * 30) * (1000 / 30)
      : 0;
    const sceneMs = Math.max(parseDurationMs(scene.duration), audioMs);
    if (scene.captions && scene.captions.length > 0) {
      for (const cue of scene.captions) {
        const start = offsetMs + Math.max(0, cue.startMs);
        const end = offsetMs + Math.min(sceneMs, Math.max(cue.startMs + 400, cue.endMs));
        if (!cue.text.trim()) continue;
        lines.push(`${index}\n${formatSrtTime(start)} --> ${formatSrtTime(end)}\n${cue.text.trim()}\n`);
        index += 1;
      }
    } else if (scene.description?.trim()) {
      lines.push(`${index}\n${formatSrtTime(offsetMs)} --> ${formatSrtTime(offsetMs + sceneMs)}\n${scene.description.trim()}\n`);
      index += 1;
    }
    offsetMs += sceneMs;
  }

  return lines.join("\n");
}
