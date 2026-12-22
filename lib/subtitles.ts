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
// Strict numeric-ms check: Number(null/""/[]) === 0 would otherwise pass
// a finiteness filter and invent a cue at t=0 for malformed timings.
const isFiniteMs = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

export function buildCuesFromWordTimings(words: WordTimingInput[] | undefined | null): SubtitleCue[] {
  if (!Array.isArray(words) || !words.length) return [];
  const clean = words
    .filter((w) => w && typeof w.w === "string" && w.w.trim() && isFiniteMs(w.startMs) && isFiniteMs(w.endMs))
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
  // Duplicate starts: keep the last cue's text (same-start duplicates are
  // a recognizer artifact; emitting both produces a 1ms overlap pair).
  // The monotonic shift itself can re-create duplicate starts (a cue
  // shifted onto the previous end may collide with the next cue's start),
  // so merge -> shift -> merge -> shift until stable (max 2 rounds).
  const mergeDuplicateStarts = (list: SubtitleCue[]): SubtitleCue[] => {
    const out: SubtitleCue[] = [];
    for (const cue of list) {
      const last = out[out.length - 1];
      if (last && cue.startMs === last.startMs) {
        last.text = cue.text;
        last.endMs = Math.max(last.endMs, cue.endMs);
      } else {
        out.push({ ...cue });
      }
    }
    return out;
  };
  const enforceMonotonic = (list: SubtitleCue[]): SubtitleCue[] => {
    for (let i = 1; i < list.length; i += 1) {
      if (list[i].startMs < list[i - 1].endMs) list[i].startMs = list[i - 1].endMs;
      if (list[i].endMs <= list[i].startMs) list[i].endMs = list[i].startMs + 1;
    }
    return list;
  };
  return enforceMonotonic(mergeDuplicateStarts(enforceMonotonic(mergeDuplicateStarts(cues))));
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
  const audioMs = isFiniteMs(scene.audioDurationSec)
    ? Math.ceil((scene.audioDurationSec + 0.4) * 30) * (1000 / 30)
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
      (cue) => cue && typeof cue.text === "string" && cue.text.trim() && isFiniteMs(cue.startMs) && isFiniteMs(cue.endMs)
    );
    // Precompute in-scene usable cues so an all-late/all-unusable captions
    // array falls through to word timings/description instead of silence.
    const inSceneCaptions = usableCaptions.filter((cue) => Math.max(0, Number(cue.startMs)) < sceneMs);
    const wordCues = !inSceneCaptions.length && scene.wordTimings?.length
      ? buildCuesFromWordTimings(scene.wordTimings).filter((cue) => cue.startMs < sceneMs)
      : [];
    if (inSceneCaptions.length) {
      const sorted = [...inSceneCaptions].sort((a, b) => Number(a.startMs) - Number(b.startMs));
      let prevEndRel = 0;
      for (let cueIndex = 0; cueIndex < sorted.length; cueIndex += 1) {
        const cue = sorted[cueIndex];
        // Dedupe same-start cues (keep the longest/last text) and clamp
        // starts to the previous end so output stays monotonic.
        let startRel = Math.max(0, Number(cue.startMs));
        if (startRel < prevEndRel) startRel = prevEndRel;
        if (startRel >= sceneMs) continue;
        if (cueIndex + 1 < sorted.length && Number(sorted[cueIndex + 1].startMs) === Number(cue.startMs)) continue;
        const nextStart = cueIndex + 1 < sorted.length ? Math.max(startRel + 1, Number(sorted[cueIndex + 1].startMs)) : sceneMs;
        const endRel = Math.min(sceneMs, nextStart, Math.max(startRel + 400, Number(cue.endMs)));
        // Cap AFTER the +1 floor: with fractional sceneMs (33.3ms frames)
        // max(start+1, ...) could otherwise exceed the scene end by <1ms.
        const endClamped = Math.min(sceneMs, Math.max(startRel + 1, endRel));
        if (endClamped <= startRel) continue;
        cues.push({ startMs: offsetMs + startRel, endMs: offsetMs + endClamped, text: cue.text.trim() });
        prevEndRel = endClamped;
      }
    } else if (wordCues.length) {
      for (const cue of wordCues) {
        const endRel = Math.min(sceneMs, Math.max(cue.startMs + 1, cue.endMs));
        if (endRel <= cue.startMs) continue;
        cues.push({ startMs: offsetMs + cue.startMs, endMs: offsetMs + endRel, text: cue.text });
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
