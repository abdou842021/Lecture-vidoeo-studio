/**
 * Word-anchored visual cues (highlight / arrow / zoom / fade_in / underline).
 *
 * A cue points at an on-screen element (`target`) and is timed by word indices
 * into the scene's spoken narration. The renderer resolves those indices to
 * milliseconds using real word timings when available (Whisper / Edge TTS),
 * otherwise caption timings, otherwise an even distribution across the scene.
 *
 * Kept dependency-free and provider-free so tests and both the Next.js app
 * and the standalone CLI can share it.
 */

export type VisualCueType = "highlight" | "arrow" | "zoom" | "fade_in" | "underline";

export type VisualCue = {
  type: VisualCueType;
  target: string;
  startWord: number;
  endWord: number;
};

export type WordTiming = {
  w: string;
  startMs: number;
  endMs: number;
};

export const VISUAL_CUE_TYPES: VisualCueType[] = ["highlight", "arrow", "zoom", "fade_in", "underline"];
export const MAX_VISUAL_CUES = 6;

export function normalizeCueTarget(target: unknown): string {
  return String(target ?? "")
    .toLowerCase()
    .trim()
    .replace(/_+/g, "-")
    .replace(/\s+/g, " ")
    .slice(0, 60);
}

/** Sanitize planner/LLM output into at most 6 valid cues. Never throws. */
export function normalizeVisualCues(raw: unknown, narrationWordCount?: number): VisualCue[] {
  if (!Array.isArray(raw)) return [];
  const maxWordIndex =
    typeof narrationWordCount === "number" && Number.isFinite(narrationWordCount) && narrationWordCount > 0
      ? Math.floor(narrationWordCount) - 1
      : undefined;
  const out: VisualCue[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rawType = String((item as any).type ?? "").trim().toLowerCase();
    if (!VISUAL_CUE_TYPES.includes(rawType as VisualCueType)) continue;
    const type = rawType as VisualCueType;
    const target = normalizeCueTarget((item as any).target);
    if (!target) continue;
    const rawStart = Number((item as any).startWord);
    const rawStartMs = Number((item as any).startMs);
    const rawEndMs = Number((item as any).endMs);
    const hasExplicitMs = Number.isFinite(rawStartMs) && Number.isFinite(rawEndMs);
    if (!Number.isFinite(rawStart) && !hasExplicitMs) continue;
    const startMs = hasExplicitMs ? Math.max(0, rawStartMs) : undefined;
    const endMs = hasExplicitMs && startMs !== undefined ? Math.max(startMs + 280, rawEndMs) : undefined;
    let startWord = Number.isFinite(rawStart) ? Math.max(0, Math.floor(rawStart)) : 0;
    let endWord = Number((item as any).endWord);
    endWord = Number.isFinite(endWord) ? Math.max(startWord, Math.floor(endWord)) : startWord;
    if (maxWordIndex !== undefined && Number.isFinite(rawStart)) {
      startWord = Math.min(startWord, maxWordIndex);
      endWord = Math.min(Math.max(startWord, endWord), maxWordIndex);
    } else if (maxWordIndex !== undefined) {
      startWord = Math.min(startWord, maxWordIndex);
    }
    const key = `${type}|${target}|${startWord}|${endWord}|${startMs ?? ""}|${endMs ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      type,
      target,
      startWord,
      endWord,
      ...(startMs !== undefined && endMs !== undefined ? { startMs: Math.round(startMs), endMs: Math.round(endMs) } : {})
    });
    if (out.length >= MAX_VISUAL_CUES) break;
  }
  return out;
}

export function countNarrationWords(text: string): number {
  return String(text ?? "").trim().split(/\s+/).filter(Boolean).length;
}

export function cleanWordTimings(raw: unknown, cap = 4000): WordTiming[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: WordTiming[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const w = String((item as any).w ?? (item as any).word ?? "").trim().slice(0, 60);
    const startMs = Number((item as any).startMs);
    const endMs = Number((item as any).endMs);
    if (!w || !Number.isFinite(startMs) || !Number.isFinite(endMs)) continue;
    const start = Math.max(0, startMs);
    cleaned.push({ w, startMs: start, endMs: Math.max(start, endMs) });
    if (cleaned.length >= cap) break;
  }
  return cleaned;
}

export type SceneWordSources = {
  narration?: string;
  captions?: Array<{ startMs: number; endMs: number; text: string }>;
  wordTimings?: WordTiming[];
  durationMs?: number;
};

/**
 * Best available per-word timing for a scene:
 *  1) real word timings (Whisper alignment / Edge TTS word boundaries)
 *  2) caption cues split proportionally by character count
 *  3) even distribution of the narration across the scene duration
 */
export function estimateSceneWords(scene: SceneWordSources): WordTiming[] {
  const real = cleanWordTimings(scene.wordTimings);
  if (real.length) return real;

  const captions = (scene.captions ?? [])
    .filter((c) => c && Number.isFinite(c.startMs) && Number.isFinite(c.endMs) && typeof c.text === "string" && c.text.trim())
    .map((c) => ({ startMs: Math.max(0, Number(c.startMs)), endMs: Math.max(0, Number(c.endMs)), text: c.text.trim() }));
  if (captions.length) {
    const out: WordTiming[] = [];
    for (const caption of captions) {
      const tokens = caption.text.split(/\s+/).filter(Boolean);
      if (!tokens.length) continue;
      const span = Math.max(1, caption.endMs - caption.startMs);
      const totalChars = tokens.reduce((sum, token) => sum + token.length, 0) || tokens.length;
      let cursor = caption.startMs;
      for (const token of tokens) {
        const dur = Math.max(1, (token.length / totalChars) * span);
        out.push({ w: token, startMs: Math.round(cursor), endMs: Math.round(cursor + dur) });
        cursor += dur;
      }
    }
    if (out.length) return out;
  }

  const tokens = String(scene.narration ?? "").trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  const totalMs = Math.max(800, Number.isFinite(scene.durationMs) && Number(scene.durationMs)! > 0 ? Number(scene.durationMs) : 4000);
  const step = totalMs / tokens.length;
  return tokens.map((w, i) => ({
    w,
    startMs: Math.round(i * step),
    endMs: Math.round((i + 1) * step)
  }));
}

/** Resolve a cue's word range to an absolute millisecond window. */
export function resolveCueWindow(cue: VisualCue, words: WordTiming[], fallbackDurationMs: number): { startMs: number; endMs: number } {
  if (words.length) {
    const startIdx = Math.min(words.length - 1, Math.max(0, Math.floor(cue.startWord)));
    const endIdx = Math.min(words.length - 1, Math.max(startIdx, Math.floor(cue.endWord)));
    const startMs = Math.max(0, words[startIdx].startMs);
    const endMs = Math.max(startMs + 320, words[endIdx].endMs);
    return { startMs, endMs };
  }
  // No words at all: spread the work range evenly over the fallback duration.
  const total = Math.max(1000, fallbackDurationMs > 0 ? fallbackDurationMs : 4000);
  const assumedWords = 12;
  const s = Math.min(assumedWords - 1, Math.max(0, Math.floor(cue.startWord)));
  const e = Math.min(assumedWords - 1, Math.max(s, Math.floor(cue.endWord)));
  const startMs = Math.round((s / assumedWords) * total);
  const endMs = Math.min(total, Math.max(startMs + 320, Math.round(((e + 1) / assumedWords) * total)));
  return { startMs, endMs };
}

/** Does `cue` target this element? Matches stable ids or text shown on screen. */
export function cueMatchesTarget(cue: VisualCue, ids: string[], text?: string): boolean {
  const target = normalizeCueTarget(cue.target);
  if (!target) return false;
  for (const id of ids) {
    if (normalizeCueTarget(id) === target) return true;
  }
  if (text) {
    const haystack = normalizeCueTarget(text);
    if (target.length >= 2 && haystack.includes(target)) return true;
  }
  return false;
}

function tokenizeForMatch(text: string): string[] {
  return String(text ?? "")
    .toLowerCase()
    .split(/\s+/)
    .map((token) => token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
    .filter((token) => token.length >= 2);
}

function wordsLooseMatch(spoken: string, wanted: string): boolean {
  if (spoken === wanted) return true;
  if (wanted.length >= 4 && (spoken.startsWith(wanted) || wanted.startsWith(spoken))) return true;
  // Arabic morphology (prefixes/suffixes like ال / ة) benefits from a short-prefix check.
  if (wanted.length >= 5 && spoken.length >= 4 && spoken.slice(0, 4) === wanted.slice(0, 4)) return true;
  return false;
}

/**
 * Deterministic fallback cues for scenes planned without AI cues: highlights
 * spoken vocabulary terms / key titles / first bullet at the word where the
 * narration reaches them. Returns [] when no anchor word is spoken.
 */
export function buildAutoCues(input: {
  narration: string;
  title?: string;
  bullets?: string[];
  terms?: Array<{ term: string }>;
  diagramType?: string;
}): VisualCue[] {
  // Indices must match spoken-word positions (one entry per whitespace token)
  // because word timings align to the full narration, including short words
  // like "a" / "I" that are ignored for matching.
  const rawWords = String(input.narration ?? "").trim().split(/\s+/).filter(Boolean);
  const matchWords = rawWords.map((token) => token.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""));
  if (!rawWords.length) return [];
  const lastIndex = rawWords.length - 1;

  const findWordIndex = (phrase: string): number => {
    const wanted = tokenizeForMatch(phrase);
    if (!wanted.length) return -1;
    for (let i = 0; i <= matchWords.length - wanted.length; i += 1) {
      let ok = true;
      for (let j = 0; j < wanted.length; j += 1) {
        if (!matchWords[i + j] || !wordsLooseMatch(matchWords[i + j], wanted[j])) {
          ok = false;
          break;
        }
      }
      if (ok) return i;
    }
    return -1;
  };

  const cues: VisualCue[] = [];

  if (input.diagramType === "vocabulary" && input.terms?.length) {
    input.terms.slice(0, MAX_VISUAL_CUES).forEach((termEntry, i) => {
      const phraseWords = tokenizeForMatch(termEntry.term);
      if (!phraseWords.length) return;
      const index = findWordIndex(termEntry.term);
      if (index < 0) return;
      cues.push({
        type: "highlight",
        target: `term:${i}`,
        startWord: index,
        endWord: Math.min(lastIndex, index + phraseWords.length - 1)
      });
    });
    if (cues.length) return cues.slice(0, MAX_VISUAL_CUES);
  }

  // Title: highlight/zoom when the narration says its most distinctive word.
  // Anchor threshold: >=4 for Latin tokens but >=3 for Arabic-script tokens,
  // whose key words are often short (e.g. باب، ماء، نور).
  const titleTokens = tokenizeForMatch(input.title ?? "").sort((a, b) => b.length - a.length);
  for (const token of titleTokens) {
    const minLen = /[\u0600-\u06FF]/.test(token) ? 3 : 4;
    if (token.length < minLen) continue;
    const index = findWordIndex(token);
    if (index >= 0) {
      cues.push({ type: "highlight", target: "title", startWord: index, endWord: Math.min(lastIndex, index + Math.max(0, token.split("-").length - 1)) });
      break;
    }
  }

  // First bullet: underline while the narration reaches its distinctive word.
  if (input.bullets?.length) {
    const bulletTokens = tokenizeForMatch(input.bullets[0]).sort((a, b) => b.length - a.length);
    for (const token of bulletTokens) {
      const minLen = /[\u0600-\u06FF]/.test(token) ? 3 : 4;
      if (token.length < minLen) continue;
      const index = findWordIndex(token);
      if (index >= 0) {
        cues.push({ type: "underline", target: "bullet:0", startWord: index, endWord: Math.min(lastIndex, index + 1) });
        break;
      }
    }
  }

  return cues.slice(0, 2);
}
