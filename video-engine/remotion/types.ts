export type VisualKind = "title" | "concept" | "process" | "quote" | "data";
export type DiagramStyle = "flowchart" | "comparison" | "timeline" | "cards" | "concept-map" | "table" | "chart" | "hierarchy" | "venn" | "matrix" | "quiz" | "vocabulary" | "pyramid" | "steps" | "waveform";

export type VocabTerm = {
  term: string;
  meaning?: string;
  imageUrl?: string;
  // Title of the picked stock asset, stored so strict QA can prove the
  // picture matches the term (media-qa semantic gate).
  imageTitle?: string;
};
export type SceneLayout =
  | "hero-title"
  | "split-media"
  | "fullscreen-cinematic"
  | "diagram-visual"
  | "quote-spotlight"
  | "recap-checklist";
export type AspectRatio = "16:9" | "9:16" | "1:1";

export type CaptionCue = {
  startMs: number;
  endMs: number;
  text: string;
};

export type VisualCueType = "highlight" | "arrow" | "zoom" | "fade_in" | "underline";

/**
 * Word-anchored visual cue. Timing comes either from explicit startMs/endMs
 * or from 0-based word indices into the scene narration (resolved against
 * real word timings when present, otherwise captions/scene duration).
 */
export type VisualCue = {
  type: VisualCueType;
  target: string;
  startWord?: number;
  endWord?: number;
  startMs?: number;
  endMs?: number;
};

export type WordTiming = {
  w: string;
  startMs: number;
  endMs: number;
};

export type SceneLayer = {
  id: string;
  kind: "image" | "text" | "shape";
  x: number;
  y: number;
  width: number;
  text?: string;
  mediaSrc?: string;
  fontSize?: number;
  color?: string;
  opacity?: number;
  animation?: "none" | "fade" | "slide" | "zoom";
  animationDelayMs?: number;
  animationDurationMs?: number;
  blobMask?: boolean;
};

export type VideoScene = {
  id: string;
  title: string;
  subtitle?: string;
  bullets: string[];
  narration?: string;
  durationInFrames: number;
  visualKind: VisualKind;
  layout?: SceneLayout;
  diagramType?: DiagramStyle;
  terms?: VocabTerm[];
  background?: "navy" | "blue" | "light" | "dark" | "paper" | "teal" | "purple" | "board";
  accent?: string;
  overlayOpacity?: number;
  fontScale?: "sm" | "md" | "lg" | "xl";
  textAlign?: "start" | "center";
  mediaFit?: "cover" | "contain";
  mediaMotion?: "none" | "zoom-in" | "zoom-out" | "pan-left" | "pan-right" | "float";
  chapterId?: string;
  badge?: string;
  audioSrc?: string;
  mediaSrc?: string;
  mediaType?: "image" | "video";
  mediaStartSec?: number;
  mediaEndSec?: number;
  audioPeaks?: number[];
  mediaFocusX?: number;
  mediaFocusY?: number;
  mediaSpeed?: number;
  mediaFilter?: "none" | "vivid" | "cinematic" | "noir" | "warm" | "cool" | "mono";
  lowerThird?: boolean;
  // Optional speaker-style lower-third copy (e.g. "Aria · Host" / role).
  // When set, the bar shows this instead of duplicating the scene title.
  lowerThirdText?: string;
  lowerThirdSubtext?: string;
  captions?: CaptionCue[];
  wordTimings?: WordTiming[];
  visualCues?: VisualCue[];
  layers?: SceneLayer[];
  captionPosition?: "bottom" | "top";
  captionSize?: "sm" | "md" | "lg";
  captionKaraoke?: boolean;
  captionStyle?: "pill" | "big" | "tiktok";
  showCaptions?: boolean;
  narrationVolume?: number;
  audioFadeInSec?: number;
  audioFadeOutSec?: number;
  transition?: "fade" | "slide" | "zoom" | "wipe" | "flip" | "push" | "none";
};

export type EducationalVideoProps = {
  title: string;
  aspectRatio?: AspectRatio;
  scenes: VideoScene[];
};

export const starterScenes: VideoScene[] = [
  {
    id: "opening",
    title: "A clear question",
    subtitle: "Start with the idea the learner needs to understand",
    bullets: ["Introduce the topic", "State the learning objective"],
    narration: "Begin with a concise explanation of the question.",
    durationInFrames: 150,
    visualKind: "title",
    layout: "hero-title",
    accent: "#7aa7ff"
  },
  {
    id: "process",
    title: "Break it into steps",
    subtitle: "Show the relationship, not just a paragraph",
    bullets: ["Input", "Transformation", "Outcome"],
    narration: "Explain each stage and how it leads to the next.",
    durationInFrames: 210,
    visualKind: "process",
    layout: "diagram-visual",
    diagramType: "flowchart",
    accent: "#55c7ad"
  },
  {
    id: "recap",
    title: "Remember the essentials",
    bullets: ["Summarize the central concept", "Connect it to the learning objective"],
    narration: "Close by reinforcing the most important points.",
    durationInFrames: 150,
    visualKind: "concept",
    layout: "recap-checklist",
    accent: "#f2bd68"
  }
];
