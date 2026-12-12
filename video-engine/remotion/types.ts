export type VisualKind = "title" | "concept" | "process" | "quote" | "data";
export type DiagramStyle = "flowchart" | "comparison" | "timeline" | "cards";
export type SceneLayout =
  | "hero-title"
  | "split-media"
  | "fullscreen-cinematic"
  | "diagram-visual"
  | "quote-spotlight"
  | "recap-checklist";
export type AspectRatio = "16:9" | "9:16" | "1:1";

export type VisualLayer = {
  id: string; kind: "text" | "callout" | "shape" | "image" | "sticker"; text: string;
  x: number; y: number; width: number; height: number; fontSize: number; color: string;
  backgroundColor: string; opacity: number; rotation: number; zIndex: number;
  align: "start" | "center" | "end"; visible?: boolean; locked?: boolean;
};

export type CaptionCue = {
  startMs: number;
  endMs: number;
  text: string;
};

export type GrammarVisual = {
  stage: "title" | "usage" | "formula" | "affirmative" | "negative" | "question" | "spelling" | "keywords" | "practice";
  translations: string[];
  answer?: { english: string; arabic: string; revealAtMs: number };
};

export type VideoScene = {
  grammarVisual?: GrammarVisual;
  id: string;
  title: string;
  subtitle?: string;
  bullets: string[];
  narration?: string;
  durationInFrames: number;
  visualKind: VisualKind;
  layout?: SceneLayout;
  diagramType?: DiagramStyle;
  background?: "navy" | "blue" | "light" | "dark";
  accent?: string;
  overlayOpacity?: number;
  fontScale?: "sm" | "md" | "lg" | "xl";
  textAlign?: "start" | "center";
  mediaFit?: "cover" | "contain";
  chapterId?: string;
  audioSrc?: string;
  mediaSrc?: string;
  mediaType?: "image" | "video";
  captions?: CaptionCue[];
  showCaptions?: boolean;
  layers?: VisualLayer[];
  theme?: { background: string; surface: string; foreground: string; muted: string; accent: string; rule: string; diagramPalette: string[] };
  transition?: "fade" | "slide" | "zoom" | "wipe" | "none";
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
