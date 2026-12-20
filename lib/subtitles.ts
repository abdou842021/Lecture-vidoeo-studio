import type { TtsCaptionCue } from "@/lib/asset-store";

export type WordTimingInput = { w: string; startMs: number; endMs: number };

type TimedSceneInput = {
  title?: string;
  duration: string;
  description?: string;
  captions?: TtsCaptionCue[];
  wordTimings?: WordTimingInput[];
  audioDurationSec?: number;
};

// Group Whisper-style word timings into readable cues (max 7 words or ~4s
// span, whichever comes first) with monotonic, non-inverted bounds. This is
// the accurate karaoke path when real word timings exist (transcription of
// user audio), instead of the character-proportional guess.
export function buildCuesFromWordTimings(words: WordTimingInput[] | undefined | null): SubtitleCue[] {
  if (!Array.isArray(words) || !words.length) return [];
  const clean = words
    .filter((w) => w && typeof w.w === "string" && w.w.trim() && Number.isFinite(Number(w.startMs)) && Number.isFinite(Number(w.endMs)))
    .map((w) => ({ w: w.w.trim(), startMs: Math.max(0, Number(w.startMs)), endMs: Math.max(0, Number(w.endMs)) }))
    .sort((a, b) => a.startMs - b.startMs);
  const cues: SubtitleCue[] = [];
  let current: WordTimingInput[] = [];
  const flush = () => {
    if (!current.length) return;
    const startMs = current[0].startMs;
    const endMs = Math.max(startMs + 1, current[current.length - 1].endMs);
    cues.push({ startMs, endMs, text: current.map((w) => w.w).join(" ") });
    current = [];
  };
  for (const word of clean) {
    if (current.length && (current.length >= 7 || word.endMs - current[0].startMs > 4000)) flush();
    current.push(word);
  }
  flush();
  // Enforce monotonic non-overlapping bounds for SRT/VTT safety.
  for (let i = 1; i < cues.length; i += 1) {
    if (cues[i].startMs < cues[i - 1].endMs) cues[i].startMs = cues[i - 1].endMs;
    if (cues[i].endMs <= cues[i].startMs) cues[i].endMs = cues[i].startMs + 1;
  }
  return cues;
}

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
    // Drop blank cues before branch selection: a captions array holding only
    // blanks must not block the word-timing fallback into silence.
    const usableCaptions = (scene.captions ?? []).filter(
      (cue) => cue && typeof cue.text === "string" && cue.text.trim() && Number.isFinite(Number(cue.startMs)) && Number.isFinite(Number(cue.endMs))
    );
    if (usableCaptions.length) {
      const sorted = [...usableCaptions].sort((a, b) => Number(a.startMs) - Number(b.startMs));
      for (let cueIndex = 0; cueIndex < sorted.length; cueIndex += 1) {
        const cue = sorted[cueIndex];
        const startRel = Math.max(0, Number(cue.startMs));
        // A cue starting at/after the scene end (renderer cuts the scene
        // there) would otherwise be emitted with endMs < startMs.
        if (startRel >= sceneMs) continue;
        const nextStart = cueIndex + 1 < sorted.length ? Math.max(startRel + 1, Number(sorted[cueIndex + 1].startMs)) : sceneMs;
        const endRel = Math.min(sceneMs, nextStart, Math.max(startRel + 400, Number(cue.endMs)));
        cues.push({ startMs: offsetMs + startRel, endMs: offsetMs + Math.max(startRel + 1, endRel), text: cue.text.trim() });
      }
    } else if (scene.wordTimings?.length) {
      for (const cue of buildCuesFromWordTimings(scene.wordTimings)) {
        if (cue.startMs >= sceneMs) continue;
        cues.push({ startMs: offsetMs + cue.startMs, endMs: offsetMs + Math.min(sceneMs, cue.endMs), text: cue.text });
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
