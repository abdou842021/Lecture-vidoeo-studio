export type VisualKind = "title" | "concept" | "process" | "quote" | "data";
export type DiagramStyle = "flowchart" | "comparison" | "timeline" | "cards";
export type DiagramNode = { id: string; label: string; x?: number; y?: number };
export type DiagramEdge = { from: string; to: string; label?: string };
export type SceneDiagram = { nodes: DiagramNode[]; edges: DiagramEdge[] };
export type VisualCue = { atMs: number; kind: "show-title" | "show-bullet" | "highlight-node" | "show-caption"; target?: string; text?: string };
export type GrammarStage = "title" | "usage" | "formula" | "affirmative" | "negative" | "question" | "spelling" | "keywords" | "practice";
export type GrammarVisual = { stage: GrammarStage; translations: string[]; answer?: { english: string; arabic: string; revealAtMs: number } };
export type SceneLayout =
  | "hero-title"
  | "split-media"
  | "fullscreen-cinematic"
  | "diagram-visual"
  | "quote-spotlight"
  | "recap-checklist";
export type AspectRatio = "16:9" | "9:16" | "1:1";
export type MotionKeyframe = { at: number; x: number; y: number; scale: number; opacity: number };

export type SceneVisualLayer = {
  id: string;
  kind: "text" | "callout";
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  color: string;
  backgroundColor: string;
  opacity: number;
  rotation: number;
  zIndex: number;
  align: "left" | "center" | "right";
};

export type CaptionCue = {
  startMs: number;
  endMs: number;
  text: string;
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
  /** Explicit semantic graph; keeps relationships separate from decorative bullet text. */
  diagram?: SceneDiagram;
  cues?: VisualCue[];
  /** Structured bilingual grammar lesson mode; optional for non-language lessons. */
  grammarVisual?: GrammarVisual;
  background?: "navy" | "blue" | "light" | "dark";
  themeId?: "clear-light" | "calm-blue" | "high-contrast" | "dark-lecture";
  accent?: string;
  overlayOpacity?: number;
  motionKeyframes?: MotionKeyframe[];
  audioVolume?: number;
  audioFadeInFrames?: number;
  audioFadeOutFrames?: number;
  transitionDurationFrames?: number;
  captionTheme?: "solid" | "outline" | "highlight";
  fontScale?: "sm" | "md" | "lg" | "xl";
  textAlign?: "start" | "center";
  mediaFit?: "cover" | "contain";
  chapterId?: string;
  audioSrc?: string;
  mediaSrc?: string;
  mediaType?: "image" | "video";
  /** Portable source attribution; never contains temporary or signed media URLs. */
  assetName?: string;
  assetAuthor?: string;
  assetAuthorUrl?: string;
  assetProvider?: string;
  assetSourceUrl?: string;
  assetLicense?: string;
  assetLicenseUrl?: string;
  captions?: CaptionCue[];
  showCaptions?: boolean;
  transition?: "fade" | "slide" | "zoom" | "wipe" | "none";
  /** Optional editable overlays; omitted in legacy projects. */
  layers?: SceneVisualLayer[];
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
