import React, { useState } from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  Loop,
  OffthreadVideo,
  Sequence,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig
} from "remotion";
import { Gif } from "@remotion/gif";
import type { EducationalVideoProps, SceneLayout, VideoScene, VisualCue, VisualCueType, VocabTerm, WordTiming } from "./types";

const font = "'Noto Sans Arabic', Inter, Arial, sans-serif";

const BACKGROUNDS: Record<string, { bg: string; ink: string; subInk: string }> = {
  navy: { bg: "linear-gradient(135deg, #0b1730 0%, #142c50 58%, #1b4167 100%)", ink: "#f6f8fc", subInk: "#c6d8f4" },
  blue: { bg: "linear-gradient(135deg, #1b3b82 0%, #2d5eb8 58%, #4b83d6 100%)", ink: "#ffffff", subInk: "#dceaff" },
  light: { bg: "linear-gradient(135deg, #f6f8fc 0%, #e4ecf9 60%, #cfddf4 100%)", ink: "#1b2c47", subInk: "#3f577a" },
  dark: { bg: "linear-gradient(135deg, #161b24 0%, #232b38 60%, #0f141d 100%)", ink: "#f5f7fb", subInk: "#c2ccdc" },
  teal: { bg: "linear-gradient(135deg, #0f766e 0%, #14b8a6 58%, #2dd4bf 100%)", ink: "#ffffff", subInk: "#ccfbf1" },
  purple: { bg: "linear-gradient(135deg, #4c1d95 0%, #6d28d9 58%, #7c3aed 100%)", ink: "#ffffff", subInk: "#ede9fe" },
  board: { bg: "linear-gradient(135deg, #fdfdf8 0%, #f4f6ec 58%, #e8eedd 100%)", ink: "#1e293b", subInk: "#dc2626" },
  paper: { bg: "linear-gradient(135deg, #f8f3e6 0%, #f3ecd9 58%, #ead9bd 100%)", ink: "#1c2430", subInk: "#b91c1c" }
};

// Pastel sticker palette cycled per scene/rail node on light themes
// (reference-reel look: cream dotted paper, black-outlined sticker cards).
const STICKER_PALETTE = ["#7dd3fc", "#f9a8d4", "#86efac", "#fde68a", "#c4b5fd", "#5eead4"];
const stickerColor = (i: number) => STICKER_PALETTE[i % STICKER_PALETTE.length];

function resolveRemotionSrc(src?: string): string | undefined {
  if (!src) return undefined;
  if (/^https?:\/\//i.test(src) || src.startsWith("data:") || src.startsWith("blob:")) return src;
  return staticFile(src.replace(/^\/+/, ""));
}

function hasArabic(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

// ---------------------------------------------------------------------------
// Word-anchored visual cues (highlight / arrow / zoom / fade_in / underline)
// ---------------------------------------------------------------------------

type ResolvedCue = { type: VisualCueType; target: string; startMs: number; endMs: number };
type CueState = { opacity: number; scale: number; highlight: number; underline: number | null; arrowBounce: number | null };

const CUE_TYPES: VisualCueType[] = ["highlight", "arrow", "zoom", "fade_in", "underline"];

function normalizeCueTarget(target: unknown): string {
  return String(target ?? "")
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s-]+/gu, " ")
    .replace(/_+/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

function withAlpha(hex: string, alpha: number): string {
  const clean = /^#[0-9a-f]{6}$/i.test(hex) ? hex.slice(1) : "82aaff";
  const clamped = Math.max(0, Math.min(1, alpha));
  const byte = Math.round(clamped * 255).toString(16).padStart(2, "0");
  return `#${clean}${byte}`;
}

function planWordTimings(scene: VideoScene, durationMs: number): WordTiming[] {
  const rawWords = Array.isArray(scene.wordTimings) ? scene.wordTimings : [];
  const real: WordTiming[] = [];
  for (const item of rawWords) {
    if (!item) continue;
    const w = String((item as any).w ?? (item as any).word ?? "").trim();
    const startMs = Number((item as any).startMs);
    const endMs = Number((item as any).endMs);
    if (!w || !Number.isFinite(startMs) || !Number.isFinite(endMs)) continue;
    real.push({ w, startMs: Math.max(0, startMs), endMs: Math.max(Math.max(0, startMs), endMs) });
    if (real.length >= 4000) break;
  }
  if (real.length) return real;

  const captions = (scene.captions ?? []).filter((cue) => cue && Number.isFinite(cue.startMs) && Number.isFinite(cue.endMs) && cue.text.trim());
  if (captions.length) {
    // Cue startWord/endWord indices are positional into the narration words.
    // Caption-derived words are only trustworthy when the caption token count
    // matches the narration closely (TTS/Whisper captions can paraphrase or
    // truncate); otherwise fall through to the evenly-spread narration words.
    const narrationTokens = String(scene.narration ?? "").trim().split(/\s+/).filter(Boolean);
    const captionTokenCount = captions.reduce((sum, cue) => sum + cue.text.trim().split(/\s+/).filter(Boolean).length, 0);
    const countsMatch =
      narrationTokens.length === 0 ||
      (captionTokenCount >= Math.floor(narrationTokens.length * 0.9) && captionTokenCount <= Math.ceil(narrationTokens.length * 1.1));
    if (countsMatch) {
      const out: WordTiming[] = [];
      for (const caption of captions) {
        const tokens = caption.text.trim().split(/\s+/).filter(Boolean);
        if (!tokens.length) continue;
        const span = Math.max(1, caption.endMs - caption.startMs);
        const totalChars = tokens.reduce((sum, token) => sum + token.length, 0) || tokens.length;
        let cursor = Math.max(0, caption.startMs);
        for (const token of tokens) {
          const dur = Math.max(1, (token.length / totalChars) * span);
          out.push({ w: token, startMs: Math.round(cursor), endMs: Math.round(cursor + dur) });
          cursor += dur;
        }
      }
      if (out.length) return out;
    }
  }

  const tokens = String(scene.narration ?? "").trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  const total = Math.max(800, durationMs);
  const step = total / tokens.length;
  return tokens.map((w, i) => ({ w, startMs: Math.round(i * step), endMs: Math.round((i + 1) * step) }));
}

function resolveSceneCues(scene: VideoScene, durationMs: number): ResolvedCue[] {
  const rawCues = Array.isArray(scene.visualCues) ? scene.visualCues.slice(0, 6) : [];
  if (!rawCues.length) return [];
  const words = planWordTimings(scene, durationMs);
  const out: ResolvedCue[] = [];
  const seen = new Set<string>();
  for (const cue of rawCues) {
    if (!cue || !CUE_TYPES.includes(cue.type)) continue;
    const target = normalizeCueTarget(cue.target);
    if (!target) continue;
    let startMs: number;
    let endMs: number;
    const explicitStart = Number(cue.startMs);
    const explicitEnd = Number(cue.endMs);
    if (Number.isFinite(explicitStart) && Number.isFinite(explicitEnd)) {
      startMs = Math.max(0, explicitStart);
      endMs = Math.max(startMs + 280, explicitEnd);
    } else if (words.length) {
      const startWord = Number.isFinite(Number(cue.startWord)) ? Math.floor(Number(cue.startWord)) : 0;
      const endWordRaw = Number.isFinite(Number(cue.endWord)) ? Math.floor(Number(cue.endWord)) : startWord;
      const si = Math.min(words.length - 1, Math.max(0, startWord));
      const ei = Math.min(words.length - 1, Math.max(si, endWordRaw));
      startMs = Math.max(0, words[si].startMs);
      endMs = Math.max(startMs + 320, words[ei].endMs);
    } else {
      const total = Math.max(1000, durationMs);
      const assumedWords = 12;
      const startWord = Number.isFinite(Number(cue.startWord)) ? Math.floor(Number(cue.startWord)) : 0;
      const endWordRaw = Number.isFinite(Number(cue.endWord)) ? Math.floor(Number(cue.endWord)) : startWord;
      const si = Math.min(assumedWords - 1, Math.max(0, startWord));
      const ei = Math.min(assumedWords - 1, Math.max(si, endWordRaw));
      startMs = Math.round((si / assumedWords) * total);
      endMs = Math.min(total, Math.max(startMs + 320, Math.round(((ei + 1) / assumedWords) * total)));
    }
    const key = `${cue.type}|${target}|${Math.round(startMs)}|${Math.round(endMs)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ type: cue.type, target, startMs, endMs });
  }
  return out;
}

function evaluateCues(cues: ResolvedCue[], frameMs: number, ids: string[], text?: string): CueState {
  const state: CueState = { opacity: 1, scale: 1, highlight: 0, underline: null, arrowBounce: null };
  if (!cues.length) return state;
  const normIds = ids.map((id) => normalizeCueTarget(id));
  const haystack = text ? ` ${normalizeCueTarget(text)} ` : "";
  const ID_TARGET_RE = /^(title|subtitle|media|bullet|term)\b/;
  for (const cue of cues) {
    // Stable ids match exactly. Free-text targets match whole words only, so
    // the word "in" or "new" cannot cross-fire on every element containing it.
    const idMatch = normIds.includes(cue.target);
    const textMatch =
      !ID_TARGET_RE.test(cue.target) &&
      haystack.length > 2 &&
      cue.target.length >= 3 &&
      haystack.includes(` ${cue.target} `);
    if (!idMatch && !textMatch) continue;
    if (cue.type === "fade_in") {
      if (frameMs < cue.startMs) state.opacity = 0;
      else if (frameMs < cue.startMs + 350) state.opacity = Math.min(state.opacity, (frameMs - cue.startMs) / 350);
    } else if (cue.type === "zoom") {
      if (frameMs >= cue.startMs && frameMs <= cue.endMs + 300) {
        const progress = Math.max(0, Math.min(1, (frameMs - cue.startMs) / Math.max(500, cue.endMs - cue.startMs)));
        state.scale = Math.min(1.12, state.scale * (1 + 0.09 * Math.sin(Math.PI * progress)));
      }
    } else if (cue.type === "highlight") {
      if (frameMs >= cue.startMs) {
        const fadeIn = Math.min(1, (frameMs - cue.startMs) / 180);
        const fadeOut = 1 - Math.max(0, Math.min(1, (frameMs - (cue.endMs + 900)) / 350));
        const level = Math.max(0, Math.min(fadeIn, fadeOut));
        state.highlight = Math.max(state.highlight, level);
      }
    } else if (cue.type === "underline") {
      if (frameMs >= cue.startMs) {
        const progress = Math.max(0, Math.min(1, (frameMs - cue.startMs) / 300));
        state.underline = Math.max(state.underline ?? 0, progress);
      }
    } else if (cue.type === "arrow") {
      if (frameMs >= cue.startMs && frameMs <= cue.endMs + 700) {
        const bounce = Math.sin((frameMs - cue.startMs) / 140) * 6;
        state.arrowBounce = state.arrowBounce === null ? bounce : state.arrowBounce + bounce;
      }
    }
  }
  return state;
}

const CueExtras: React.FC<{ state: CueState; accent: string; rtl?: boolean; inset?: boolean }> = ({ state, accent, rtl, inset }) => (
  <>
    {state.underline !== null ? (
      <span
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: -7,
          height: 4,
          borderRadius: 99,
          background: accent,
          transformOrigin: rtl ? "right center" : "left center",
          transform: `scaleX(${state.underline})`,
          pointerEvents: "none"
        }}
      />
    ) : null}
    {state.arrowBounce !== null ? (
      <svg
        width={inset ? 34 : 46}
        height={inset ? 34 : 46}
        viewBox="0 0 48 48"
        style={{
          position: "absolute",
          ...(inset ? { top: 10, insetInlineEnd: 12 } : { top: -34, insetInlineEnd: -30 }),
          transform: `translateY(${state.arrowBounce}px) scaleX(${rtl ? -1 : 1})`,
          filter: "drop-shadow(0 3px 6px rgba(0,0,0,0.35))",
          pointerEvents: "none",
          zIndex: 4
        }}
      >
        <path d="M8 10 C 24 4, 40 14, 37 36" fill="none" stroke={accent} strokeWidth={5} strokeLinecap="round" />
        <path d="M25 30 L39 39 L42 23" fill="none" stroke={accent} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ) : null}
  </>
);

const CueWrap: React.FC<{ state: CueState; accent: string; rtl?: boolean; style?: React.CSSProperties; children: React.ReactNode }> = ({
  state,
  accent,
  rtl,
  style,
  children
}) => (
  <span
    style={{
      position: "relative",
      display: "inline-block",
      opacity: state.opacity,
      transform: state.scale !== 1 ? `scale(${state.scale})` : undefined,
      borderRadius: 10,
      ...(state.highlight > 0
        ? {
            background: withAlpha(accent, 0.26 * state.highlight),
            boxShadow: `0 0 0 7px ${withAlpha(accent, 0.18 * state.highlight)}`
          }
        : {}),
      ...style
    }}
  >
    {children}
    <CueExtras state={state} accent={accent} rtl={rtl} />
  </span>
);

function activeCaptionCue(scene: VideoScene, frameMs: number): { text: string; startMs: number; endMs: number } | null {
  if (scene.showCaptions === false) return null;
  if (scene.captions && scene.captions.length > 0) {
    // Prefer the newest cue that has started: the +250ms grace for the
    // previous cue must not shadow the cue SRT/VTT shows from its startMs.
    const match = [...scene.captions].reverse().find((cue) => frameMs >= cue.startMs && frameMs <= cue.endMs + 250);
    if (match?.text) return match;
  }
  return null;
}

function captionWordIndex(text: string, startMs: number, endMs: number, frameMs: number): number {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length < 2) return -1;
  const totalChars = words.reduce((sum, word) => sum + word.length, 0) || 1;
  const progress = Math.max(0, Math.min(1, (frameMs - startMs) / Math.max(1, endMs - startMs)));
  let cursor = progress * totalChars;
  for (let index = 0; index < words.length; index += 1) {
    cursor -= words[index].length;
    if (cursor <= 0) return index;
  }
  return words.length - 1;
}

// Sliding caption window: long narration cues are shown as a short moving
// window around the spoken word instead of a full-sentence wall of text.
// TikTok style shows ~5 words, big karaoke ~9, pill ~10.
function captionWindow(text: string, activeWord: number, maxWords: number): { words: string[]; start: number } {
  const words = text.split(/\s+/).filter(Boolean);
  const total = words.length;
  if (total <= maxWords || activeWord < 0) return { words, start: 0 };
  const before = Math.max(1, Math.floor(maxWords / 3));
  const start = Math.max(0, Math.min(activeWord - before, total - maxWords));
  return { words: words.slice(start, start + maxWords), start };
}

function fontMultiplier(scale?: VideoScene["fontScale"]): number {
  if (scale === "sm") return 0.86;
  if (scale === "lg") return 1.12;
  if (scale === "xl") return 1.24;
  return 1;
}

// Shrink text smoothly as it grows past a soft character limit so long
// titles/bullets fit their frame instead of overflowing or dwarfing it.
// Returns 1 at/below softLimit and 0.68 at/above hardLimit (linear between).
function textFitScale(text: string, softLimit: number, hardLimit: number): number {
  const len = [...String(text ?? "")].filter((ch) => ch !== " ").length;
  if (len <= softLimit) return 1;
  if (len >= hardLimit) return 0.68;
  const t = (len - softLimit) / Math.max(1, hardLimit - softLimit);
  return 1 - 0.32 * t;
}

// One-tap color presets (CapCut/VN essence): deterministic CSS filters per scene.
const MEDIA_FILTERS: Record<string, string> = {
  none: "",
  vivid: "saturate(1.35) contrast(1.08)",
  cinematic: "contrast(1.12) saturate(0.92) sepia(0.18)",
  noir: "grayscale(1) contrast(1.15)",
  warm: "sepia(0.32) saturate(1.15) hue-rotate(-8deg)",
  cool: "saturate(1.05) hue-rotate(12deg)",
  mono: "grayscale(1)",
};

const MediaLayer: React.FC<{ scene: VideoScene; fit: "cover" | "contain"; mediaTransform: string }> = ({
  scene,
  fit,
  mediaTransform
}) => {
  const { fps } = useVideoConfig();
  const src = resolveRemotionSrc(scene.mediaSrc);
  const [imgFailed, setImgFailed] = useState(false);
  const focusX = Number.isFinite(scene.mediaFocusX) ? Math.min(100, Math.max(0, scene.mediaFocusX as number)) : 50;
  const focusY = Number.isFinite(scene.mediaFocusY) ? Math.min(100, Math.max(0, scene.mediaFocusY as number)) : 50;
  const mediaSpeed = Number.isFinite(scene.mediaSpeed) ? Math.min(3, Math.max(0.25, scene.mediaSpeed as number)) : 1;
  const presetFilter = MEDIA_FILTERS[scene.mediaFilter ?? "none"] ?? "";
  if (!src) return null;
  if (scene.mediaType === "video") {
    const startFrame = Number.isFinite(scene.mediaStartSec) ? Math.round(Math.max(0, (scene.mediaStartSec as number) * fps)) : 0;
    const endFrame = Number.isFinite(scene.mediaEndSec) && (scene.mediaEndSec as number) > (scene.mediaStartSec ?? 0)
      ? Math.round((scene.mediaEndSec as number) * fps)
      : undefined;
    const segmentFrames = endFrame ? Math.max(1, endFrame - startFrame) : scene.durationInFrames * mediaSpeed;
    const loopFrames = Math.max(1, Math.round(segmentFrames / mediaSpeed));
    const focusPos = focusX + "% " + focusY + "%";
    const fg = (
      <OffthreadVideo src={src} muted startFrom={startFrame} endAt={endFrame} playbackRate={mediaSpeed} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: fit, objectPosition: focusPos, filter: presetFilter || undefined, transform: mediaTransform }} />
    );
    const wrapped = <Loop durationInFrames={loopFrames}>{fg}</Loop>;
    if (fit !== "contain") return wrapped;
    return (
      <>
        <Loop durationInFrames={loopFrames}>
          <OffthreadVideo src={src} muted startFrom={startFrame} endAt={endFrame} playbackRate={mediaSpeed} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", objectPosition: focusPos, filter: "blur(28px) brightness(0.65) saturate(1.2)", transform: mediaTransform + " scale(1.15)" }} />
        </Loop>
        {wrapped}
      </>
    );
  }
  // A dead image URL must never abort the whole render: degrade to a
  // tinted placeholder tile instead of throwing on load failure.
  if (imgFailed) {
    return <div style={{ width: "100%", height: "100%", background: "linear-gradient(135deg, #334155, #64748b)", display: "grid", placeItems: "center", color: "#ffffff", fontSize: 44, fontWeight: 900 }}>{scene.title.trim().charAt(0).toUpperCase()}</div>;
  }
  // Animated GIFs must use Remotion's Gif (frame-synced); a plain Img
  // would freeze on the first, often dark, frame. Contain-fit gets a
  // blurred enlarged backdrop copy (CapCut/VN-style fill) instead of bars.
  const focusPos = focusX + "% " + focusY + "%";
  const fgStyle: React.CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: fit, objectPosition: focusPos, filter: presetFilter || undefined, transform: mediaTransform };
  const bgStyle: React.CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", objectPosition: focusPos, filter: "blur(28px) brightness(0.65) saturate(1.2)", transform: mediaTransform + " scale(1.15)" };
  const isGif = /\.gif(\?.*)?$/i.test(src);
  const foreground = isGif
    ? <Gif src={src} onError={() => setImgFailed(true)} style={fgStyle} />
    : <Img src={src} onError={() => setImgFailed(true)} style={fgStyle} />;
  if (fit !== "contain") return foreground;
  const backdrop = isGif
    ? <Gif src={src} onError={() => setImgFailed(true)} style={bgStyle} />
    : <Img src={src} onError={() => setImgFailed(true)} style={bgStyle} />;
  return (<>{backdrop}{foreground}</>);
};

const TermImage: React.FC<{ src: string; term: string; accent: string; height: number }> = ({ src, term, accent, height }) => {
  const [failed, setFailed] = useState(false);
  const resolved = resolveRemotionSrc(src);
  if (failed || !resolved) {
    return <div style={{ height, display: "grid", placeItems: "center", background: `${accent}26`, color: accent, fontSize: 46, fontWeight: 900 }}>{term.trim().charAt(0).toUpperCase()}</div>;
  }
  return <Img src={resolved} onError={() => setFailed(true)} style={{ width: "100%", height, objectFit: "cover", display: "block" }} />;
};

const darkenHex = (hex: string, factor = 0.68) => {
  const m = hex.replace("#", "");
  if (m.length !== 6) return hex;
  const n = parseInt(m, 16);
  const r = Math.round(((n >> 16) & 255) * factor);
  const g = Math.round(((n >> 8) & 255) * factor);
  const b = Math.round((n & 255) * factor);
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
};

const HighlightedText: React.FC<{ text: string; title: string; accent: string }> = ({ text, title, accent }) => {
  const keywords = new Set(title.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, " ").split(/\s+/).filter((w) => w.length >= 4));
  if (!keywords.size) return <>{text}</>;
  return (
    <>
      {text.split(/(\s+)/).map((part, i) =>
        keywords.has(part.trim().toLowerCase().replace(/[^\p{L}\p{N}-]/gu, ""))
          ? <span key={i} style={{ color: accent, fontWeight: 800 }}>{part}</span>
          : <span key={i}>{part}</span>
      )}
    </>
  );
};

const KineticTitle: React.FC<{ text: string; frame: number; accent: string }> = ({ text, frame, accent }) => {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  const keyIndex = words.reduce((best, word, i) => (word.length > words[best].length ? i : best), 0);
  const textHasArabic = hasArabic(text);
  // Typewriter only for LTR: slicing Arabic by char breaks letter shaping
  // mid-animation, so Arabic titles use the word-rise path below instead.
  if (words.length <= 3 && !textHasArabic) {
    const visibleCount = Math.max(0, Math.min(text.length, Math.floor(frame / 2)));
    const caretOn = Math.floor(frame / 15) % 2 === 0;
    return (
      <>
        <span>{text.slice(0, visibleCount)}</span>
        <span style={{ color: accent, opacity: caretOn ? 1 : 0.15 }}>▍</span>
      </>
    );
  }
  // Mixed-direction titles (e.g. Arabic headline with an English phrase):
  // per-word inline-block boxes reverse multi-word Latin runs under bidi.
  // Animate same-direction runs as single boxes; keep words inline inside
  // a run so the bidi algorithm orders them correctly.
  const mixedDirection = textHasArabic && /[A-Za-z]/.test(text);
  if (mixedDirection) {
    const runs: Array<{ dir: "rtl" | "ltr"; wordIndexes: number[] }> = [];
    words.forEach((word, i) => {
      const dir = hasArabic(word) ? "rtl" : "ltr";
      const last = runs[runs.length - 1];
      if (last && last.dir === dir) last.wordIndexes.push(i);
      else runs.push({ dir, wordIndexes: [i] });
    });
    return (
      <>
        {runs.map((run, runIndex) => {
          const prog = interpolate(frame, [runIndex * 5, runIndex * 5 + 13], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
          return (
            <span
              key={runIndex}
              style={{
                display: "inline-block",
                opacity: prog,
                transform: `translateY(${(1 - prog) * 16}px) scale(${0.94 + 0.06 * prog})`,
                marginInlineEnd: runIndex < runs.length - 1 ? "0.28em" : undefined
              }}
            >
              {run.wordIndexes.map((wi, j) => (
                <React.Fragment key={wi}>
                  {j > 0 ? " " : null}
                  <span style={{ color: wi === keyIndex ? accent : undefined }}>{words[wi]}</span>
                </React.Fragment>
              ))}
            </span>
          );
        })}
      </>
    );
  }
  return (
    <>
      {words.map((word, i) => {
        const prog = interpolate(frame, [i * 5, i * 5 + 13], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
        return (
          <span
            key={i}
            style={{
              display: "inline-block",
              opacity: prog,
              transform: `translateY(${(1 - prog) * 16}px) scale(${0.94 + 0.06 * prog})`,
              color: i === keyIndex && words.length > 1 ? accent : undefined,
              marginInlineEnd: i < words.length - 1 ? "0.28em" : undefined
            }}
          >
            {word}
          </span>
        );
      })}
    </>
  );
};

type DiagramBlockProps = {
  scene: VideoScene;
  accent: string;
  rtl: boolean;
  portrait: boolean;
  frame: number;
  activeStep: number;
  lightBg?: boolean;
  cues?: ResolvedCue[];
  frameMs?: number;
  stepStartsMs?: number[];
};

const DiagramBlock: React.FC<DiagramBlockProps> = ({ scene, accent, rtl, portrait, frame, activeStep, lightBg, cues = [], frameMs = 0, stepStartsMs }) => {
  const mode = scene.diagramType ?? "flowchart";
  const itemCap = mode === "table" || mode === "quiz" ? 7 : mode === "chart" || mode === "vocabulary" || mode === "waveform" ? 6 : mode === "pyramid" || mode === "steps" ? 5 : 4;
  const items = scene.bullets.slice(0, itemCap);
  const baseStepDelay = Math.max(8, Math.floor(scene.durationInFrames / Math.max(1, items.length + 1)));

  const itemAnim = (i: number, opts?: { applyCue?: boolean }) => {
    // Single clock: when the scene carries spoken-word step timings, items
    // reveal exactly when the narration reaches them. The old per-mode frame
    // stagger (and the vocabulary 10-frame cap) disagreed with that clock.
    const spokenStartMs = stepStartsMs?.[i];
    const start =
      spokenStartMs !== undefined && Number.isFinite(spokenStartMs)
        ? Math.min(scene.durationInFrames - 1, Math.max(0, (spokenStartMs / 1000) * 30))
        : Math.min(scene.durationInFrames - 10, i * baseStepDelay);
    const prog = interpolate(frame, [start, start + 14], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
    const cue = opts?.applyCue === false ? { opacity: 1, scale: 1, highlight: 0 } : evaluateCues(cues, frameMs, [`bullet:${i}`], items[i]);
    return {
      opacity: prog * cue.opacity,
      transform: `translateY(${(1 - prog) * 18}px) scale(${(i === activeStep ? 1.03 : 1) * cue.scale})`,
      boxShadow: cue.highlight > 0
        ? `0 0 0 4px ${accent}88, 0 0 26px ${accent}66`
        : lightBg ? (i === activeStep ? "6px 6px 0 rgba(28,36,48,.9)" : "4px 4px 0 rgba(28,36,48,.45)") : i === activeStep ? `0 0 28px ${accent}44` : undefined
    };
  };

  if (mode === "comparison") {
    const half = Math.max(1, Math.ceil(items.length / 2));
    const columns = [
      { label: "A", values: items.slice(0, half), offset: 0 },
      { label: "B", values: items.slice(half), offset: half }
    ].filter((column) => column.values.length);
    return (
      <div style={{ position: "relative", zIndex: 2, display: "grid", gridTemplateColumns: portrait ? "1fr" : "1fr 1fr", gap: 18, marginTop: 30 }}>
        {columns.map((column) => (
          <div
            key={column.label}
            style={{
              border: `2px solid ${column.values.some((_, i) => column.offset + i === activeStep) ? accent : accent + "66"}`,
              borderRadius: 18,
              background: "rgba(255,255,255,0.07)",
              padding: 20
            }}
          >
            <div style={{ color: accent, fontSize: 22, fontWeight: 800, marginBottom: 12 }}>{column.label}</div>
            <div style={{ display: "grid", gap: 10 }}>
              {column.values.map((value, i) => {
                const globalIndex = column.offset + i;
                return (
                  <div
                    key={`${globalIndex}-${value.slice(0, 24)}`}
                    style={{
                      background: globalIndex === activeStep ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.05)",
                      borderRadius: 12,
                      padding: "12px 14px",
                      fontSize: portrait ? 23 : 25,
                      fontWeight: 600,
                      lineHeight: 1.35,
                      ...itemAnim(globalIndex)
                    }}
                  >
                    {value}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (mode === "timeline") {
    const parseEntry = (item: string) => {
      const match = /^([^:—–-]{1,32})\s*[:—–-]\s*(.+)$/.exec(item.trim());
      return match && match[2].trim().length >= 2
        ? { label: match[1].trim(), text: match[2].trim() }
        : { label: `#${items.indexOf(item) + 1}`, text: item };
    };
    if (!portrait) {
      return (
        <div style={{ position: "relative", zIndex: 2, marginTop: 54 }}>
          <div style={{ position: "absolute", top: 11, left: "8%", right: "8%", height: 4, borderRadius: 4, background: accent + "88" }} />
          <div style={{ display: "flex", gap: 16 }}>
            {items.map((item, i) => {
              const entry = parseEntry(item);
              const isActive = i === activeStep;
              return (
                <div key={`${i}-${item.slice(0, 24)}`} style={{ flex: 1, position: "relative", textAlign: "center", ...itemAnim(i) }}>
                  <div style={{ position: "absolute", top: 2, left: "50%", transform: "translateX(-50%)", width: 26, height: 26, borderRadius: "50%", background: isActive ? accent : "#102342", border: `4px solid ${accent}` }} />
                  <div style={{ marginTop: 44, background: isActive ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.07)", border: isActive ? `1px solid ${accent}` : "1px solid transparent", borderRadius: 14, padding: "14px 12px", minHeight: 118 }}>
                    <div style={{ color: accent, fontWeight: 800, fontSize: 19, marginBottom: 6 }}>{entry.label}</div>
                    <div style={{ fontSize: 23, fontWeight: 600, lineHeight: 1.35 }}>{entry.text}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      );
    }
    return (
      <div style={{ position: "relative", zIndex: 2, display: "grid", gap: 14, marginTop: 28, borderInlineStart: `4px solid ${accent}`, paddingInlineStart: 22 }}>
        {items.map((item, i) => {
          const entry = parseEntry(item);
          return (
            <div
              key={`${i}-${item.slice(0, 24)}`}
              style={{
                background: i === activeStep ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.07)",
                border: i === activeStep ? `1px solid ${accent}` : "1px solid transparent",
                borderRadius: 14,
                padding: "14px 18px",
                ...itemAnim(i)
              }}
            >
              <span style={{ color: accent, fontWeight: 800, fontSize: 18, marginInlineEnd: 10 }}>{entry.label}</span>
              <span style={{ fontSize: 24, fontWeight: 600 }}>{entry.text}</span>
            </div>
          );
        })}
      </div>
    );
  }

  if (mode === "cards") {
    return (
      <div style={{ position: "relative", zIndex: 2, display: "grid", gridTemplateColumns: portrait ? "1fr" : "repeat(2, 1fr)", gap: 16, marginTop: 28 }}>
        {items.map((item, i) => (
          <div
            key={`${i}-${item.slice(0, 24)}`}
            style={{
              border: lightBg ? "3px solid #1c2430" : `2px solid ${i === activeStep ? accent : accent + "55"}`,
              borderRadius: 16,
              // Dark card fills are only readable with light ink on dark themes;
              // on paper/light/board the inherited ink is dark, so use light fills.
              background: lightBg
                ? (i === activeStep ? "#ffffff" : "rgba(255,255,255,0.72)")
                : i === activeStep ? "rgba(22,38,72,0.75)" : "rgba(15,23,42,0.45)",
              padding: 18,
              fontSize: portrait ? 23 : 25,
              fontWeight: 600,
              ...itemAnim(i)
            }}
          >
            <div style={{ color: accent, fontSize: 16, fontWeight: 800, marginBottom: 6 }}>KEY CARD {i + 1}</div>
            {item}
          </div>
        ))}
      </div>
    );
  }

  if (mode === "concept-map") {
    const half = Math.max(1, Math.ceil(items.length / 2));
    const left = items.slice(0, half);
    const right = items.slice(half);
    const satellite = (value: string, globalIndex: number) => (
      <div
        key={`${globalIndex}-${value.slice(0, 24)}`}
        style={{
          border: `2px solid ${globalIndex === activeStep ? accent : accent + "66"}`,
          borderRadius: 16,
          background: globalIndex === activeStep ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.07)",
          padding: "14px 16px",
          fontSize: portrait ? 23 : 25,
          fontWeight: 600,
          lineHeight: 1.35,
          ...itemAnim(globalIndex)
        }}
      >
        {value}
      </div>
    );
    const center = (
      <div
        style={{
          border: `3px solid ${accent}`,
          borderRadius: 20,
          background: "rgba(255,255,255,0.14)",
          boxShadow: `0 0 34px ${accent}33`,
          padding: "22px 20px",
          textAlign: "center",
          flex: portrait ? undefined : 0.9
        }}
      >
        <div style={{ fontSize: portrait ? 25 : 29, fontWeight: 800, lineHeight: 1.35 }}>{scene.subtitle || scene.title}</div>
      </div>
    );
    if (portrait) {
      return (
        <div style={{ position: "relative", zIndex: 2, display: "grid", gap: 16, marginTop: 30 }}>
          {center}
          <div style={{ display: "grid", gap: 12 }}>{items.map((value, i) => satellite(value, i))}</div>
        </div>
      );
    }
    return (
      <div style={{ position: "relative", zIndex: 2, display: "flex", alignItems: "center", gap: 16, marginTop: 34 }}>
        <div style={{ flex: 1, display: "grid", gap: 12 }}>{left.map((value, i) => satellite(value, i))}</div>
        <div style={{ color: accent, fontSize: 36 }}>{rtl ? "←" : "→"}</div>
        {center}
        <div style={{ color: accent, fontSize: 36 }}>{rtl ? "←" : "→"}</div>
        <div style={{ flex: 1, display: "grid", gap: 12 }}>{right.map((value, i) => satellite(value, half + i))}</div>
      </div>
    );
  }

  if (mode === "table") {
    const rows = scene.bullets.slice(0, 7).map((item) => item.split("|").map((cell) => cell.trim()));
    const cols = Math.max(1, ...rows.map((row) => row.length));
    // Row 0 is a header only when it looks like labels (no numeric cells) and
    // there are enough rows; otherwise it is a data row like any other.
    const hasHeaderRow =
      rows.length >= 3 &&
      rows[0].every((cell) => cell.length > 0) &&
      !rows[0].some((cell) => /(?:^|[^\d])(-?\d[\d\s.,]*)\s*(?:%|$)/.test(cell));
    return (
      <div style={{ position: "relative", zIndex: 2, marginTop: 30, border: `2px solid ${accent}88`, borderRadius: 16, overflow: "hidden" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <tbody>
            {rows.map((row, rowIndex) => {
              const rowCue = evaluateCues(cues, frameMs, [`bullet:${rowIndex}`], row.filter(Boolean).join(" "));
              return (
                <tr key={`${rowIndex}-${row[0]?.slice(0, 16) ?? ""}`} style={{ opacity: rowCue.opacity, transform: rowCue.scale !== 1 ? `scale(${rowCue.scale})` : undefined }}>
                  {Array.from({ length: cols }).map((_, colIndex) => (
                    <td
                      key={colIndex}
                      style={{
                        padding: "14px 16px",
                        borderBottom: rowIndex < rows.length - 1 ? `1px solid ${accent}44` : undefined,
                        borderInlineEnd: colIndex < cols - 1 ? `1px solid ${accent}44` : undefined,
                        background: rowCue.highlight > 0
                          ? withAlpha(accent, 0.2 + 0.25 * rowCue.highlight)
                          : rowIndex === activeStep
                            ? accent + "55"
                            : hasHeaderRow && rowIndex === 0 ? accent + "33" : rowIndex % 2 ? "rgba(255,255,255,0.09)" : "rgba(255,255,255,0.04)",
                        fontSize: portrait ? 20 : 23,
                        fontWeight: rowIndex === activeStep || (hasHeaderRow && rowIndex === 0) ? 800 : 600,
                        lineHeight: 1.4
                      }}
                    >
                      {row[colIndex] ?? ""}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  if (mode === "chart") {
    // Parse numbers locale-tolerantly: strip thousands separators (spaces,
    // commas between digit groups), accept Arabic-Indic digits, and keep the
    // sign in the width (drawn as a diverging bar). Unparseable rows render
    // label-only — never invented values.
    const parseChartNumber = (raw: string): number | null => {
      const arabicIndic = raw.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
      const compact = arabicIndic.replace(/(\d)[\s\u00A0](?=\d{3}\b)/g, "$1").replace(/(\d),(?=\d{3}(\D|$))/g, "$1");
      const normalized = compact.replace(",", ".");
      const value = Number(normalized);
      return Number.isFinite(value) ? value : null;
    };
    const data = scene.bullets.slice(0, 6).map((item) => {
      const match = /^(.+?)[:=]\s*(-?[٠-٩\d]+(?:[.,][٠-٩\d]+)?)\s*(.*)$/.exec(item.trim());
      const parsed = match ? parseChartNumber(match[2]) : null;
      if (match && parsed !== null) {
        return { label: match[1].trim(), value: parsed, raw: match[2], unit: match[3]?.trim() ?? "" };
      }
      return { label: item, value: null as number | null, raw: "", unit: "" };
    });
    const maxAbs = Math.max(1, ...data.map((entry) => Math.abs(entry.value ?? 0)));
    const chartProgress = (i: number) => {
      const spokenStartMs = stepStartsMs?.[i];
      const start = spokenStartMs !== undefined && Number.isFinite(spokenStartMs)
        ? Math.min(scene.durationInFrames - 1, Math.max(0, (spokenStartMs / 1000) * 30))
        : Math.min(scene.durationInFrames - 10, i * baseStepDelay);
      return interpolate(frame, [start, start + 16], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
    };
    return (
      <div style={{ position: "relative", zIndex: 2, display: "grid", gap: 16, marginTop: 32 }}>
        {data.map((entry, i) => (
          <div key={`${i}-${entry.label.slice(0, 24)}`} style={{ display: "flex", flexDirection: portrait ? "column" : "row", alignItems: portrait ? "stretch" : "center", gap: portrait ? 6 : 14, ...itemAnim(i) }}>
            <div style={{ width: portrait ? undefined : 230, flexShrink: 0, fontSize: portrait ? 22 : 24, fontWeight: 700, lineHeight: 1.3 }}>{entry.label}</div>
            {entry.value === null ? (
              <div style={{ flex: 1, fontSize: portrait ? 20 : 22, opacity: 0.75 }}>{entry.label}</div>
            ) : (
              <>
                <div style={{ flex: 1, height: 30, borderRadius: 999, background: lightBg ? "rgba(28,36,48,0.12)" : "rgba(255,255,255,0.10)", overflow: "hidden", display: "flex", justifyContent: entry.value < 0 ? "flex-end" : "flex-start" }}>
                  <div style={{ width: `${Math.max(2, (Math.abs(entry.value) / maxAbs) * 100 * chartProgress(i))}%`, height: "100%", borderRadius: 999, background: i === activeStep ? accent : accent + "bb" }} />
                </div>
                <div style={{ minWidth: portrait ? undefined : 96, textAlign: portrait ? "left" : "right", color: accent, fontSize: portrait ? 22 : 25, fontWeight: 800 }}>{chartProgress(i) >= 0.999 ? entry.raw : String(Math.round(entry.value * chartProgress(i)))}{entry.unit ? ` ${entry.unit}` : ""}</div>
              </>
            )}
          </div>
        ))}
      </div>
    );
  }



  if (mode === "waveform") {
    const bars = 36;
    const totalFrames = Math.max(1, scene.durationInFrames);
    const played = Math.min(1, frame / totalFrames);
    const pseudo = (i: number) => {
      const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
      return x - Math.floor(x);
    };
    return (
      <div style={{ position: "relative", zIndex: 2, marginTop: 40, width: "100%" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 5, height: portrait ? 150 : 190 }}>
          {Array.from({ length: bars }).map((_, i) => {
            const peaks = scene.audioPeaks && scene.audioPeaks.length ? scene.audioPeaks : null;
            const p = peaks ? (peaks[Math.floor((i / bars) * peaks.length)] ?? 0) : pseudo(i);
            const reveal = interpolate(frame, [i * 2, i * 2 + 14], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
            const wave = 0.72 + 0.28 * Math.sin(frame / 5 + i * 0.7);
            const h = Math.max(6, (18 + p * 82) * reveal * wave);
            const isActive = played * bars >= i && played * bars < i + 1;
            return <div key={i} style={{ flex: 1, height: h + "%", minHeight: 6, borderRadius: 99, background: isActive ? accent : accent + "bb", opacity: 0.55 + 0.45 * reveal }} />;
          })}
        </div>
        {items.length ? (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center", marginTop: 22 }}>
            {items.map((label, i) => (
              <span key={i} style={{ borderRadius: 999, border: "2px solid " + (i === activeStep ? accent : accent + "66"), background: i === activeStep ? accent + "33" : "rgba(255,255,255,0.06)", padding: "6px 14px", fontSize: Math.round((portrait ? 19 : 21) * textFitScale(label, 30, 60)), fontWeight: 700 }}>{label}</span>
            ))}
          </div>
        ) : null}
      </div>
    );
  }

  if (mode === "pyramid") {
    const levels = items.slice(0, 5);
    return (
      <div style={{ position: "relative", zIndex: 2, display: "flex", flexDirection: "column", alignItems: "center", gap: 10, marginTop: 34, width: "100%" }}>
        {levels.map((label, i) => {
          const t = levels.length > 1 ? i / (levels.length - 1) : 0;
          const widthPct = 38 + t * 60;
          const active = i === activeStep;
          return (
            <div
              key={i + "-" + label.slice(0, 24)}
              style={{
                width: widthPct + "%",
                textAlign: "center",
                borderRadius: 12,
                border: "2px solid " + (active ? accent : accent + "88"),
                background: active ? accent + "55" : i % 2 ? accent + "2e" : accent + "40",
                padding: "14px 18px",
                ...itemAnim(i)
              }}
            >
              <span style={{ fontSize: Math.round((portrait ? 21 : 24) * textFitScale(label, 26, 52)), fontWeight: 800, lineHeight: 1.3 }}>{label}</span>
            </div>
          );
        })}
      </div>
    );
  }

  if (mode === "steps") {
    const steps = items.slice(0, 5);
    return (
      <div style={{ position: "relative", zIndex: 2, width: "100%", marginTop: 36 }}>
        <div style={portrait ? { position: "absolute", top: 24, bottom: 24, insetInlineStart: 27, width: 3, background: accent + "55", borderRadius: 99 } : { position: "absolute", top: 27, left: "7%", right: "7%", height: 3, background: accent + "55", borderRadius: 99 }} />
        <div style={{ display: "flex", flexDirection: portrait ? "column" : "row", gap: portrait ? 18 : 10, position: "relative" }}>
          {steps.map((label, i) => {
            const active = i === activeStep;
            return (
              <div key={i + "-" + label.slice(0, 24)} style={{ flex: 1, display: "flex", flexDirection: portrait ? "row" : "column", alignItems: "center", gap: portrait ? 14 : 0, textAlign: "center", ...itemAnim(i) }}>
                <div style={{ width: 54, height: 54, flexShrink: 0, borderRadius: "50%", background: active ? accent : accent + "44", color: active ? "#0b1730" : accent, border: "2px solid " + accent, display: "grid", placeItems: "center", fontSize: 24, fontWeight: 900, position: "relative", zIndex: 1 }}>{i + 1}</div>
                <div style={{ flex: 1, marginTop: portrait ? 0 : 12, borderRadius: 14, border: "2px solid " + (active ? accent : accent + "66"), background: active ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.07)", padding: "12px 14px", fontSize: Math.round((portrait ? 21 : 23) * textFitScale(label, 30, 60)), fontWeight: 700, lineHeight: 1.35, textAlign: portrait ? "start" : "center" }}>{label}</div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (mode === "hierarchy") {
    const rows = items.map((item) => {
      const pathParts = item.split(/\s*(?:\/|>)\s*/).map((part) => part.trim()).filter(Boolean);
      const leadingSpaces = /^\s+/.exec(item)?.[0].length ?? 0;
      const depth = pathParts.length > 1 ? pathParts.length - 1 : Math.min(4, Math.floor(leadingSpaces / 2));
      return {
        label: pathParts[pathParts.length - 1] || item,
        trail: pathParts.slice(0, -1),
        depth
      };
    });
    return (
      <div style={{ position: "relative", zIndex: 2, display: "grid", gap: 12, marginTop: 30, maxWidth: portrait ? "100%" : "88%" }}>
        {rows.map((row, i) => (
          <div
            key={`${i}-${row.label.slice(0, 24)}`}
            style={{
              marginInlineStart: row.depth * 42,
              display: "flex",
              alignItems: "center",
              gap: 12,
              border: `2px solid ${i === activeStep ? accent : accent + "66"}`,
              borderRadius: 14,
              background: i === activeStep ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.07)",
              padding: "13px 16px",
              ...itemAnim(i)
            }}
          >
            {row.depth > 0 ? <span style={{ color: accent, fontSize: 20, flexShrink: 0 }}>{"└──".repeat(1)}</span> : null}
            <span style={{ color: accent, fontSize: 14, fontWeight: 800, border: `1px solid ${accent}`, borderRadius: 999, padding: "2px 8px", flexShrink: 0 }}>L{row.depth + 1}</span>
            <span style={{ fontSize: portrait ? 23 : 25, fontWeight: 700, lineHeight: 1.35 }}>{row.label}</span>
            {row.trail.length ? <span style={{ marginInlineStart: "auto", fontSize: 17, opacity: 0.75 }}>{row.trail.join(rtl ? " ‹ " : " › ")}</span> : null}
          </div>
        ))}
      </div>
    );
  }

  if (mode === "venn") {
    const sets = items.slice(0, 3);
    const two = sets.length <= 2;
    const circleSize = two ? "46%" : "42%";
    const circles = two
      ? [
          { label: sets[0] ?? "", left: "4%", top: "8%" },
          { label: sets[1] ?? "", left: "38%", top: "8%" }
        ]
      : [
          { label: sets[0] ?? "", left: "4%", top: "2%" },
          { label: sets[1] ?? "", left: "40%", top: "2%" },
          { label: sets[2] ?? "", left: "22%", top: "38%" }
        ];
    const shared = scene.subtitle || scene.title || "";
    return (
      <div style={{ position: "relative", zIndex: 2, width: "100%", height: portrait ? 360 : 420, marginTop: 34 }}>
        {circles.map((circle, i) => (
          <div
            key={`${i}-${circle.label.slice(0, 20)}`}
            style={{
              position: "absolute",
              left: circle.left,
              top: circle.top,
              width: circleSize,
              aspectRatio: "1",
              borderRadius: "50%",
              background: `${accent}33`,
              border: `3px solid ${accent}99`,
              boxSizing: "border-box",
              display: "flex",
              alignItems: "flex-start",
              justifyContent: i === 0 ? "flex-start" : "flex-end",
              padding: 24,
              ...itemAnim(i)
            }}
          >
            <span style={{ maxWidth: "62%", textAlign: i === 0 ? "start" : "end", fontSize: portrait ? 22 : 24, fontWeight: 800, lineHeight: 1.3 }}>{circle.label}</span>
          </div>
        ))}
        {shared ? (
          <div style={{ position: "absolute", left: "50%", top: two ? "46%" : "50%", transform: "translate(-50%, -50%)", width: "32%", textAlign: "center", fontSize: portrait ? 20 : 22, fontWeight: 700, lineHeight: 1.35 }}>
            {shared}
          </div>
        ) : null}
        <div style={{ position: "absolute", left: "50%", bottom: 0, transform: "translateX(-50%)", color: accent, fontSize: 17, fontWeight: 800, letterSpacing: 1 }}>SHARED SETS</div>
      </div>
    );
  }

  if (mode === "matrix") {
    const cells = items.slice(0, 4);
    return (
      <div style={{ position: "relative", zIndex: 2, width: "100%", marginTop: 30 }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              style={{
                minHeight: portrait ? 110 : 150,
                border: `2px solid ${i === activeStep ? accent : accent + "66"}`,
                borderRadius: 16,
                background: i === activeStep ? "rgba(255,255,255,0.15)" : "rgba(255,255,255,0.06)",
                padding: 16,
                display: "grid",
                alignContent: "center",
                gap: 6,
                ...itemAnim(i)
              }}
            >
              <span style={{ color: accent, fontSize: 15, fontWeight: 800, letterSpacing: 1 }}>Q{i + 1}</span>
              <span style={{ fontSize: portrait ? 21 : 23, fontWeight: 600, lineHeight: 1.35 }}>{cells[i] ?? "—"}</span>
            </div>
          ))}
        </div>
        {scene.subtitle ? <div style={{ marginTop: 12, textAlign: "center", fontSize: 18, opacity: 0.8 }}>{scene.subtitle}</div> : null}
      </div>
    );
  }

  if (mode === "vocabulary") {
    // Term cards: every entry carries its own picture (stock/generated),
    // falling back to a big initial tile when no image was attached.
    const parsedTerms: VocabTerm[] = (scene.terms?.length ? scene.terms : items.map((b): VocabTerm => {
      const match = /^([^:=—]{1,60})\s*[:=—]\s*(.*)$/.exec(b.trim());
      return match ? { term: match[1].trim(), meaning: match[2].trim() || undefined } : { term: b.trim() };
    })).slice(0, 6);
    return (
      <div style={{ position: "relative", zIndex: 2, display: "grid", gridTemplateColumns: portrait ? "1fr 1fr" : "repeat(3, 1fr)", gap: 14, marginTop: 28 }}>
        {parsedTerms.map((t, i) => {
          // Apply the term cue exactly once: itemAnim skips its bullet cue
          // here so fade_in/zoom cannot square/double (old double-apply hid
          // cards whose cue had not started yet).
          const anim = itemAnim(i, { applyCue: false });
          const termCue = evaluateCues(cues, frameMs, [`term:${i}`, `bullet:${i}`], t.term);
          return (
            <div
              key={`${i}-${t.term.slice(0, 24)}`}
              style={{
                position: "relative",
                border: lightBg ? "3px solid #1c2430" : `2px solid ${termCue.highlight > 0 ? accent : i === activeStep ? accent : accent + "66"}`,
                borderRadius: 18,
                background: lightBg ? "#ffffff" : "rgba(255,255,255,0.08)",
                overflow: "hidden",
                ...anim,
                opacity: anim.opacity * termCue.opacity,
                transform: `${anim.transform} scale(${termCue.scale})`,
                ...(termCue.highlight > 0
                  ? { boxShadow: `0 0 0 4px ${accent}88, 0 0 28px ${accent}66` }
                  : {})
              }}
            >
              {t.imageUrl ? (
                <TermImage src={t.imageUrl} term={t.term} accent={accent} height={portrait ? 118 : 96} />
              ) : (
                <div style={{ height: portrait ? 118 : 96, display: "grid", placeItems: "center", background: `${accent}26`, color: accent, fontSize: 46, fontWeight: 900 }}>{t.term.trim().charAt(0).toUpperCase()}</div>
              )}
              <div style={{ padding: "10px 14px 14px" }}>
                <div style={{ fontSize: portrait ? 24 : 26, fontWeight: 800, lineHeight: 1.25 }}>{t.term}</div>
                {t.meaning ? <div style={{ fontSize: portrait ? 19 : 21, opacity: 0.85, marginTop: 4, lineHeight: 1.4 }}>{t.meaning}</div> : null}
              </div>
              {termCue.highlight > 0 ? (
                <div style={{ position: "absolute", inset: 0, borderRadius: 16, background: withAlpha(accent, 0.14 * termCue.highlight), pointerEvents: "none" }} />
              ) : null}
              <CueExtras state={termCue} accent={accent} rtl={rtl} inset />
            </div>
          );
        })}
      </div>
    );
  }

  if (mode === "quiz") {
    // Bullets convention: [question, option, option, ..., "Answer: <correct> — explanation"].
    // Options prefixed with ✓ (or "Correct") render as the correct choice.
    const question = items[0] ?? scene.subtitle ?? scene.title;
    const rest = items.slice(1);
    const answerIdx = rest.findIndex((b) => /^(answer|correct answer|explanation)\b|الإجابة/i.test(b.trim()));
    const options = answerIdx >= 0 ? rest.slice(0, answerIdx) : rest;
    const explanation = answerIdx >= 0 ? rest[answerIdx].replace(/^(answer|correct answer|explanation|الإجابة|الجواب|الإجابة الصحيحة)\s*[:\-—]\s*/i, "").trim() : undefined;
    // Match the correct option by text: the planner writes "Answer: <option text>",
    // and only marks options with ✓ when instructed. Normalize both sides.
    const normalizeForMatch = (value: string) =>
      value
        .toLowerCase()
        .replace(/^[✓✔]\s*/, "")
        .replace(/^correct[:\s]*/i, "")
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim();
    const correctText = (() => {
      if (answerIdx < 0) return "";
      const answerBullet = rest[answerIdx].trim();
      const afterPrefix = answerBullet.replace(/^(answer|correct answer|explanation|الإجابة|الجواب|الإجابة الصحيحة)\s*[:\-—]?\s*/i, "").trim();
      return normalizeForMatch(afterPrefix.split(/[—–]/)[0] ?? afterPrefix);
    })();
    const isCorrect = (option: string) => {
      const trimmed = option.trim();
      if (/^[✓✔]\s/.test(trimmed) || /^correct[:\s]/i.test(trimmed)) return true;
      if (!correctText) return false;
      const cleaned = normalizeForMatch(trimmed);
      return cleaned === correctText || cleaned.startsWith(correctText) || correctText.startsWith(cleaned);
    };
    const cleanOption = (option: string) => option.replace(/^[✓✔]\s*/, "").trim();
    return (
      <div style={{ position: "relative", zIndex: 2, marginTop: 28, display: "grid", gap: 14 }}>
        <div style={{ border: lightBg ? "3px solid #1c2430" : `2px solid ${accent}`, borderRadius: 18, background: lightBg ? "#ffffff" : "rgba(255,255,255,0.10)", padding: "18px 20px", fontSize: portrait ? 26 : 28, fontWeight: 800, lineHeight: 1.35, ...itemAnim(0) }}>{question}</div>
        <div style={{ display: "grid", gridTemplateColumns: portrait ? "1fr" : "1fr 1fr", gap: 12 }}>
          {options.map((option, i) => {
            const correct = isCorrect(option);
            return (
              <div
                key={`${i}-${option.slice(0, 24)}`}
                style={{
                  position: "relative",
                  border: lightBg ? "3px solid #1c2430" : `2px solid ${correct ? "#22c55e" : accent + "66"}`,
                  borderRadius: 16,
                  background: lightBg ? (correct ? "#dcfce7" : "#ffffff") : correct ? "rgba(34,197,94,0.18)" : "rgba(255,255,255,0.07)",
                  padding: "14px 16px",
                  fontSize: portrait ? 22 : 24,
                  fontWeight: 700,
                  ...itemAnim(i + 1)
                }}
              >
                <span style={{ color: accent, fontWeight: 800, marginInlineEnd: 8 }}>{String.fromCharCode(65 + i)}.</span>
                {cleanOption(option)}
                {correct ? <span style={{ position: "absolute", top: -10, insetInlineEnd: -10, width: 28, height: 28, borderRadius: "50%", background: "#22c55e", color: "#ffffff", display: "grid", placeItems: "center", fontSize: 16, fontWeight: 900, border: lightBg ? "2px solid #1c2430" : undefined }}>✓</span> : null}
              </div>
            );
          })}
        </div>
        {explanation ? (
          <div style={{ border: lightBg ? "3px solid #1c2430" : `2px solid ${accent}66`, borderRadius: 16, background: lightBg ? "#fffbeb" : "rgba(255,255,255,0.08)", padding: "14px 18px", fontSize: portrait ? 22 : 24, fontWeight: 600, lineHeight: 1.4, ...itemAnim(options.length + 1) }}>
            <span style={{ color: accent, fontWeight: 800 }}>Answer: </span>{explanation}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div style={{ position: "relative", zIndex: 2, display: "flex", flexDirection: portrait ? "column" : "row", alignItems: "center", gap: 16, marginTop: 34 }}>
      {items.map((item, i, arr) => (
        <React.Fragment key={`${i}-${item.slice(0, 24)}`}>
          <div
            style={{
              flex: 1,
              width: portrait ? "100%" : undefined,
              minHeight: portrait ? 86 : 118,
              border: lightBg ? "3px solid #1c2430" : `2px solid ${i === activeStep ? accent : accent + "66"}`,
              borderRadius: 20,
              background: lightBg ? (i === activeStep ? "#ffffff" : "rgba(255,255,255,0.72)") : i === activeStep ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.07)",
              display: "grid",
              placeItems: "center",
              padding: 16,
              textAlign: "center",
              fontSize: portrait ? 23 : 25,
              fontWeight: 700,
              ...itemAnim(i)
            }}
          >
            <span style={{ color: accent, fontSize: 17, display: "block" }}>{i + 1}</span>
            {item}
          </div>
          {i < arr.length - 1 ? <div style={{ color: accent, fontSize: 34 }}>{portrait ? "↓" : rtl ? "←" : "→"}</div> : null}
        </React.Fragment>
      ))}
    </div>
  );
};

const SceneVisual: React.FC<{ scene: VideoScene; index: number; totalScenes: number }> = ({ scene, index, totalScenes }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const portrait = height > width;
  const transitionProgress = interpolate(frame, [0, Math.min(18, scene.durationInFrames / 3)], [0, 1], {
    extrapolateRight: "clamp"
  });
  const exitProgress = scene.transition === "fade"
    ? interpolate(frame, [Math.max(0, scene.durationInFrames - 12), Math.max(1, scene.durationInFrames)], [1, 0], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp"
      })
    : 1;
  const opacity = scene.transition === "fade" || scene.transition === "flip" ? transitionProgress * exitProgress : 1;
  const rise = scene.transition === "slide"
    ? interpolate(frame, [0, Math.min(22, scene.durationInFrames / 2)], [44, 0], { extrapolateRight: "clamp" })
    : 0;
  const scale = scene.transition === "zoom"
    ? interpolate(frame, [0, Math.min(18, scene.durationInFrames / 3)], [1.08, 1], { extrapolateRight: "clamp" })
    : 1;
  const pushX = scene.transition === "push"
    ? interpolate(frame, [0, Math.min(18, scene.durationInFrames / 3)], [110, 0], { extrapolateRight: "clamp" })
    : 0;
  const flipDeg = scene.transition === "flip"
    ? interpolate(frame, [0, Math.min(16, scene.durationInFrames / 3)], [-34, 0], { extrapolateRight: "clamp" })
    : 0;
  const kbProgress = interpolate(frame, [0, Math.max(1, scene.durationInFrames)], [0, 1], {
    extrapolateRight: "clamp"
  });
  // Step-synced motion: within each narration step the image gently
  // zooms/pans (triangle wave clipped per step, no jump at boundaries),
  // so the picture visibly moves with each point being explained.
  const stepCountForMotion = Math.max(1, Math.min(4, scene.bullets.length));
  const stepPhase = (kbProgress * stepCountForMotion) % 1;
  const stepWave = 1 - Math.abs(1 - 2 * stepPhase);
  const mediaMotion = scene.mediaMotion ?? "zoom-in";
  const mediaTransform = mediaMotion === "none"
    ? "scale(1)"
    : mediaMotion === "zoom-out"
      ? `scale(${1.07 - 0.07 * stepWave})`
      : mediaMotion === "pan-left"
        ? `scale(1.08) translateX(${2 - 4 * stepWave}%)`
        : mediaMotion === "pan-right"
          ? `scale(1.08) translateX(${-2 + 4 * stepWave}%)`
          : mediaMotion === "float"
            ? `scale(1.04) translateY(${(stepWave - 0.5) * 2.4}%)`
            : `scale(${1 + 0.07 * stepWave})`;
  const clipPath = scene.transition === "wipe"
    ? `inset(0 ${100 - transitionProgress * 100}% 0 0)`
    : undefined;
  const accent = scene.accent ?? "#82aaff";

  const hasMedia = Boolean(scene.mediaSrc);
  const resolvedLayout: SceneLayout =
    scene.layout ??
    (scene.visualKind === "process" ? "diagram-visual" : scene.visualKind === "title" ? "hero-title" : hasMedia ? "split-media" : "fullscreen-cinematic");
  // Diagram scenes are programmatic visuals: a background photo behind the
  // diagram boxes makes the boxes unreadable and "covers" the picture with
  // text. Never render scene media behind diagram-visual/process scenes —
  // vocabulary term pictures still render inside their own cards below.
  const isDiagramScene = scene.visualKind === "process" || resolvedLayout === "diagram-visual";
  const backgroundMediaVisible = hasMedia && !isDiagramScene;

  const themeKey = backgroundMediaVisible && resolvedLayout !== "split-media" ? "navy" : (scene.background ?? "navy");
  const theme = BACKGROUNDS[themeKey] ?? BACKGROUNDS.navy;
  const isLightTheme = themeKey === "paper" || themeKey === "light" || themeKey === "board";
  // RTL detection weighs the visible text (title/subtitle/bullets/terms) over
  // the narration so one Arabic word in an English scene cannot flip it all.
  const rtl = (() => {
    const visible = `${scene.title ?? ""} ${scene.subtitle ?? ""} ${(scene.bullets ?? []).join(" ")} ${(scene.terms ?? []).map((t) => t.term).join(" ")}`;
    if (hasArabic(visible)) return true;
    const narrationText = scene.narration ?? "";
    const arabicChars = (narrationText.match(/[\u0600-\u06FF]/g) || []).length;
    const latinChars = (narrationText.match(/[A-Za-z]/g) || []).length;
    return arabicChars >= 20 && arabicChars >= latinChars * 0.5;
  })();
  const frameMs = (frame / fps) * 1000;
  const durationMs = (scene.durationInFrames / Math.max(1, fps)) * 1000;
  const resolvedCues = resolveSceneCues(scene, durationMs);
  const sceneWords = planWordTimings(scene, durationMs);
  const titleCue = evaluateCues(resolvedCues, frameMs, ["title"], scene.title);
  const subtitleCue = evaluateCues(resolvedCues, frameMs, ["subtitle"], scene.subtitle);
  const mediaCue = evaluateCues(resolvedCues, frameMs, ["media"]);
  const captionCue = activeCaptionCue(scene, frameMs);
  const fScale = fontMultiplier(scene.fontScale);
  const overlayAlpha = Math.max(0.1, Math.min(0.85, scene.overlayOpacity ?? 0.55));
  const align = scene.textAlign ?? (resolvedLayout === "hero-title" || resolvedLayout === "quote-spotlight" ? "center" : "start");
  // Photos must FILL their slot: "contain" leaves empty panel bars (the
  // exact failure the strict QA gate caught on real renders). Default to
  // cover everywhere; only an explicit scene.mediaFit:"contain" opts out,
  // and the plan gate warns about that combination for split-media.
  const mediaFit = scene.mediaFit ?? "cover";

  // One step clock for the whole scene: each bullet/term reveals when the
  // narration first speaks its key phrase (falling back to evenly spread
  // steps). Diagram items, split/recap lists, the active highlight and the
  // bottom pill all derive from these same starts — no desync between them.
  const bulletCapForScene =
    scene.diagramType === "table" || scene.diagramType === "quiz" ? 7 : scene.diagramType === "chart" || scene.diagramType === "vocabulary" ? 6 : 4;
  const bulletCount = Math.max(1, Math.min(bulletCapForScene, scene.bullets.length));
  const stepStartsMs = ((): number[] => {
    const tokens = sceneWords.map((word) => word.w.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ""));
    const phraseTokens = (phrase: string) =>
      phrase
        .toLowerCase()
        .split(/\s+/)
        .map((token) => token.replace(/[^\p{L}\p{N}]+/gu, ""))
        .filter((token) => token.length >= 2);
    const looseMatch = (spoken: string, wanted: string) => {
      if (spoken === wanted) return true;
      if (wanted.length >= 4 && (spoken.startsWith(wanted) || wanted.startsWith(spoken))) return true;
      if (wanted.length >= 5 && spoken.length >= 4 && spoken.slice(0, 4) === wanted.slice(0, 4)) return true;
      return false;
    };
    const findStartMs = (phrase: string): number | undefined => {
      const wanted = phraseTokens(phrase);
      if (!wanted.length || !tokens.length) return undefined;
      for (let i = 0; i <= tokens.length - wanted.length; i += 1) {
        let ok = true;
        for (let j = 0; j < wanted.length; j += 1) {
          if (!tokens[i + j] || !looseMatch(tokens[i + j], wanted[j])) {
            ok = false;
            break;
          }
        }
        if (ok) return sceneWords[i].startMs;
      }
      return undefined;
    };
    const phrases: string[] = [];
    if (scene.diagramType === "vocabulary" && scene.terms?.length) {
      for (let i = 0; i < bulletCount; i += 1) phrases.push(scene.terms[i]?.term ?? scene.bullets[i] ?? "");
    } else {
      for (let i = 0; i < bulletCount; i += 1) phrases.push(scene.bullets[i] ?? "");
    }
    const found = phrases.map((phrase) => {
      const direct = findStartMs(phrase);
      if (direct !== undefined) return direct;
      // Try the longest tokens of the phrase so a bullet whose opening words
      // differ from the narration still anchors to its key spoken word.
      const wanted = phraseTokens(phrase).sort((a, b) => b.length - a.length);
      for (const token of wanted) {
        if (token.length < 3) continue;
        const idx = tokens.findIndex((spoken) => looseMatch(spoken, token));
        if (idx >= 0) return sceneWords[idx].startMs;
      }
      return undefined;
    });
    if (found.some((value) => value !== undefined)) {
      // Fill misses evenly between anchors and enforce monotonic order.
      const starts: number[] = [];
      let last = 0;
      for (let i = 0; i < bulletCount; i += 1) {
        const nextAnchor = found.findIndex((value, idx) => idx > i && value !== undefined);
        if (found[i] !== undefined) {
          last = Math.max(last, found[i] as number);
          starts.push(last);
        } else if (nextAnchor >= 0) {
          const target = found[nextAnchor] as number;
          const span = nextAnchor - i;
          starts.push(Math.round(last + ((target - last) / (span + 1))));
          last = starts[starts.length - 1];
        } else {
          starts.push(Math.round(Math.min(durationMs - 1, last + Math.max(300, durationMs / Math.max(1, bulletCount)))));
          last = starts[starts.length - 1];
        }
      }
      return starts;
    }
    return phrases.map((_, i) => Math.round((i / Math.max(1, bulletCount)) * durationMs));
  })();
  const activeStep = ((): number => {
    let step = 0;
    stepStartsMs.forEach((startMs, i) => {
      if (frameMs >= startMs) step = i;
    });
    return Math.min(bulletCount - 1, step);
  })();
  const activeBulletStartFrame = Math.min(
    Math.max(0, scene.durationInFrames - 14),
    Math.round(((stepStartsMs[activeStep] ?? 0) / 1000) * fps)
  );
  const activeBulletProg = interpolate(frame, [activeBulletStartFrame, activeBulletStartFrame + 14], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  // Table rows are stored as "cell | cell" syntax; the white pill below a
  // diagram must show readable text, never the raw pipe separators.
  const activeBulletText = scene.bullets[activeStep]
    ? scene.diagramType === "table"
      ? scene.bullets[activeStep].split("|").map((cell) => cell.trim()).filter(Boolean).join(" · ")
      : scene.bullets[activeStep]
    : undefined;
  // Reserve vertical space for big center captions so they never cover the
  // diagram/bullets above them (static per scene — no layout jump when a
  // cue appears or disappears). Top captions reserve at the top instead.
  const captionsOn = scene.showCaptions !== false && Boolean(captionCue || (scene.captions && scene.captions.length > 0));
  const captionReservePad = !captionsOn
    ? "0%"
    : scene.captionStyle === "big"
      ? portrait
        ? "27%"
        : "23%"
      : portrait
        ? "16%"
        : "11.5%";
  const captionsAtTop = scene.captionPosition === "top";
  // Speaker-style lower-third copy overrides the default title/subtitle
  // duplication (podcast-style "Aria · Host" identification).
  const lowerThirdMain = typeof scene.lowerThirdText === "string" && scene.lowerThirdText.trim() ? scene.lowerThirdText : scene.title;
  const lowerThirdSub = typeof scene.lowerThirdSubtext === "string" && scene.lowerThirdSubtext.trim()
    ? scene.lowerThirdSubtext
    : scene.lowerThirdText
      ? undefined
      : scene.subtitle;
  // Big/TikTok captions normally float higher (21% from the bottom), but on
  // diagram scenes (active-bullet card) and scenes with a lower-third bar
  // that height overlaps the other text block. Drop them to the calm
  // bottom band there so no two text blocks stack on top of each other.
  const captionCrowded = resolvedLayout === "diagram-visual" || Boolean(scene.lowerThird && backgroundMediaVisible);
  const captionBottom = portrait ? (captionCrowded ? "12%" : "20%") : captionCrowded ? "8.5%" : "21%";

  return (
    <AbsoluteFill
      dir={rtl ? "rtl" : "ltr"}
      style={{
        background: theme.bg,
        color: theme.ink,
        padding: captionsAtTop
          ? `${captionReservePad} 7.5% 6.5%`
          : portrait
            ? `8% 7% ${captionReservePad}`
            : `6.5% 7.5% ${captionReservePad}`,
        fontFamily: font,
        justifyContent: "center",
        opacity,
        transform: "translateX(" + pushX + "px) perspective(1000px) rotateY(" + flipDeg + "deg) scale(" + scale + ")",
        clipPath
      }}
    >
      <div style={{ position: "absolute", inset: 0, pointerEvents: "none", background: `radial-gradient(ellipse 55% 45% at 12% 8%, ${accent}26, transparent 65%), radial-gradient(ellipse 45% 40% at 88% 92%, ${accent}1f, transparent 65%), radial-gradient(ellipse 30% 25% at 78% 12%, rgba(255,255,255,0.10), transparent 70%)` }} />
      <div style={{ position: "absolute", inset: 0, pointerEvents: "none", opacity: 0.55, backgroundImage: `radial-gradient(${theme.ink}1f 1px, transparent 1px)`, backgroundSize: "34px 34px" }} />
      {themeKey === "paper" ? (
        <div style={{ position: "absolute", inset: 0, pointerEvents: "none", opacity: 0.5, background: "repeating-conic-gradient(from -6deg at 50% 38%, rgba(250,204,21,0.20) 0deg 7deg, transparent 7deg 15deg)", WebkitMaskImage: "radial-gradient(circle at 50% 38%, black 0%, transparent 60%)", maskImage: "radial-gradient(circle at 50% 38%, black 0%, transparent 60%)" }} />
      ) : null}
      <div style={{ position: "absolute", width: "34%", aspectRatio: "1", borderRadius: "50%", right: `${6 + 10 * kbProgress}%`, top: `${-12 + 6 * kbProgress}%`, background: `radial-gradient(circle, ${accent}30, transparent 65%)`, pointerEvents: "none" }} />
      {scene.badge ? (
        <div style={{ position: "absolute", top: portrait ? 92 : 76, insetInlineStart: "7%", zIndex: 5, transform: "rotate(-3deg)", background: accent, color: "#0b1730", fontWeight: 800, fontSize: portrait ? 20 : 22, letterSpacing: 1, padding: "8px 20px", borderRadius: 999, boxShadow: "0 10px 24px rgba(0,0,0,0.35)", pointerEvents: "none" }}>{scene.badge.toUpperCase()}</div>
      ) : null}
      {totalScenes >= 3 ? (
        totalScenes <= 12 ? (
          <div style={{ position: "absolute", top: portrait ? 34 : 28, left: "7%", right: "7%", display: "flex", alignItems: "center", zIndex: 3, pointerEvents: "none" }}>
            <div style={{ position: "absolute", left: 0, right: 0, height: 3, borderRadius: 99, background: `${theme.ink}26` }} />
            <div style={{ position: "absolute", left: 0, width: `${(index / Math.max(1, totalScenes - 1)) * 100}%`, height: 3, borderRadius: 99, background: isLightTheme ? stickerColor(index) : accent }} />
            {Array.from({ length: totalScenes }).map((_, nodeIndex) => (
              <div key={nodeIndex} style={{ position: "relative", marginInlineEnd: nodeIndex < totalScenes - 1 ? "auto" : 0, width: 26, height: 26, borderRadius: "50%", display: "grid", placeItems: "center", fontSize: 12, fontWeight: 800, background: isLightTheme ? (nodeIndex <= index ? stickerColor(nodeIndex) : "#ffffff") : nodeIndex <= index ? accent : "transparent", color: isLightTheme ? "#1c2430" : nodeIndex <= index ? "#0b1730" : theme.ink, border: isLightTheme ? "2px solid #1c2430" : `2px solid ${nodeIndex <= index ? accent : `${theme.ink}55`}`, boxShadow: isLightTheme && nodeIndex <= index ? "2px 2px 0 rgba(28,36,48,.85)" : undefined }}>{nodeIndex + 1}</div>
            ))}
            {isLightTheme && !rtl ? (() => {
              const label = scene.title.split(/\s+/).filter(Boolean).slice(0, 3).join(" ");
              if (!label) return null;
              return (
                <div style={{ position: "absolute", top: portrait ? 38 : 32, left: `${Math.max(10, Math.min(90, totalScenes > 1 ? (index / (totalScenes - 1)) * 100 : 0))}%`, transform: "translateX(-50%)", background: stickerColor(index), color: "#1c2430", border: "2px solid #1c2430", borderRadius: 999, boxShadow: "3px 3px 0 rgba(28,36,48,.85)", fontSize: portrait ? 17 : 15, fontWeight: 800, padding: "4px 14px", whiteSpace: "nowrap", maxWidth: "46%", overflow: "hidden", textOverflow: "ellipsis", pointerEvents: "none" }}>{label}</div>
              );
            })() : null}
          </div>
        ) : (
          <div style={{ position: "absolute", top: portrait ? 34 : 28, left: "7%", right: "7%", height: 6, borderRadius: 99, background: `${theme.ink}26`, zIndex: 3, overflow: "hidden", pointerEvents: "none" }}>
            <div style={{ width: `${((index + 1) / totalScenes) * 100}%`, height: "100%", borderRadius: 99, background: accent }} />
          </div>
        )
      ) : null}
      {backgroundMediaVisible && resolvedLayout !== "split-media" ? (
        <>
          <div
            style={{
              position: "absolute",
              inset: 0,
              overflow: "hidden",
              opacity: mediaCue.opacity,
              transform: mediaCue.scale !== 1 ? `scale(${mediaCue.scale})` : undefined
            }}
          >
            <MediaLayer scene={scene} fit={mediaFit} mediaTransform={mediaTransform} />
            {mediaCue.highlight > 0 ? (
              <div style={{ position: "absolute", inset: 0, boxShadow: `inset 0 0 0 8px ${withAlpha(accent, 0.55 * mediaCue.highlight)}, inset 0 0 80px ${withAlpha(accent, 0.35 * mediaCue.highlight)}`, pointerEvents: "none" }} />
            ) : null}
            <CueExtras state={mediaCue} accent={accent} rtl={rtl} inset />
          </div>
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: `linear-gradient(180deg, rgba(10,18,35,${(overlayAlpha + 0.1).toFixed(2)}) 0%, rgba(10,18,35,${overlayAlpha.toFixed(2)}) 50%, rgba(10,18,35,${Math.min(0.9, overlayAlpha + 0.24).toFixed(2)}) 100%)`
            }}
          />
        </>
      ) : null}

      <div
        style={{
          position: "absolute",
          right: "-7%",
          top: "-28%",
          width: "52%",
          aspectRatio: "1",
          borderRadius: "50%",
          background: accent,
          opacity: backgroundMediaVisible ? 0.05 : 0.1,
          filter: "blur(3px)"
        }}
      />

      {resolvedLayout === "split-media" ? (
        <div
          style={{
            position: "relative",
            zIndex: 2,
            display: "grid",
            gridTemplateColumns: portrait ? "1fr" : "1.05fr 0.95fr",
            gap: 36,
            alignItems: "center",
            height: "100%"
          }}
        >
          <div style={{ transform: `translateY(${rise}px)`, textAlign: align === "center" ? "center" : undefined }}>
            <div style={{ color: isLightTheme ? darkenHex(accent, 0.72) : accent, fontSize: 20, fontWeight: 700, letterSpacing: rtl ? 0 : 3 }}>
              LECTURE STUDIO · {String(index + 1).padStart(2, "0")}
            </div>
            <h1 style={{ fontSize: Math.round((portrait ? 44 : 54) * fScale * textFitScale(scene.title, 26, 48)), lineHeight: 1.15, margin: "18px 0 0", fontWeight: 800 }}>
              <CueWrap state={titleCue} accent={accent} rtl={rtl}>
                <KineticTitle text={scene.title} frame={frame} accent={accent} />
              </CueWrap>
            </h1>
            {scene.subtitle ? (
              <h2 style={{ color: theme.subInk, fontSize: Math.round((portrait ? 26 : 30) * fScale), lineHeight: 1.4, fontWeight: 600, marginTop: 14 }}>
                <CueWrap state={subtitleCue} accent={accent} rtl={rtl}>{scene.subtitle}</CueWrap>
              </h2>
            ) : null}
            <div style={{ marginTop: 22, display: "grid", gap: 10 }}>
              {scene.bullets.slice(0, bulletCount).map((item, i) => {
                const startFrame = Math.min(scene.durationInFrames - 1, Math.max(0, Math.round(((stepStartsMs[i] ?? 0) / 1000) * fps)));
                const itemProg = interpolate(frame, [startFrame, startFrame + 14], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
                const isActive = i === activeStep;
                const bulletCue = evaluateCues(resolvedCues, frameMs, [`bullet:${i}`], item);
                return (
                  <div
                    key={`${i}-${item.slice(0, 24)}`}
                    style={{
                      position: "relative",
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 12,
                      fontSize: Math.round(23 * fScale * textFitScale(item, 55, 110)),
                      lineHeight: 1.4,
                      opacity: itemProg * bulletCue.opacity,
                      transform: `translateY(${(1 - itemProg) * 12}px) scale(${bulletCue.scale})`,
                      transformOrigin: rtl ? "right center" : "left center",
                      padding: "8px 12px",
                      borderRadius: 12,
                      background: bulletCue.highlight > 0
                        ? withAlpha(accent, 0.16 + 0.22 * bulletCue.highlight)
                        : isActive ? "rgba(255,255,255,0.12)" : "transparent",
                      borderInlineStart: `3px solid ${bulletCue.highlight > 0 ? accent : isActive ? accent : "transparent"}`,
                      ...(bulletCue.highlight > 0 ? { boxShadow: `0 0 0 2px ${withAlpha(accent, 0.35 * bulletCue.highlight)}` } : {})
                    }}
                  >
                    <span style={{ color: accent, fontWeight: 800 }}>●</span>
                    <span style={{ flex: 1, minWidth: 0 }}><HighlightedText text={item} title={scene.title} accent={accent} /></span>
                    <CueExtras state={bulletCue} accent={accent} rtl={rtl} />
                  </div>
                );
              })}
            </div>
          </div>
          <div
            style={{
              position: "relative",
              height: portrait ? 460 : "78%",
              borderRadius: 24,
              overflow: "hidden",
              border: `2px solid ${mediaCue.highlight > 0 ? accent : accent + "55"}`,
              boxShadow: mediaCue.highlight > 0
                ? `0 0 0 5px ${withAlpha(accent, 0.35 * mediaCue.highlight)}, 0 20px 50px rgba(0,0,0,0.35)`
                : "0 20px 50px rgba(0,0,0,0.35)",
              background: "#091326",
              opacity: mediaCue.opacity,
              transform: mediaCue.scale !== 1 ? `scale(${mediaCue.scale})` : undefined
            }}
          >
            <MediaLayer scene={scene} fit={mediaFit} mediaTransform={mediaTransform} />
            {mediaCue.highlight > 0 ? (
              <div style={{ position: "absolute", inset: 0, background: withAlpha(accent, 0.12 * mediaCue.highlight), pointerEvents: "none" }} />
            ) : null}
            <CueExtras state={mediaCue} accent={accent} rtl={rtl} inset />
          </div>
        </div>
      ) : resolvedLayout === "quote-spotlight" ? (
        <div
          style={{
            position: "relative",
            zIndex: 2,
            margin: "0 auto",
            maxWidth: "86%",
            textAlign: "center",
            border: `2px solid ${accent}66`,
            borderRadius: 28,
            padding: "46px 52px",
            // On light themes the inherited ink is dark, so a dark card makes
            // the quote unreadable; use a light card there instead.
            background: isLightTheme ? "rgba(255,255,255,0.85)" : "rgba(12,22,42,0.74)",
            boxShadow: "0 20px 60px rgba(0,0,0,0.3)",
            transform: `translateY(${rise}px)`
          }}
        >
          <div style={{ color: accent, fontSize: 54, fontWeight: 800, lineHeight: 0.7 }}>&ldquo;</div>
          <h1 style={{ color: isLightTheme ? theme.ink : "#f6f8fc", fontSize: Math.round((portrait ? 46 : 56) * fScale * textFitScale(scene.subtitle || scene.title, 26, 48)), lineHeight: 1.2, margin: "16px 0", fontWeight: 800 }}>
            <CueWrap state={subtitleCue.opacity < 1 || subtitleCue.highlight > 0 || subtitleCue.scale !== 1 || subtitleCue.underline !== null || subtitleCue.arrowBounce !== null ? subtitleCue : titleCue} accent={accent} rtl={rtl}>
              <KineticTitle text={scene.subtitle || scene.title} frame={frame} accent={accent} />
            </CueWrap>
          </h1>
          <div style={{ color: accent, fontSize: Math.round(26 * fScale), fontWeight: 700, marginTop: 18 }}>
            — {scene.title}
          </div>
        </div>
      ) : resolvedLayout === "recap-checklist" ? (
        <div style={{ position: "relative", zIndex: 2, transform: `translateY(${rise}px)` }}>
          <div style={{ color: accent, fontSize: 21, fontWeight: 700 }}>
            KEY TAKEAWAYS · {String(index + 1).padStart(2, "0")}
          </div>
          <h1 style={{ fontSize: Math.round((portrait ? 48 : 58) * fScale * textFitScale(scene.title, 26, 48)), lineHeight: 1.15, margin: "14px 0 24px", fontWeight: 800 }}>
            <CueWrap state={titleCue} accent={accent} rtl={rtl}>
              <KineticTitle text={scene.title} frame={frame} accent={accent} />
            </CueWrap>
          </h1>
          <div style={{ display: "grid", gap: 16, maxWidth: "88%" }}>
            {scene.bullets.slice(0, bulletCount).map((item, i) => {
              const start = Math.min(scene.durationInFrames - 1, Math.max(0, Math.round(((stepStartsMs[i] ?? 0) / 1000) * fps)));
              const itemProg = interpolate(frame, [start, start + 14], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
              const isActive = i === activeStep;
              const checklistCue = evaluateCues(resolvedCues, frameMs, [`bullet:${i}`], item);
              return (
                <div
                  key={`${i}-${item.slice(0, 24)}`}
                  style={{
                    position: "relative",
                    display: "flex",
                    alignItems: "center",
                    gap: 16,
                    background: checklistCue.highlight > 0
                      ? withAlpha(accent, 0.2 + 0.2 * checklistCue.highlight)
                      : isActive ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.08)",
                    border: `1px solid ${checklistCue.highlight > 0 || isActive ? accent : accent + "44"}`,
                    borderRadius: 16,
                    padding: "16px 22px",
                    fontSize: Math.round((portrait ? 24 : 28) * fScale * textFitScale(item, 55, 110)),
                    fontWeight: 600,
                    opacity: itemProg * checklistCue.opacity,
                    transform: `translateY(${(1 - itemProg) * 14}px) scale(${checklistCue.scale})`
                  }}
                >
                  <span style={{ width: 34, height: 34, borderRadius: "50%", background: accent, color: "#0b1730", display: "grid", placeItems: "center", fontWeight: 800, fontSize: 18, flexShrink: 0 }}>✓</span>
                  <span style={{ flex: 1, minWidth: 0 }}><HighlightedText text={item} title={scene.title} accent={accent} /></span>
                  <CueExtras state={checklistCue} accent={accent} rtl={rtl} />
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <>
          <div style={{ position: "relative", zIndex: 2, color: isLightTheme ? darkenHex(accent, 0.72) : accent, fontSize: portrait ? 20 : 22, fontWeight: 700, letterSpacing: rtl ? 0 : 4, textAlign: align === "center" ? "center" : undefined }}>
            LECTURE STUDIO · {String(index + 1).padStart(2, "0")}
          </div>

          <div style={{ position: "relative", zIndex: 2, transform: `translateY(${rise}px)`, marginTop: 22, maxWidth: portrait || align === "center" ? "100%" : "88%", textAlign: align === "center" ? "center" : undefined, display: "flex", alignItems: "center", gap: 18 }}>
            {isLightTheme && portrait ? (
              <div style={{ width: 88, height: 88, flexShrink: 0, borderRadius: "50%", background: stickerColor(index), border: "4px solid #1c2430", boxShadow: "5px 5px 0 rgba(28,36,48,.9)", display: "grid", placeItems: "center", fontSize: 42, fontWeight: 900, color: "#1c2430" }}>{index + 1}</div>
            ) : null}
            <div style={{ minWidth: 0 }}>
              <h1 style={{ fontSize: Math.round((portrait ? 50 : 62) * fScale * textFitScale(scene.title, 26, 48)), lineHeight: 1.15, margin: 0, fontWeight: 800, textShadow: backgroundMediaVisible ? "0 4px 20px rgba(0,0,0,0.45)" : undefined }}>
                <CueWrap state={titleCue} accent={accent} rtl={rtl}>
                  <KineticTitle text={scene.title} frame={frame} accent={accent} />
                </CueWrap>
              </h1>
              {scene.subtitle ? (
                <h2 style={{ color: theme.subInk, fontSize: Math.round((portrait ? 28 : 33) * fScale), lineHeight: 1.4, fontWeight: 600, marginTop: 18 }}>
                  <CueWrap state={subtitleCue} accent={accent} rtl={rtl}>{scene.subtitle}</CueWrap>
                </h2>
              ) : null}
            </div>
          </div>

          {scene.visualKind === "process" || resolvedLayout === "diagram-visual" ? (
            <>
              <div style={{ marginTop: 22, background: "rgba(255,255,255,0.07)", border: `1px solid ${accent}44`, borderRadius: 24, padding: "26px 28px", boxShadow: "0 18px 44px rgba(0,0,0,0.30)", transform: `scale(${1 + 0.035 * Math.min(1, frame / Math.max(1, scene.durationInFrames))})`, transformOrigin: "center center" }}>
                <DiagramBlock scene={scene} accent={accent} rtl={rtl} portrait={portrait} frame={frame} activeStep={activeStep} lightBg={isLightTheme} cues={resolvedCues} frameMs={frameMs} stepStartsMs={stepStartsMs} />
              </div>
              {activeBulletText && scene.diagramType !== "quiz" && scene.diagramType !== "waveform" ? (
                <div style={{ marginTop: 20, background: "#ffffff", color: "#1c2430", borderRadius: 20, padding: "22px 28px", border: isLightTheme ? "3px solid #1c2430" : undefined, boxShadow: isLightTheme ? "6px 6px 0 rgba(28,36,48,.9)" : "0 18px 40px rgba(0,0,0,0.35)", position: "relative", zIndex: 2 }}>
                  <div style={{ fontSize: Math.round((portrait ? 26 : 32) * fScale), fontWeight: 800, lineHeight: 1.35, opacity: 0.35 + 0.65 * activeBulletProg, transform: `translateY(${(1 - activeBulletProg) * 12}px)` }}>
                    <HighlightedText text={activeBulletText} title={scene.title} accent={darkenHex(accent)} />
                  </div>
                </div>
              ) : null}
            </>
          ) : !hasMedia ? (
            <div style={{ position: "relative", zIndex: 2, marginTop: 30, display: "grid", gap: 14, maxWidth: portrait || align === "center" ? "100%" : "84%", marginInline: align === "center" ? "auto" : undefined }}>
              {scene.bullets.slice(0, bulletCount).map((item, i) => {
                const start = Math.min(scene.durationInFrames - 1, Math.max(0, Math.round(((stepStartsMs[i] ?? 0) / 1000) * fps)));
                const itemProg = interpolate(frame, [start, start + 14], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
                const lineCue = evaluateCues(resolvedCues, frameMs, [`bullet:${i}`], item);
                return (
                  <div
                    key={`${i}-${item.slice(0, 24)}`}
                    style={{
                      position: "relative",
                      display: "flex",
                      alignItems: "flex-start",
                      justifyContent: align === "center" ? "center" : undefined,
                      gap: 16,
                      fontSize: Math.round((portrait ? 24 : 27) * fScale),
                      lineHeight: 1.4,
                      opacity: itemProg * lineCue.opacity,
                      transform: `translateY(${(1 - itemProg) * 12}px) scale(${lineCue.scale})`,
                      ...(lineCue.highlight > 0
                        ? {
                            background: withAlpha(accent, 0.16 + 0.2 * lineCue.highlight),
                            borderRadius: 12,
                            padding: "6px 10px",
                            boxShadow: `0 0 0 2px ${withAlpha(accent, 0.32 * lineCue.highlight)}`
                          }
                        : {})
                    }}
                  >
                    <span style={{ color: accent, fontWeight: 800 }}>{String(i + 1).padStart(2, "0")}</span>
                    <span style={{ flex: 1, minWidth: 0 }}><HighlightedText text={item} title={scene.title} accent={accent} /></span>
                    <CueExtras state={lineCue} accent={accent} rtl={rtl} />
                  </div>
                );
              })}
            </div>
          ) : null}
        </>
      )}

      {scene.layers?.map((layer) => {
        const delayFrames = Math.round(((layer.animationDelayMs ?? 0) / 1000) * fps);
        const durationFrames = Math.max(1, Math.round(((layer.animationDurationMs ?? 600) / 1000) * fps));
        const animationProgress = !layer.animation || layer.animation === "none"
          ? 1
          : interpolate(frame, [delayFrames, delayFrames + durationFrames], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp"
            });
        const animationOpacity = layer.animation === "fade" ? animationProgress : 1;
        const animationTransform = layer.animation === "slide"
          ? `translateY(${(1 - animationProgress) * 54}px)`
          : layer.animation === "zoom"
            ? `scale(${0.84 + animationProgress * 0.16})`
            : undefined;
        const layerStyle: React.CSSProperties = {
          position: "absolute",
          left: `${layer.x}%`,
          top: `${layer.y}%`,
          width: `${layer.width}%`,
          opacity: (layer.opacity ?? 1) * animationOpacity,
          zIndex: 6,
          ...(animationTransform ? { transform: animationTransform, transformOrigin: "center" } : {})
        };
        if (layer.kind === "image" && layer.mediaSrc) {
          const src = resolveRemotionSrc(layer.mediaSrc);
          const isVideo = /\.(mp4|webm|mov|m4v)(?:[?#].*)?$/i.test(layer.mediaSrc);
          return (
            <div key={layer.id} style={layerStyle}>
              {src ? (isVideo
                ? <OffthreadVideo src={src} muted style={{ width: "100%", borderRadius: 12 }} />
                : <Img src={src} style={{ width: "100%", borderRadius: layer.blobMask ? "58% 42% 55% 45% / 55% 48% 52% 45%" : 12 }} />) : null}
            </div>
          );
        }
        if (layer.kind === "text") {
          return (
            <div
              key={layer.id}
              dir={hasArabic(layer.text ?? "") ? "rtl" : "ltr"}
              style={{
                ...layerStyle,
                color: layer.color ?? "#ffffff",
                fontSize: layer.fontSize ?? 30,
                fontWeight: 700,
                lineHeight: 1.4,
                background: "rgba(9,15,29,0.5)",
                borderRadius: 10,
                padding: "10px 14px"
              }}
            >
              {layer.text}
            </div>
          );
        }
        return <div key={layer.id} style={{ ...layerStyle, height: 90, borderRadius: 18, background: layer.color ?? accent }} />;
      })}

      {scene.lowerThird && backgroundMediaVisible && (resolvedLayout === "split-media" || resolvedLayout === "fullscreen-cinematic" || resolvedLayout === "hero-title") ? (
        <div
          dir={rtl ? "rtl" : "ltr"}
          style={{
            position: "absolute",
            insetInlineStart: "7.5%",
            bottom: scene.captionPosition === "top" ? "6%" : portrait ? "30%" : "27%",
            zIndex: 3,
            maxWidth: "52%",
            background: isLightTheme ? "rgba(255,255,255,0.92)" : "rgba(5,10,20,0.78)",
            borderInlineStart: "5px solid " + accent,
            borderRadius: 10,
            padding: "12px 18px",
            opacity: transitionProgress,
            transform: "translateX(" + (rtl ? 1 : -1) * (1 - transitionProgress) * 48 + "px)",
            pointerEvents: "none"
          }}
        >
          <div style={{ fontSize: Math.round((portrait ? 26 : 30) * fScale * textFitScale(lowerThirdMain, 24, 44)), fontWeight: 800, lineHeight: 1.25, color: isLightTheme ? "#1c2430" : "#ffffff" }}>{lowerThirdMain}</div>
          {lowerThirdSub ? <div style={{ fontSize: Math.round(18 * fScale), fontWeight: 600, opacity: 0.85, marginTop: 4, color: isLightTheme ? "#1c2430" : "#ffffff" }}>{lowerThirdSub}</div> : null}
        </div>
      ) : null}

      {captionCue && scene.captionStyle === "tiktok" ? (
        <div
          dir={hasArabic(captionCue.text) ? "rtl" : "ltr"}
          style={{
            position: "absolute",
            left: "6%",
            right: "6%",
            ...(scene.captionPosition === "top"
              ? { top: portrait ? "8%" : "7%" }
              : { bottom: captionBottom }),
            zIndex: 4,
            textAlign: "center",
            pointerEvents: "none"
          }}
        >
          <div style={{ display: "inline-block", maxWidth: "100%", fontSize: (portrait ? 38 : 46) * (scene.captionSize === "sm" ? 0.85 : scene.captionSize === "lg" ? 1.15 : 1) * (scene.captionKaraoke ? 1 : textFitScale(captionCue.text, 34, 80)), fontWeight: 900, lineHeight: 1.25 }}>
            {scene.captionKaraoke
              ? (() => {
                  const activeWord = captionWordIndex(captionCue.text, captionCue.startMs, captionCue.endMs, frameMs);
                  const win = captionWindow(captionCue.text, activeWord, 5);
                  return win.words.map((part, wi) => {
                    const wordIndex = win.start + wi;
                    if (wordIndex === activeWord) {
                      return isLightTheme
                        ? <span key={wi} style={{ display: "inline-block", background: "#fde047", color: "#1c2430", borderRadius: 8, padding: "0 8px", transform: "scale(1.14) translateY(-3px)" }}>{part + " "}</span>
                        : <span key={wi} style={{ display: "inline-block", color: accent, textShadow: "0 3px 18px rgba(0,0,0,0.65), 0 0 26px " + accent + "88", transform: "scale(1.14) translateY(-3px)", marginInline: "0.22em" }}>{part + " "}</span>;
                    }
                    return <span key={wi} style={{ display: "inline-block", color: isLightTheme ? "#1c2430" : "#ffffff", opacity: wordIndex < activeWord ? 0.85 : 0.45, textShadow: isLightTheme ? undefined : "0 3px 16px rgba(0,0,0,0.6)" }}>{part + " "}</span>;
                  }).flatMap((el, i, arr) => i < arr.length - 1 ? [el, " "] : [el]);
                })()
              : <span style={{ color: isLightTheme ? "#1c2430" : "#ffffff", textShadow: isLightTheme ? undefined : "0 3px 16px rgba(0,0,0,0.6)" }}>{captionCue.text}</span>}
          </div>
        </div>
      ) : captionCue && scene.captionStyle === "big" ? (
        <div
          dir={hasArabic(captionCue.text) ? "rtl" : "ltr"}
          style={{
            position: "absolute",
            left: "6%",
            right: "6%",
            ...(scene.captionPosition === "top"
              ? { top: portrait ? "8%" : "7%" }
              : { bottom: captionBottom }),
            zIndex: 4,
            textAlign: "center",
            pointerEvents: "none"
          }}
        >
          <div
            style={{
              color: isLightTheme ? "#1c2430" : "#ffffff",
              fontSize: (portrait ? 36 : 42) * (scene.captionSize === "sm" ? 0.85 : scene.captionSize === "lg" ? 1.15 : 1) * (scene.captionKaraoke ? 1 : textFitScale(captionCue.text, 36, 85)),
              fontWeight: 800,
              lineHeight: 1.25,
              textShadow: isLightTheme ? undefined : "0 4px 24px rgba(0,0,0,0.55)",
              display: "inline-block",
              maxWidth: "100%",
              background: isLightTheme ? "rgba(255,255,255,0.92)" : "rgba(5,10,20,0.62)",
              border: isLightTheme ? "2.5px solid #1c2430" : undefined,
              boxShadow: isLightTheme ? "5px 5px 0 rgba(28,36,48,.85)" : undefined,
              borderRadius: 16,
              padding: "8px 18px"
            }}
          >
            {scene.captionKaraoke
              ? (() => {
                  const activeWord = captionWordIndex(captionCue.text, captionCue.startMs, captionCue.endMs, frameMs);
                  const win = captionWindow(captionCue.text, activeWord, 9);
                  return win.words.map((part, wi) => {
                    const wordIndex = win.start + wi;
                    if (wordIndex > activeWord) return <span key={wi} style={{ opacity: isLightTheme ? 0.5 : 0.38 }}>{part + " "}</span>;
                    return wordIndex === activeWord
                      ? isLightTheme
                        ? <span key={wi} style={{ background: "#fde047", color: "#1c2430", borderRadius: 6, padding: "0 6px", display: "inline-block", transform: "scale(1.1) translateY(-2px)" }}>{part + " "}</span>
                        : <span key={wi} style={{ color: accent, textShadow: `0 0 22px ${accent}88`, display: "inline-block", transform: "scale(1.1) translateY(-2px)", marginInline: "0.26em" }}>{part + " "}</span>
                      : <span key={wi}>{part + " "}</span>;
                  }).flatMap((el, i, arr) => i < arr.length - 1 ? [el, " "] : [el]);
                })()
              : captionCue.text}
          </div>
        </div>
      ) : captionCue ? (
        <div
          dir={hasArabic(captionCue.text) ? "rtl" : "ltr"}
          style={{
            position: "absolute",
            left: "7%",
            right: "7%",
            ...(scene.captionPosition === "top"
              ? { top: portrait ? "8%" : "7%" }
              : { bottom: portrait ? "9.5%" : "10%" }),
            zIndex: 4,
            display: "flex",
            justifyContent: "center"
          }}
        >
          <div
            style={{
              background: isLightTheme ? "#ffffff" : "rgba(9, 15, 29, 0.86)",
              color: isLightTheme ? "#1c2430" : "#ffffff",
              border: isLightTheme ? "2.5px solid #1c2430" : "1px solid rgba(255,255,255,0.18)",
              borderRadius: 14,
              padding: "10px 20px",
              fontSize: (portrait ? 25 : 28) * (scene.captionSize === "sm" ? 0.82 : scene.captionSize === "lg" ? 1.18 : 1) * (scene.captionKaraoke ? 1 : textFitScale(captionCue.text, 40, 95)),
              fontWeight: 600,
              lineHeight: 1.4,
              textAlign: "center",
              maxWidth: "88%",
              boxShadow: isLightTheme ? "5px 5px 0 rgba(28,36,48,.85)" : "0 10px 30px rgba(0,0,0,0.35)"
            }}
          >
            {scene.captionKaraoke
              ? (() => {
                  const activeWord = captionWordIndex(captionCue.text, captionCue.startMs, captionCue.endMs, frameMs);
                  const win = captionWindow(captionCue.text, activeWord, 10);
                  return win.words.map((part, wi) => {
                    const wordIndex = win.start + wi;
                    return wordIndex === activeWord
                      ? isLightTheme
                        ? <span key={wi} style={{ background: "#fde047", color: "#1c2430", borderRadius: 6, padding: "0 6px", display: "inline-block", transform: "scale(1.06) translateY(-2px)" }}>{part + " "}</span>
                        : <span key={wi} style={{ color: accent, textShadow: `0 0 18px ${accent}66`, display: "inline-block", transform: "scale(1.06) translateY(-2px)", marginInline: "0.18em" }}>{part + " "}</span>
                      : <span key={wi}>{part + " "}</span>;
                  }).flatMap((el, i, arr) => i < arr.length - 1 ? [el, " "] : [el]);
                })()
              : captionCue.text}
          </div>
        </div>
      ) : null}

      <div
        dir="ltr"
        style={{
          position: "absolute",
          left: "7%",
          right: "7%",
          bottom: "3.8%",
          zIndex: 3,
          display: "flex",
          justifyContent: "space-between",
          color: theme.subInk,
          opacity: 0.78,
          fontSize: 16
        }}
      >
        <span>LECTURE VIDEO STUDIO · {fps} FPS</span>
        <span>{scene.audioSrc ? "VOICE SYNCED" : scene.narration ? "NARRATION READY" : "VISUAL SCENE"}</span>
      </div>
    </AbsoluteFill>
  );
};

export const EducationalVideo: React.FC<EducationalVideoProps> = ({ scenes }) => {
  const { fps } = useVideoConfig();
  let cursor = 0;
  return (
    <AbsoluteFill style={{ backgroundColor: "#0b1730" }}>
      {scenes.map((scene, index) => {
        const from = cursor;
        cursor += Math.max(1, scene.durationInFrames);
        const audioSrc = resolveRemotionSrc(scene.audioSrc);
        const baseVolume = Math.max(0, Math.min(1, scene.narrationVolume ?? 1));
        const fadeInFrames = Math.max(0, Math.round((scene.audioFadeInSec ?? 0) * fps));
        const fadeOutFrames = Math.max(0, Math.round((scene.audioFadeOutSec ?? 0) * fps));
        const durationFrames = Math.max(1, scene.durationInFrames);
        const volumeAtFrame = (frame: number) => {
          let volume = baseVolume;
          if (fadeInFrames > 0) volume *= Math.min(1, Math.max(0, frame / fadeInFrames));
          if (fadeOutFrames > 0) volume *= Math.min(1, Math.max(0, (durationFrames - frame) / fadeOutFrames));
          return Math.max(0, Math.min(1, volume));
        };
        return (
          <Sequence key={scene.id} from={from} durationInFrames={durationFrames}>
            <>
              <SceneVisual scene={scene} index={index} totalScenes={scenes.length} />
              {audioSrc ? <Audio src={audioSrc} volume={volumeAtFrame} /> : null}
            </>
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
