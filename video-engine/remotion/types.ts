export type VisualKind = "title" | "concept" | "process" | "quote" | "data";
export type DiagramStyle = "flowchart" | "comparison" | "timeline" | "cards";
export type AspectRatio = "16:9" | "9:16" | "1:1";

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
  diagramType?: DiagramStyle;
  background?: "navy" | "blue" | "light" | "dark";
  accent?: string;
  chapterId?: string;
  audioSrc?: string;
  mediaSrc?: string;
  mediaType?: "image" | "video";
  captions?: CaptionCue[];
  showCaptions?: boolean;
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
    accent: "#f2bd68"
  }
];
