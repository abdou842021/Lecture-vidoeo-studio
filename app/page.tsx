"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import DocumentReader, { type GeneratedScene } from "@/components/DocumentReader";
import FreeMediaLibrary, { type FreeMediaAsset } from "@/components/FreeMediaLibrary";
import LectureBeautifierWorkspace from "@/components/LectureBeautifierWorkspace";
import { buildProjectSrt, buildProjectVtt, buildSceneChapters } from "@/lib/subtitles";
import { STYLE_PRESETS } from "@/lib/style-presets";
import {
  AudioLines, Captions, ChevronDown, ChevronRight, CircleHelp, Clapperboard,
  Clock3, Copy, Download, FileAudio, FileImage, Film, FolderOpen, Grid2X2,
  ImagePlus, Layers3, LayoutDashboard, Library, Link2, LoaderCircle, MoreHorizontal, Music2,
  Play, Plus, Scissors, Settings2, Sparkles, Square, Trash2, Type,
  Volume2, WandSparkles, ZoomIn, ZoomOut, Maximize2, Minimize2, ArrowDown, ArrowUp, Undo2, Redo2,
  X, BookOpenText, Bot, FolderKanban, MessageSquarePlus, Check, Merge, LayoutTemplate, Share2, GripVertical, PanelLeft, PanelRight, PanelBottom
} from "lucide-react";

type SceneKind = "title" | "text" | "diagram" | "image" | "video" | "audio" | "caption";
type SceneLayout =
  | "hero-title"
  | "split-media"
  | "fullscreen-cinematic"
  | "diagram-visual"
  | "quote-spotlight"
  | "recap-checklist";
type DiagramStyle = "flowchart" | "comparison" | "timeline" | "cards" | "concept-map" | "table" | "chart" | "hierarchy" | "venn" | "matrix" | "quiz" | "vocabulary" | "pyramid" | "steps" | "waveform";
type AspectRatio = "16:9" | "9:16" | "1:1";
type TransitionKind = "fade" | "slide" | "zoom" | "wipe" | "flip" | "push" | "none";
type CaptionCue = { startMs: number; endMs: number; text: string };
type VisualCueKind = "highlight" | "arrow" | "zoom" | "fade_in" | "underline";
type VisualCue = { type: VisualCueKind; target: string; startWord?: number; endWord?: number; startMs?: number; endMs?: number };

type SceneLayerAnimation = "none" | "fade" | "slide" | "zoom";

type SceneLayer = {
  id: number;
  kind: "image" | "text" | "shape";
  x: number;
  y: number;
  width: number;
  text?: string;
  assetUrl?: string;
  assetName?: string;
  fontSize?: number;
  color?: string;
  opacity?: number;
  animation?: SceneLayerAnimation;
  animationDelayMs?: number;
  animationDurationMs?: number;
  blobMask?: boolean;
};

type Scene = {
  id: number;
  title: string;
  duration: string;
  kind: SceneKind;
  layout?: SceneLayout;
  diagramType?: DiagramStyle;
  description: string;
  visualText: string;
  bullets?: string[];
  accentColor?: string;
  overlayOpacity?: number;
  fontScale?: "sm" | "md" | "lg" | "xl";
  textAlign?: "start" | "center";
  mediaFit?: "cover" | "contain";
  mediaMotion?: "none" | "zoom-in" | "zoom-out" | "pan-left" | "pan-right" | "float";
  mediaFilter?: "none" | "vivid" | "cinematic" | "noir" | "warm" | "cool" | "mono";
  mediaQuery?: string;
  assetName?: string;
  assetUrl?: string;
  assetSourceUrl?: string;
  assetProvider?: string;
  assetLicense?: string;
  assetLicenseUrl?: string;
  assetAuthor?: string;
  generatedImageId?: string;
  ttsAudioId?: string;
  ttsAudioUrl?: string;
  ttsVoice?: string;
  narrationVoice?: string;
  narrationRate?: string;
  narrationPitch?: string;
  audioDurationSec?: number;
  narrationVolume?: number;
  audioFadeInSec?: number;
  audioFadeOutSec?: number;
  captions?: CaptionCue[];
  wordTimings?: Array<{ w: string; startMs: number; endMs: number }>;
  visualCues?: VisualCue[];
  terms?: Array<{ term: string; meaning?: string; imageUrl?: string }>;
  sourceRef?: string;
  layers?: SceneLayer[];
  captionPosition?: "bottom" | "top";
  captionSize?: "sm" | "md" | "lg";
  captionKaraoke?: boolean;
  captionStyle?: "pill" | "big" | "tiktok";
  lowerThird?: boolean;
  lowerThirdText?: string;
  lowerThirdSubtext?: string;
  showCaptions?: boolean;
  badge?: string;
  background: string;
  transition: TransitionKind;
};

type SavedProjectRecord = {
  id: string;
  name: string;
  aspectRatio: AspectRatio;
  showCaptions: boolean;
  musicVolume: number;
  musicFadeInSec?: number;
  musicFadeOutSec?: number;
  quality?: "1080p" | "720p";
  defaultVoice?: string;
  defaultRate?: string;
  defaultPitch?: string;
  scenes: Scene[];
  updatedAt: string;
};

const ACCENT_SWATCHES = ["#82aaff", "#55c7ad", "#f2bd68", "#f472b6", "#a78bfa", "#38bdf8", "#dc2626", "#f59e0b", "#b91c1c"];

const CANVA_TEMPLATES: Array<{
  key: string;
  layout: SceneLayout;
  name: string;
  hint: string;
  kind: SceneKind;
  diagramType?: DiagramStyle;
  background: string;
  accentColor: string;
  transition?: Scene["transition"];
  mediaMotion?: Scene["mediaMotion"];
  duration?: string;
  visualText?: string;
  bullets?: string[];
  captionKaraoke?: boolean;
  badge?: string;
}> = [
  { key: "hero-title", layout: "hero-title", name: "Cover / Hero Title", hint: "Opening hook with centered headline & badge", kind: "title", background: "navy", accentColor: "#82aaff" },
  { key: "split-media", layout: "split-media", name: "Canva 50/50 Split", hint: "Sharp photo/video on one side + key bullets", kind: "image", background: "navy", accentColor: "#38bdf8" },
  { key: "fullscreen-cinematic", layout: "fullscreen-cinematic", name: "Cinematic Fullscreen", hint: "Full-bleed visual with dark scrim & captions", kind: "image", background: "dark", accentColor: "#a78bfa" },
  { key: "diagram-visual", layout: "diagram-visual", name: "Diagram & Process", hint: "Flowchart, comparison, timeline, or cards", kind: "diagram", diagramType: "flowchart", background: "blue", accentColor: "#55c7ad" },
  { key: "quote-spotlight", layout: "quote-spotlight", name: "Rule / Quote Card", hint: "Spotlight card for formulas & definitions", kind: "caption", background: "dark", accentColor: "#f2bd68" },
  { key: "recap-checklist", layout: "recap-checklist", name: "Recap Checklist", hint: "Numbered check-badges for lesson summary", kind: "text", background: "navy", accentColor: "#55c7ad" },
  { key: "shorts-hook", layout: "hero-title", name: "Shorts / Reels Hook", hint: "Vertical-first opening hook — pair with 9:16, fast zoom-in", kind: "title", background: "purple", accentColor: "#f472b6", transition: "zoom", duration: "00:06", mediaMotion: "zoom-in" },
  { key: "youtube-lesson", layout: "split-media", name: "YouTube Lesson Scene", hint: "Photo with slow zoom + bullets — classic explainer scene", kind: "image", background: "navy", accentColor: "#38bdf8", transition: "slide", mediaMotion: "zoom-in" },
  { key: "process-story", layout: "diagram-visual", name: "Process Story", hint: "Step-by-step flowchart revealed with the narration", kind: "diagram", diagramType: "flowchart", background: "blue", accentColor: "#55c7ad", transition: "slide", duration: "00:20" },
  { key: "quote-punch", layout: "quote-spotlight", name: "Quote Punch Card", hint: "Formula or definition spotlight, gentle zoom-out", kind: "caption", background: "dark", accentColor: "#f2bd68", transition: "fade", mediaMotion: "zoom-out" },
  { key: "term-spotlight", layout: "quote-spotlight", name: "Term Spotlight", hint: "One important word big and centered, with definition bullets", kind: "caption", badge: "KEY TERM", background: "paper", accentColor: "#f2bd68", transition: "zoom", visualText: "Your Term Here", bullets: ["Definition: write the simple meaning here", "Example: one everyday example", "Remember: one short memory clue"], captionKaraoke: true, duration: "00:10" },
  { key: "term-vs-example", layout: "diagram-visual", name: "Term vs Example", hint: "Comparison diagram: the term beside a real-life example", kind: "diagram", diagramType: "comparison", background: "blue", accentColor: "#38bdf8", transition: "slide", visualText: "Term vs Example", bullets: ["Term: write the word", "Meaning: one simple definition", "Example: a real-life case", "Example: another quick case"], duration: "00:18" },
  { key: "label-parts", layout: "diagram-visual", name: "Label the Parts", hint: "Hierarchy diagram built from simple labelled levels", kind: "diagram", diagramType: "hierarchy", background: "navy", accentColor: "#55c7ad", transition: "slide", visualText: "Label the Parts", bullets: ["Whole System / Main Part / Small Detail", "Whole System / Main Part / Another Detail", "Whole System / Second Part / Small Detail"], duration: "00:18" },
  { key: "whiteboard-lesson", layout: "diagram-visual", name: "Whiteboard Lesson", hint: "Marker-board style for rules and worked examples", kind: "diagram", diagramType: "flowchart", background: "board", accentColor: "#dc2626", transition: "slide", visualText: "Whiteboard Lesson", bullets: ["Rule: write the rule here", "Example: work it step by step", "Check: why it works"], duration: "00:18", badge: "LESSON" },
  { key: "dual-card", layout: "diagram-visual", name: "Dual Card Explainer", hint: "Diagram card on top + one example sentence card below, changing per step (reel style)", kind: "diagram", diagramType: "flowchart", background: "navy", accentColor: "#f59e0b", transition: "slide", visualText: "Key Idea", bullets: ["First idea appears here", "Second idea builds on it", "Third idea concludes"], duration: "00:18", badge: "EXPLAINER" },
  { key: "vs-compare", layout: "diagram-visual", name: "Versus Comparison", hint: "Two-column purple comparison with the key difference highlighted", kind: "diagram", diagramType: "comparison", background: "purple", accentColor: "#f59e0b", transition: "slide", visualText: "Side by Side", bullets: ["Option A: the first side", "Option B: the second side", "Key difference: what decides between them"], duration: "00:18", badge: "COMPARE" },
  { key: "mistake-fix", layout: "diagram-visual", name: "Mistake vs Fix", hint: "Common error shown then corrected step by step", kind: "diagram", diagramType: "comparison", background: "teal", accentColor: "#f43f5e", transition: "zoom", visualText: "Spot the Mistake", bullets: ["✗ Wrong: the common mistake", "✓ Fix: the corrected form", "Why: the rule that decides it"], duration: "00:18", badge: "WATCH OUT" },
  { key: "number-steps", layout: "diagram-visual", name: "Number Steps", hint: "Chart bars for quantities, trends and rankings", kind: "diagram", diagramType: "chart", background: "navy", accentColor: "#38bdf8", transition: "slide", visualText: "By the Numbers", bullets: ["First part: 40", "Second part: 25", "Third part: 15"], duration: "00:18", badge: "DATA" },
  { key: "cause-effect", layout: "diagram-visual", name: "Cause → Effect", hint: "Cause appears first, then the visible change it produces", kind: "diagram", diagramType: "flowchart", background: "navy", accentColor: "#f59e0b", transition: "slide", visualText: "What It Leads To", bullets: ["Cause: what starts it", "Link: how it pushes forward", "Effect: what changes", "So what: the consequence that matters"], duration: "00:18", badge: "CAUSE → EFFECT" },
  { key: "experiment-result", layout: "diagram-visual", name: "Experiment & Result", hint: "Question, action, visible result, then the conclusion", kind: "diagram", diagramType: "flowchart", background: "board", accentColor: "#dc2626", transition: "slide", visualText: "Try It and See", bullets: ["Question: what happens if…?", "Do: the action, step by step", "Observe: the result you can see", "Conclude: what it means"], duration: "00:20", badge: "TRY IT" },
  { key: "timeline-map", layout: "diagram-visual", name: "Timeline Map", hint: "Events land on a timeline in chronological order", kind: "diagram", diagramType: "timeline", background: "teal", accentColor: "#f59e0b", transition: "slide", visualText: "Over Time", bullets: ["1900: the first event", "1950: the turning point", "2024: where we are today"], duration: "00:18", badge: "TIMELINE" },
  { key: "diagram-build", layout: "diagram-visual", name: "Diagram Build-Up", hint: "Concept map that assembles node by node with the narration", kind: "diagram", diagramType: "concept-map", background: "teal", accentColor: "#38bdf8", transition: "zoom", visualText: "How It Fits Together", bullets: ["Center idea: the main concept", "Part one: a connected piece", "Part two: another connected piece", "Part three: how they relate"], duration: "00:18", badge: "BUILD-UP" },
  { key: "pyramid-build", layout: "diagram-visual", name: "Priority Pyramid", hint: "Layered levels from the apex (most important) to the base, revealed top-down", kind: "diagram", diagramType: "pyramid", background: "purple", accentColor: "#a78bfa", transition: "flip", visualText: "Most Important First", bullets: ["Top priority: the apex goal", "Second level: key goals", "Third level: supporting tasks", "Base level: routine basics"], duration: "00:18", badge: "PYRAMID" },
  { key: "steps-chain", layout: "diagram-visual", name: "Steps Chain", hint: "Linked numbered steps flowing in reading order — the sequence itself is the point", kind: "diagram", diagramType: "steps", background: "teal", accentColor: "#55c7ad", transition: "push", visualText: "Step by Step", bullets: ["First: understand the idea", "Second: practice it", "Third: apply it yourself", "Finally: review and check"], duration: "00:18", badge: "STEPS" },
  { key: "audio-waveform", layout: "diagram-visual", name: "Audio Waveform", hint: "Animated bars synced to the narration progress — energy and emphasis visualised, key phrases as chips", kind: "diagram", diagramType: "waveform", background: "dark", accentColor: "#f472b6", transition: "fade", visualText: "Feel the Rhythm", bullets: ["Key phrase one", "Key phrase two", "Key phrase three"], duration: "00:12", badge: "WAVE" },
  { key: "quiet-narration", layout: "split-media", name: "Quiet Narration", hint: "Calm static text scene for reflection — no motion, let the words land", kind: "text", background: "light", accentColor: "#4f75c9", transition: "fade", mediaMotion: "none", visualText: "Pause and Think", bullets: ["One idea to sit with", "A short clarifying line", "A question to carry forward"], duration: "00:15", badge: "QUIET" },
  { key: "quiz-card", layout: "diagram-visual", name: "Quiz Question", hint: "Question card + options, correct choice marked ✓, answer explanation last", kind: "diagram", diagramType: "quiz", background: "light", accentColor: "#ec4899", transition: "zoom", visualText: "Quick Check", bullets: ["Your question here?", "Option A", "✓ Option B (correct)", "Option C", "Answer: Option B — because it matches the rule"], duration: "00:20", badge: "QUIZ" },
  { key: "vocab-cards", layout: "diagram-visual", name: "Vocabulary Cards", hint: "Word list as picture cards — every term with its own small image", kind: "diagram", diagramType: "vocabulary", background: "paper", accentColor: "#ec4899", transition: "zoom", visualText: "Key Words", bullets: ["rabbit: أرنب", "book: كتاب", "garden: حديقة", "window: نافذة"], duration: "00:20", badge: "VOCAB" }
];

type VisualStyle = {
  key: string;
  name: string;
  hint: string;
  swatch: string;
  backgroundFor: (scene: Scene, index: number) => Scene["background"];
  accentColor: string;
  transitionFor: (scene: Scene, index: number) => Scene["transition"];
  mediaMotion: Scene["mediaMotion"];
};

// Whole-project visual styles (inspired by multi-style generators such as
// Open Sourcebook, implemented natively over our own backgrounds/motion):
// applying a style restyles every scene coherently at once.
const VISUAL_STYLES: VisualStyle[] = [
  {
    key: "whiteboard", name: "Whiteboard Course", hint: "Marker board everywhere — rules and worked examples", swatch: "#f4f6ec",
    backgroundFor: () => "board", accentColor: "#dc2626", transitionFor: () => "slide", mediaMotion: "float"
  },
  {
    key: "documentary", name: "Cinematic Documentary", hint: "Dark filmic frames, gentle zoom-out, soft fades", swatch: "#202630",
    backgroundFor: (scene) => (scene.kind === "title" ? "navy" : "dark"), accentColor: "#f2bd68", transitionFor: () => "fade", mediaMotion: "zoom-out"
  },
  {
    key: "flat-signals", name: "Bold Reel Signals", hint: "Purple/teal signal colors alternating by scene type, zoom transitions", swatch: "#6d28d9",
    backgroundFor: (scene) => scene.kind === "diagram" ? "purple" : scene.kind === "image" || scene.kind === "video" ? "teal" : scene.kind === "title" ? "purple" : "navy",
    accentColor: "#f59e0b", transitionFor: (scene, index) => (scene.kind === "title" ? "zoom" : index % 2 === 0 ? "slide" : "zoom"), mediaMotion: "zoom-in"
  },
  {
    key: "paper-notebook", name: "Paper Notebook", hint: "Cream dotted paper, calm fades, minimal motion", swatch: "#f7f1dd",
    backgroundFor: () => "paper", accentColor: "#b91c1c", transitionFor: () => "fade", mediaMotion: "none"
  },
  // NotebookLM / Gemini Notebook Video Overview visual styles, mapped onto
  // our existing backgrounds/motion (original implementations, no assets).
  {
    key: "classic", name: "Classic", hint: "Clean navy/blue professional look, soft fades", swatch: "#1b3b82",
    backgroundFor: (scene) => (scene.kind === "title" ? "navy" : "blue"), accentColor: "#82aaff", transitionFor: () => "fade", mediaMotion: "zoom-in"
  },
  {
    key: "watercolor", name: "Watercolor", hint: "Soft washed paper tones, gentle floating media", swatch: "#99d5cf",
    backgroundFor: (scene) => (scene.kind === "image" || scene.kind === "video" ? "light" : "paper"), accentColor: "#0d9488", transitionFor: () => "fade", mediaMotion: "float"
  },
  {
    key: "retro-print", name: "Retro Print", hint: "Vintage cream print with deep-red accents, bold zooms", swatch: "#f3e5c8",
    backgroundFor: () => "paper", accentColor: "#991b1b", transitionFor: () => "zoom", mediaMotion: "zoom-out"
  },
  {
    key: "heritage", name: "Heritage", hint: "Warm earthy paper tones alternating by scene, calm slides", swatch: "#e7dbc3",
    backgroundFor: (_scene, index) => (index % 2 === 0 ? "paper" : "light"), accentColor: "#854d0e", transitionFor: () => "slide", mediaMotion: "float"
  },
  {
    key: "paper-craft", name: "Paper-Craft", hint: "Layered cut-paper colors per scene type, floating pieces", swatch: "#14b8a6",
    backgroundFor: (scene) => scene.kind === "diagram" ? "teal" : scene.kind === "image" || scene.kind === "video" ? "purple" : scene.kind === "title" ? "paper" : "light", accentColor: "#f59e0b", transitionFor: () => "slide", mediaMotion: "float"
  },
  {
    key: "kawaii", name: "Kawaii", hint: "Soft pastel light scenes, pink accents, playful zooms", swatch: "#fbd3e6",
    backgroundFor: (scene) => (scene.kind === "diagram" ? "paper" : "light"), accentColor: "#ec4899", transitionFor: () => "zoom", mediaMotion: "float"
  },
  {
    key: "anime", name: "Anime", hint: "Vivid purple/teal frames, pink accents, energetic zooms", swatch: "#7c3aed",
    backgroundFor: (scene) => scene.kind === "diagram" ? "purple" : scene.kind === "image" || scene.kind === "video" ? "teal" : scene.kind === "title" ? "navy" : "purple", accentColor: "#f472b6", transitionFor: () => "zoom", mediaMotion: "pan-right"
  },
  {
    key: "sticker-pop", name: "Sticker Pop", hint: "Neo-brutalist sticker cards on dotted cream paper, per-scene pastel colors", swatch: "#f9a8d4",
    backgroundFor: (scene) => (scene.kind === "image" || scene.kind === "video" ? "light" : "paper"), accentColor: "#ec4899", transitionFor: () => "zoom", mediaMotion: "float"
  },
  {
    key: "sketch-note", name: "Sketch Note", hint: "Hand-drawn notebook feel: paper sheets, ink-slate accents, gentle pans", swatch: "#e8e3d3",
    backgroundFor: (_scene, index) => (index % 2 === 0 ? "board" : "paper"), accentColor: "#334155", transitionFor: () => "slide", mediaMotion: "pan-left"
  },
  {
    key: "scientific", name: "Scientific", hint: "Clean lab look: pale surfaces, precise teal accents, measured zooms", swatch: "#ccfbf1",
    backgroundFor: (scene) => (scene.kind === "title" ? "light" : schemeForScientific(scene.kind)), accentColor: "#0f766e", transitionFor: () => "fade", mediaMotion: "zoom-in"
  }
];

function schemeForScientific(kind: Scene["kind"]): Scene["background"] {
  return kind === "diagram" ? "light" : kind === "image" || kind === "video" ? "paper" : "light";
}

// JSON style presets (config/styles/*.json): same files the CLI and API use.
const JSON_STYLE_PRESETS: VisualStyle[] = STYLE_PRESETS.map((preset) => ({
  key: preset.key,
  name: preset.name,
  hint: preset.description,
  swatch: preset.accentColor,
  backgroundFor: (scene) => (preset.backgroundFor[scene.kind] ?? "navy") as Scene["background"],
  accentColor: preset.accentColor,
  transitionFor: () => preset.transition,
  mediaMotion: preset.mediaMotion
}));

const ALL_VISUAL_STYLES: VisualStyle[] = [...VISUAL_STYLES, ...JSON_STYLE_PRESETS];

const VOICE_OPTIONS = [
  { id: "auto", label: "Free Microsoft Edge Neural (Auto)" },
  { id: "groq:noura", label: "Groq Orpheus — نورة (عربي طبيعي)" },
  { id: "groq:fahad", label: "Groq Orpheus — فهد (عربي طبيعي)" },
  { id: "groq:diana", label: "Groq Orpheus — Diana (Natural EN)" },
  { id: "groq:troy", label: "Groq Orpheus — Troy (Natural EN)" },
  { id: "ar-SA-ZariyahNeural", label: "Edge Neural — زارية (العربية)" },
  { id: "ar-SA-HamedNeural", label: "Edge Neural — حامد (العربية)" },
  { id: "ar-EG-SalmaNeural", label: "Edge Neural — سلمى (مصر)" },
  { id: "ar-DZ-AminaNeural", label: "Edge Neural — أمينة (الجزائر)" },
  { id: "en-US-AriaNeural", label: "Edge Neural — Aria (English US)" },
  { id: "en-US-GuyNeural", label: "Edge Neural — Guy (English US)" },
  { id: "fr-FR-DeniseNeural", label: "Edge Neural — Denise (Français)" }
];

const initialScenes: Scene[] = [
  { id: 1, title: "Introduction", duration: "00:12", kind: "title", layout: "hero-title", description: "Introduce the central question and learning objective.", visualText: "Ideas made understandable.", background: "navy", transition: "fade", accentColor: "#82aaff" },
  { id: 2, title: "Core concept", duration: "00:28", kind: "diagram", layout: "diagram-visual", diagramType: "flowchart", description: "Explain the main idea with a clear visual model.", visualText: "Main concept → supporting ideas", bullets: ["Core Concept", "Visual Model", "Real Example"], background: "blue", transition: "slide", accentColor: "#55c7ad" },
  { id: 3, title: "How it works", duration: "00:34", kind: "image", layout: "split-media", description: "Break the process into a sequence of simple steps.", visualText: "Step 1  →  Step 2  →  Step 3", bullets: ["Observe the input", "Apply the rule", "Verify the result"], background: "light", transition: "zoom", accentColor: "#38bdf8" },
  { id: 4, title: "Key takeaways", duration: "00:18", kind: "text", layout: "recap-checklist", description: "Review the most important points.", visualText: "Remember the essential ideas.", bullets: ["Clear mental model", "Practical examples", "Ready to apply"], background: "navy", transition: "fade", accentColor: "#f2bd68" }
];

const PRESENT_CONTINUOUS_SCENES: Scene[] = [
  { id: 101, title: "Introduction", duration: "00:10", kind: "title", layout: "hero-title", description: "Welcome to our English grammar lesson on the Present Continuous tense. Today we will learn when to use it, how to form sentences, negatives, and questions.", visualText: "Present Continuous Tense", background: "navy", transition: "fade", accentColor: "#82aaff" },
  { id: 102, title: "When Do We Use It?", duration: "00:12", kind: "diagram", layout: "diagram-visual", diagramType: "cards", description: "Use the Present Continuous for actions happening right now at the moment of speaking, temporary situations around now, and planned near-future arrangements.", visualText: "Actions happening right now", bullets: ["Actions right now", "Temporary situations", "Near-future plans"], background: "blue", transition: "slide", accentColor: "#55c7ad" },
  { id: 103, title: "Sentence Structure", duration: "00:12", kind: "diagram", layout: "diagram-visual", diagramType: "flowchart", description: "Form the affirmative with the subject, followed by am, is, or are, plus the base verb ending in i-n-g. Use am with I, is with he, she, or it, and are with you, we, or they.", visualText: "Subject + am / is / are + Verb-ing", bullets: ["Subject (I / He / They)", "am / is / are", "Base Verb + ing"], background: "navy", transition: "zoom", accentColor: "#82aaff" },
  { id: 104, title: "Everyday Examples", duration: "00:11", kind: "text", layout: "recap-checklist", description: "For example: I am studying English right now. She is reading a book in the library. They are playing football in the park.", visualText: "I am studying · She is reading · They are playing", bullets: ["I am studying English now", "She is reading a book", "They are playing football"], background: "light", transition: "fade", accentColor: "#38bdf8" },
  { id: 105, title: "Negative Form", duration: "00:10", kind: "diagram", layout: "diagram-visual", diagramType: "comparison", description: "To make a negative sentence, simply add not after am, is, or are. For example: I am not sleeping. He is not watching television.", visualText: "Subject + am / is / are + NOT + Verb-ing", bullets: ["Affirmative: She is working", "Negative: She is not working"], background: "dark", transition: "wipe", accentColor: "#f2bd68" },
  { id: 106, title: "Question Form", duration: "00:11", kind: "diagram", layout: "diagram-visual", diagramType: "timeline", description: "To ask a question, move am, is, or are before the subject. Are you listening carefully? Is she working on the project today?", visualText: "Am / Is / Are + Subject + Verb-ing?", bullets: ["Start with Am / Is / Are", "Add the Subject", "Finish with Verb-ing?"], background: "blue", transition: "slide", accentColor: "#55c7ad" },
  { id: 107, title: "Conclusion & Review", duration: "00:10", kind: "caption", layout: "quote-spotlight", description: "Remember the formula: am, is, or are plus verb-ing. Try writing three sentences describing what is happening around you right now.", visualText: "Practice: What are you doing right now?", background: "navy", transition: "fade", accentColor: "#f2bd68" }
];

const toolItems = [
  { label: "Select", icon: LayoutDashboard, hint: "Select and edit an existing scene." },
  { label: "Templates", icon: LayoutTemplate, hint: "Apply Canva-style scene layouts." },
  { label: "Text", icon: Type, hint: "Add a title or explanatory text scene." },
  { label: "Media", icon: ImagePlus, hint: "Attach an image or video file to the selected scene." },
  { label: "Diagram", icon: Grid2X2, hint: "Create a diagram scene with editable explanatory content." },
  { label: "Audio", icon: AudioLines, hint: "Attach narration audio to the selected scene." },
  { label: "Captions", icon: Captions, hint: "Add a caption scene and edit its displayed text." }
];

function durationSeconds(value: string) {
  const match = /^(\d{1,4}):(\d{2})$/.exec(value);
  if (!match) return 15;
  const minutes = Number(match[1]);
  const seconds = Number(match[2]);
  if (!Number.isSafeInteger(minutes) || seconds > 59) return 15;
  return Math.max(1, minutes * 60 + seconds);
}

// Effective scene length used by the renderer/CLI/subtitles:
// max(manual duration, narration audio + 0.4s pad) at 30fps frames.
// Transport totals and the pre-export checklist use this same value so
// the displayed total always matches the exported MP4 length.
function effectiveSceneSeconds(scene: Scene): number {
  const manual = durationSeconds(scene.duration);
  const audio = Number(scene.audioDurationSec);
  if (!Number.isFinite(audio) || audio <= 0) return manual;
  return Math.max(manual, Math.ceil((audio + 0.4) * 30) / 30);
}

// Mirrors MEDIA_FILTERS in video-engine/remotion/EducationalVideo.tsx so
// the editor preview matches the rendered MP4 color preset.
function mediaFilterCss(filter?: Scene["mediaFilter"]): string {
  switch (filter) {
    case "vivid": return "saturate(1.35) contrast(1.08)";
    case "cinematic": return "contrast(1.12) saturate(0.92) sepia(0.18)";
    case "noir": return "grayscale(1) contrast(1.15)";
    case "warm": return "sepia(0.32) saturate(1.15) hue-rotate(-8deg)";
    case "cool": return "saturate(1.05) hue-rotate(12deg)";
    case "mono": return "grayscale(1)";
    default: return "";
  }
}

function formatDuration(total: number) {
  const safe = Math.max(1, Math.round(total));
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}

// The playhead legitimately starts at zero, unlike a scene duration.
function formatPlayhead(total: number) {
  const safe = Math.max(0, Math.floor(total));
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}

function formatCueTime(ms: number) {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  return `${String(Math.floor(totalSec / 60)).padStart(2, "0")}:${String(totalSec % 60).padStart(2, "0")}`;
}

function activeWordIndexAt(text: string, startMs: number, endMs: number, currentMs: number): number {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length < 2) return -1;
  const totalChars = words.reduce((sum, word) => sum + word.length, 0) || 1;
  const progress = Math.max(0, Math.min(1, (currentMs - startMs) / Math.max(1, endMs - startMs)));
  let cursor = progress * totalChars;
  for (let index = 0; index < words.length; index += 1) {
    cursor -= words[index].length;
    if (cursor <= 0) return index;
  }
  return words.length - 1;
}

function highlightTerm(text: string, title: string, accent: string) {
  const keywords = new Set(title.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, " ").split(/\s+/).filter((w) => w.length >= 4));
  if (!keywords.size) return text;
  return text.split(/(\s+)/).map((part, i) =>
    keywords.has(part.trim().toLowerCase().replace(/[^\p{L}\p{N}-]/gu, ""))
      ? <span key={i} style={{ color: accent, fontWeight: 800 }}>{part}</span>
      : <span key={i}>{part}</span>
  );
}

function kineticWords(text: string, accent: string) {
  const words = text.split(/\s+/).filter(Boolean);
  const keyIndex = words.reduce((best, word, i) => (word.length > words[best].length ? i : best), 0);
  return words.map((word, i) => (
    <span key={i} className="kinetic-word" style={{ animationDelay: `${i * 90}ms`, color: i === keyIndex && words.length > 1 ? accent : undefined }}>
      {word}{i < words.length - 1 ? "\u00A0" : ""}
    </span>
  ));
}

function captionWithHighlight(text: string, cue: CaptionCue, currentMs: number, accent: string, dimFuture = false) {
  const activeIndex = activeWordIndexAt(text, cue.startMs, cue.endMs, currentMs);
  const parts = text.split(/(\s+)/);
  let wordIndex = -1;
  return parts.map((part, index) => {
    if (!part.trim()) return part;
    wordIndex += 1;
    return wordIndex === activeIndex
      ? <span key={index} style={{ color: accent, display: "inline-block", transform: "scale(1.1)", marginInline: "0.12em" }}>{part}</span>
      : dimFuture && wordIndex > activeIndex
        ? <span key={index} style={{ opacity: 0.28 }}>{part}</span>
      : <span key={index}>{part}</span>;
  });
}

function hasArabicText(value: string) {
  return /[\u0600-\u06FF]/.test(value);
}

// Subtitle (visualText) colors mirror the Remotion BACKGROUNDS theme map so
// the preview headline block matches the rendered MP4: headline = title,
// subtitle line = visualText (quote-spotlight headlines the visualText).
const SUBTITLE_COLORS: Record<string, string> = { navy: "#c6d8f4", blue: "#dceaff", light: "#3f577a", dark: "#c2ccdc", teal: "#ccfbf1", purple: "#ede9fe", board: "#dc2626", paper: "#b91c1c" };
function subtitleColorFor(background?: string) { return SUBTITLE_COLORS[background || "navy"] || "#c6d8f4"; }

function normalizeScenes(input: unknown): Scene[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<number>();
  let maxId = 0;
  const out: Scene[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object") continue;
    const s = raw as Record<string, any>;
    let id = Number(s.id);
    if (!Number.isSafeInteger(id) || id <= 0 || seen.has(id)) { maxId += 1; id = maxId; }
    seen.add(id);
    maxId = Math.max(maxId, id);
    const bullets = Array.isArray(s.bullets) ? s.bullets.filter((b: any) => b !== null && b !== undefined).map((b: any) => String(b)).filter(Boolean) : undefined;
    const captions = Array.isArray(s.captions)
      ? s.captions
          .filter((c: any) => Number.isFinite(Number(c?.startMs)) && Number.isFinite(Number(c?.endMs)) && typeof c?.text === "string")
          .map((c: any) => ({ startMs: Math.max(0, Number(c.startMs)), endMs: Math.max(0, Number(c.endMs)), text: String(c.text) }))
          .sort((a, b) => a.startMs - b.startMs)
      : undefined;
    const validDuration = typeof s.duration === "string" && /^\d{1,4}:\d{2}$/.test(s.duration) && Number(s.duration.split(":")[1]) <= 59 ? s.duration : "00:15";
    const layerIds = new Set<number>();
    const layers = Array.isArray(s.layers)
      ? s.layers
          .filter((l: any) => l && typeof l === "object" && ["image", "text", "shape"].includes(String(l.kind)))
          .map((l: any, layerIndex: number) => {
            let layerId = Number(l.id);
            if (!Number.isSafeInteger(layerId) || layerId <= 0 || layerIds.has(layerId)) layerId = layerIndex + 1;
            while (layerIds.has(layerId)) layerId += 1;
            layerIds.add(layerId);
            return {
              ...l,
              id: layerId,
              kind: String(l.kind) as SceneLayer["kind"],
              x: Number.isFinite(Number(l.x)) ? Number(l.x) : 10,
              y: Number.isFinite(Number(l.y)) ? Number(l.y) : 10,
              width: Number.isFinite(Number(l.width)) ? Number(l.width) : 40,
              ...(l.animation !== undefined ? { animation: ["none", "fade", "slide", "zoom"].includes(String(l.animation)) ? String(l.animation) as SceneLayerAnimation : "none" as SceneLayerAnimation } : {}),
              ...(l.animationDelayMs !== undefined ? { animationDelayMs: Number.isFinite(Number(l.animationDelayMs)) ? Math.max(0, Number(l.animationDelayMs)) : 0 } : {}),
              ...(l.animationDurationMs !== undefined ? { animationDurationMs: Number.isFinite(Number(l.animationDurationMs)) ? Math.max(0, Number(l.animationDurationMs)) : 600 } : {}),
              ...(l.opacity !== undefined ? { opacity: Number.isFinite(Number(l.opacity)) ? Math.max(0, Math.min(1, Number(l.opacity))) : 1 } : {}),
              ...(l.fontSize !== undefined ? { fontSize: Number.isFinite(Number(l.fontSize)) ? Number(l.fontSize) : undefined } : {})
            };
          })
      : undefined;
    out.push({
      ...(s as Scene),
      id,
      title: typeof s.title === "string" && s.title.trim() ? s.title : `Scene ${out.length + 1}`,
      visualText: typeof s.visualText === "string" ? s.visualText : "",
      description: typeof s.description === "string" ? s.description : "",
      duration: validDuration,
      kind: ["title", "text", "diagram", "image", "video", "audio", "caption"].includes(String(s.kind)) ? String(s.kind) as SceneKind : "text",
      layout: ["hero-title", "split-media", "fullscreen-cinematic", "diagram-visual", "quote-spotlight", "recap-checklist"].includes(String(s.layout)) ? String(s.layout) as SceneLayout : undefined,
      diagramType: ["flowchart", "comparison", "timeline", "cards", "concept-map", "table", "chart", "hierarchy", "venn", "matrix", "quiz", "vocabulary", "pyramid", "steps", "waveform"].includes(String(s.diagramType)) ? String(s.diagramType) as DiagramStyle : undefined,
      background: ["navy", "blue", "light", "dark", "paper", "teal", "purple", "board"].includes(String(s.background)) ? String(s.background) : "navy",
      transition: ["fade", "slide", "zoom", "wipe", "flip", "push", "none"].includes(String(s.transition)) ? String(s.transition) as TransitionKind : "fade",
      accentColor: typeof s.accentColor === "string" && /^#[0-9a-f]{6}$/i.test(s.accentColor) ? s.accentColor : undefined,
      mediaMotion: ["none", "zoom-in", "zoom-out", "pan-left", "pan-right", "float"].includes(String(s.mediaMotion)) ? String(s.mediaMotion) as Scene["mediaMotion"] : undefined,
      mediaFilter: ["none", "vivid", "cinematic", "noir", "warm", "cool", "mono"].includes(String(s.mediaFilter)) ? String(s.mediaFilter) as Scene["mediaFilter"] : undefined,
      captionPosition: ["bottom", "top"].includes(String(s.captionPosition)) ? String(s.captionPosition) as Scene["captionPosition"] : undefined,
      captionSize: ["sm", "md", "lg"].includes(String(s.captionSize)) ? String(s.captionSize) as Scene["captionSize"] : undefined,
      captionStyle: ["pill", "big", "tiktok"].includes(String(s.captionStyle)) ? String(s.captionStyle) as Scene["captionStyle"] : undefined,
      captionKaraoke: typeof s.captionKaraoke === "boolean" ? s.captionKaraoke : undefined,
      bullets,
      captions,
      sourceRef: typeof s.sourceRef === "string" ? s.sourceRef.slice(0, 800) : undefined,
      layers
    });
  }
  return out;
}

function sceneBullets(scene?: Scene): string[] {
  if (!scene) return [];
  if (scene.bullets && scene.bullets.length > 0) return scene.bullets;
  return scene.description.split(/[.!?؟؛。\n]+/).map(s => s.trim()).filter(Boolean).slice(0, 4);
}

export default function Home() {
  const [projects, setProjects] = useState<SavedProjectRecord[]>([]);
  // Mirror of projects for the autosave timer: computing the next list
  // outside a state updater keeps a localStorage quota error inside the
  // save try/catch instead of crashing the page during render.
  const projectsRef = useRef<SavedProjectRecord[]>([]);
  useEffect(() => { projectsRef.current = projects; }, [projects]);
  const [currentProjectId, setCurrentProjectId] = useState("default");
  const [scenes, setScenes] = useState<Scene[]>(initialScenes);
  const [activeScene, setActiveScene] = useState(1);
  const [activeTool, setActiveTool] = useState("Select");
  const [playing, setPlaying] = useState(false);
  const [sceneElapsedSec, setSceneElapsedSec] = useState(0);
  const [liveAudioMs, setLiveAudioMs] = useState(0);
  const [playbackNonce, setPlaybackNonce] = useState(0);
  const [exportError, setExportError] = useState("");
  const [renderCapable, setRenderCapable] = useState<boolean | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/health", { cache: "no-store" })
      .then((r) => r.json())
      .then((h) => { if (!cancelled) setRenderCapable(h?.rendering === true); })
      // Fail closed: unknown capability must not silently enable a render
      // button that will 503. null (checking) disables too until resolved.
      .catch(() => { if (!cancelled) setRenderCapable(false); });
    return () => { cancelled = true; };
  }, []);
  const [transitionKey, setTransitionKey] = useState(0);
  const [projectName, setProjectName] = useState("Untitled educational video");
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>("16:9");
  const [exportQuality, setExportQuality] = useState<"1080p" | "720p">("1080p");
  const [showCaptions, setShowCaptions] = useState(true);
  const [musicVolume, setMusicVolume] = useState(0.18);
  const [musicFadeInSec, setMusicFadeInSec] = useState(0);
  const [musicFadeOutSec, setMusicFadeOutSec] = useState(0);
  const [bgMusicFile, setBgMusicFile] = useState<File | undefined>(undefined);
  const [bgMusicUrl, setBgMusicUrl] = useState<string | undefined>(undefined);
  const [bgMusicPlaying, setBgMusicPlaying] = useState(false);
  const [beautifierScriptText, setBeautifierScriptText] = useState("");
  const [showBeautifier, setShowBeautifier] = useState(false);
  const [showMediaLibrary, setShowMediaLibrary] = useState(false);
  const [showTemplatesModal, setShowTemplatesModal] = useState(false);
  const [showDirectorModal, setShowDirectorModal] = useState(false);
  const [showBridgeModal, setShowBridgeModal] = useState(false);
  const [showProjectsModal, setShowProjectsModal] = useState(false);
  const [showAssistantModal, setShowAssistantModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [showLeftPanel, setShowLeftPanel] = useState(true);
  const [showRightPanel, setShowRightPanel] = useState(true);
  const [showTimelinePanel, setShowTimelinePanel] = useState(true);
  useEffect(() => {
    try {
      setShowLeftPanel(window.localStorage.getItem("lecture-studio-panel-left") !== "0");
      setShowRightPanel(window.localStorage.getItem("lecture-studio-panel-right") !== "0");
      setShowTimelinePanel(window.localStorage.getItem("lecture-studio-panel-timeline") !== "0");
    } catch { /* keep defaults */ }
  }, []);
  useEffect(() => { try { window.localStorage.setItem("lecture-studio-panel-left", showLeftPanel ? "1" : "0"); } catch {} }, [showLeftPanel]);
  useEffect(() => { try { window.localStorage.setItem("lecture-studio-panel-right", showRightPanel ? "1" : "0"); } catch {} }, [showRightPanel]);
  useEffect(() => { try { window.localStorage.setItem("lecture-studio-panel-timeline", showTimelinePanel ? "1" : "0"); } catch {} }, [showTimelinePanel]);
  const [zoom, setZoom] = useState(68);
  const [timelineZoom, setTimelineZoom] = useState(1);
  const [notice, setNotice] = useState("");
  const [saveStatus, setSaveStatus] = useState<"loading" | "saving" | "saved" | "error">("loading");
  const [hydrated, setHydrated] = useState(false);
  const [storageUsage, setStorageUsage] = useState({ bytes: 0, pct: 0 });
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportJobId, setExportJobId] = useState("");
  const [selectedVoice, setSelectedVoice] = useState("auto");
  const [selectedRate, setSelectedRate] = useState("+0%");
  const [selectedPitch, setSelectedPitch] = useState("+0Hz");
  const [ttsBusy, setTtsBusy] = useState(false);
  const [voicePreviewBusy, setVoicePreviewBusy] = useState(false);
  const [aiImageBusy, setAiImageBusy] = useState(false);
  const [directorPrompt, setDirectorPrompt] = useState("");
  const [directorLanguage, setDirectorLanguage] = useState("auto");
  const [directorMotionStyle, setDirectorMotionStyle] = useState("dynamic");
  const [directorScenesCount, setDirectorScenesCount] = useState(7);
  const [directorAutoMedia, setDirectorAutoMedia] = useState(true);
  const [directorUseAiImages, setDirectorUseAiImages] = useState(true);
  const [directorAutoVoice, setDirectorAutoVoice] = useState(true);
  const [directorTwoHost, setDirectorTwoHost] = useState(false);
  const [directorBusy, setDirectorBusy] = useState(false);
  const [assistantInstruction, setAssistantInstruction] = useState("");
  const [assistantBusy, setAssistantBusy] = useState(false);
  const [assistantProposal, setAssistantProposal] = useState<{ explanation: string; scope: string; proposedScenes: Scene[]; provider: string } | null>(null);
  const [bridgeInput, setBridgeInput] = useState("");
  const [bridgeBusy, setBridgeBusy] = useState(false);
  const [localOrigin, setLocalOrigin] = useState("");
  const [activeLayerId, setActiveLayerId] = useState<number | null>(null);
  const [editingLayerId, setEditingLayerId] = useState<number | null>(null);
  const [layerReplayNonce, setLayerReplayNonce] = useState(0);
  const [localMediaFiles, setLocalMediaFiles] = useState<Record<number, File>>({});
  const [localAudioFiles, setLocalAudioFiles] = useState<Record<number, File>>({});
  const projectInputRef = useRef<HTMLInputElement>(null);
  const bgMusicInputRef = useRef<HTMLInputElement>(null);
  const bgMusicRef = useRef<HTMLAudioElement>(null);
  const [history, setHistory] = useState<Scene[][]>([]);
  const [future, setFuture] = useState<Scene[][]>([]);
  const mediaRef = useRef<HTMLInputElement>(null);
  const layerImageInputRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLInputElement>(null);
  const previewAudioRef = useRef<HTMLAudioElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const preloadAudioRef = useRef<HTMLAudioElement>(null);
  const resumePositionRef = useRef<{ sceneId: number; sec: number } | null>(null);
  const voiceRegenAttemptedRef = useRef<Set<number>>(new Set());
  const pendingSeekRef = useRef(false);
  const playingRef = useRef(false);
  const editGroupRef = useRef(false);
  const editTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const selected = scenes.find((scene) => scene.id === activeScene) ?? scenes[0];
  const activeIndex = Math.max(0, scenes.findIndex((scene) => scene.id === activeScene));
  const nextScene = activeIndex < scenes.length - 1 ? scenes[activeIndex + 1] : undefined;
  const totalSeconds = useMemo(() => scenes.reduce((sum, scene) => sum + effectiveSceneSeconds(scene), 0), [scenes]);
  const elapsedBeforeSelected = useMemo(
    () => scenes.slice(0, activeIndex).reduce((sum, scene) => sum + effectiveSceneSeconds(scene), 0),
    [scenes, activeIndex]
  );
  const playbackPercent = totalSeconds > 0 ? Math.min(100, ((elapsedBeforeSelected + sceneElapsedSec) / totalSeconds) * 100) : 0;
  const duration = formatDuration(totalSeconds);
  const selectedAudioSrc = selected?.ttsAudioUrl || (selected?.kind === "audio" ? selected.assetUrl : undefined);
  const nextAudioSrc = nextScene?.ttsAudioUrl || (nextScene?.kind === "audio" ? nextScene.assetUrl : undefined);
  const selectedRtl = hasArabicText(`${selected?.visualText ?? ""} ${selected?.description ?? ""} ${selected?.title ?? ""}`);
  const selectedBullets = sceneBullets(selected);
  const diagramMode = selected?.diagramType || "flowchart";
  const chartData = selectedBullets.slice(0, 6).map((item, idx) => {
    const match = /^(.+?)[:=]\s*(-?\d+(?:[.,]\d+)?)\s*(.*)$/.exec(item.trim());
    return match ? { label: match[1].trim(), value: Math.abs(Number(match[2].replace(",", "."))), raw: match[2] } : { label: item, value: idx + 1, raw: String(idx + 1) };
  });
  const chartMax = Math.max(1, ...chartData.map((entry) => entry.value));
  const tableRows = selectedBullets.slice(0, 6).map((item) => item.split("|").map((cell) => cell.trim()));
  const tableCols = Math.max(1, ...tableRows.map((row) => row.length));
  const activeLayer = selected?.layers?.find((layer) => layer.id === activeLayerId) ?? selected?.layers?.[0];
  const resolvedLayout: SceneLayout =
    selected?.layout ??
    (selected?.kind === "diagram" ? "diagram-visual" : selected?.kind === "title" ? "hero-title" : selected?.assetUrl ? "split-media" : "fullscreen-cinematic");

  const activeCaptionCue = useMemo(() => {
    if (!showCaptions || !selected || selected.showCaptions === false) return null;
    if (selected.captions && selected.captions.length > 0) {
      // Mirror the renderer (EducationalVideo activeCaptionCue): a cue is
      // only on screen inside its [startMs, endMs + 250ms] window — not
      // held over gaps, before the first cue, or after the last cue ends —
      // and the newest started cue wins when windows overlap.
      const match = [...selected.captions].reverse().find((cue) => liveAudioMs >= cue.startMs && liveAudioMs <= cue.endMs + 250);
      return match?.text ? match : null;
    }
    return selected.description ? { startMs: 0, endMs: Math.max(1000, durationSeconds(selected.duration) * 1000), text: selected.description } : null;
  }, [showCaptions, selected, liveAudioMs]);

  const activeCaptionText = activeCaptionCue?.text ?? "";

  const liveActiveStep = useMemo(() => {
    const count = Math.max(1, selectedBullets.length);
    const baseSec = selected?.audioDurationSec && selected.audioDurationSec > 1
      ? selected.audioDurationSec
      : durationSeconds(selected?.duration || "00:15");
    const durMs = Math.max(1000, baseSec * 1000);
    return Math.min(count - 1, Math.floor((liveAudioMs / durMs) * count));
  }, [selectedBullets.length, selected?.audioDurationSec, selected?.duration, liveAudioMs]);

  useEffect(() => {
    setTransitionKey((value) => value + 1);
    setSceneElapsedSec(0);
    setLiveAudioMs(0);
    // Layer ids restart at 1 on every scene, so a stale selection from the
    // previous scene would otherwise select a same-numbered layer here.
    setActiveLayerId(null);
    setEditingLayerId(null);
  }, [activeScene]);

  useEffect(() => {
    setLocalOrigin(window.location.origin);
  }, []);

  useEffect(() => {
    const handleStudioKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowSettingsModal(false);
        setShowTemplatesModal(false);
        setShowDirectorModal(false);
        setShowBridgeModal(false);
        setShowProjectsModal(false);
        setShowAssistantModal(false);
        setShowExportModal(false);
        setShowMediaLibrary(false);
        setShowHelpModal(false);
        return;
      }
      const target0 = event.target as HTMLElement | null;
      const typing0 = target0 && (target0.tagName === "INPUT" || target0.tagName === "TEXTAREA" || target0.tagName === "SELECT" || target0.isContentEditable);
      if (!typing0) {
        if (event.key === " " && !(event.ctrlKey || event.metaKey || event.altKey) && target0?.tagName !== "BUTTON") {
          event.preventDefault();
          void playSyncedFullLesson();
          return;
        }
        if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
          const nextIndex = Math.max(0, Math.min(scenes.length - 1, activeIndex + (event.key === "ArrowRight" ? 1 : -1)));
          if (scenes[nextIndex]) setActiveScene(scenes[nextIndex].id);
          return;
        }
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "e") {
          event.preventDefault();
          setShowExportModal(true);
          return;
        }
      }
      if (!(event.ctrlKey || event.metaKey)) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
      const key = event.key.toLowerCase();
      if (key === "z" && !event.shiftKey) {
        event.preventDefault();
        undo();
      } else if ((key === "z" && event.shiftKey) || key === "y") {
        event.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", handleStudioKeyDown);
    return () => window.removeEventListener("keydown", handleStudioKeyDown);
  }, [history, future, scenes, activeIndex, showSettingsModal, showTemplatesModal, showDirectorModal, showBridgeModal, showProjectsModal, showAssistantModal, showExportModal, showMediaLibrary, showHelpModal]);

  useEffect(() => {
    const player = previewAudioRef.current;
    if (player) {
      player.pause();
      player.currentTime = 0;
    }
  }, [activeScene]);

  function sanitizeScenesForStorage(list: Scene[]) {
    return list.map(s => ({
      ...s,
      assetUrl: s.assetUrl?.startsWith("blob:") ? undefined : s.assetUrl,
      ttsAudioUrl: s.ttsAudioUrl?.startsWith("blob:") ? undefined : s.ttsAudioUrl,
      layers: s.layers?.map(layer => ({
        ...layer,
        assetUrl: layer.assetUrl?.startsWith("blob:") ? undefined : layer.assetUrl
      }))
    }));
  }

  // Fallback when a bridge link cannot be loaded (e.g. the project lives on
  // another server instance's temp storage): restore the local workspace
  // instead of leaving the factory-default demo scenes to be autosaved
  // over the saved-projects list. Mirrors the initial local load below.
  function restoreLocalWorkspace(): boolean {
    try {
      const rawList = localStorage.getItem("lecture-studio-projects-v2");
      if (rawList) {
        const parsed = JSON.parse(rawList) as { activeId?: string; items?: SavedProjectRecord[] };
        if (Array.isArray(parsed?.items) && parsed.items.length > 0) {
          setProjects(parsed.items);
          const chosen = parsed.items.find(p => p.id === parsed.activeId) ?? parsed.items[0];
          setCurrentProjectId(chosen.id);
          setProjectName(chosen.name);
          setAspectRatio(chosen.aspectRatio || "16:9");
          setShowCaptions(chosen.showCaptions !== false);
          setMusicVolume(typeof chosen.musicVolume === "number" ? chosen.musicVolume : 0.18);
          setMusicFadeInSec(typeof chosen.musicFadeInSec === "number" && Number.isFinite(chosen.musicFadeInSec) ? Math.max(0, Math.min(30, chosen.musicFadeInSec)) : 0);
          setMusicFadeOutSec(typeof chosen.musicFadeOutSec === "number" && Number.isFinite(chosen.musicFadeOutSec) ? Math.max(0, Math.min(30, chosen.musicFadeOutSec)) : 0);
          if (chosen.quality === "720p" || chosen.quality === "1080p") setExportQuality(chosen.quality);
          if (typeof chosen.defaultVoice === "string") setSelectedVoice(chosen.defaultVoice);
          if (typeof chosen.defaultRate === "string") setSelectedRate(chosen.defaultRate);
          if (typeof chosen.defaultPitch === "string") setSelectedPitch(chosen.defaultPitch);
          const normalizedChosen = normalizeScenes((chosen as { scenes?: unknown }).scenes);
          setScenes(normalizedChosen.length ? normalizedChosen : initialScenes);
          setActiveScene((normalizedChosen[0] || initialScenes[0]).id);
          return true;
        }
      }
      const legacy = localStorage.getItem("lecture-studio-project-v1");
      if (legacy) {
        const parsed = JSON.parse(legacy);
        if (parsed && Array.isArray(parsed.scenes) && parsed.scenes.length) {
          const clean = sanitizeScenesForStorage(parsed.scenes);
          const name = typeof parsed.projectName === "string" ? parsed.projectName : "Untitled educational video";
          setProjects([{ id: "default", name, aspectRatio: "16:9", showCaptions: true, musicVolume: 0.18, musicFadeInSec: 0, musicFadeOutSec: 0, quality: "1080p", defaultVoice: "auto", defaultRate: "+0%", defaultPitch: "+0Hz", scenes: clean, updatedAt: new Date().toISOString() }]);
          setCurrentProjectId("default");
          const normalizedLegacy = normalizeScenes(clean);
          const legacyScenes = normalizedLegacy.length ? normalizedLegacy : initialScenes;
          setScenes(legacyScenes);
          setProjectName(name);
          setActiveScene(legacyScenes[0].id);
          return true;
        }
      }
    } catch { /* Ignore invalid local draft. */ }
    return false;
  }

  async function loadBridgeProject(projectId: string, token: string) {
    setBridgeBusy(true);
    try {
      const url = `/api/bridge/projects/${encodeURIComponent(projectId)}?token=${encodeURIComponent(token)}`;
      const res = await fetch(url, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not load bridge project.");
      if (Array.isArray(data?.project?.scenes) && data.project.scenes.length) {
        const bridgeScenes = normalizeScenes(data.project.scenes);
        if (!bridgeScenes.length) throw new Error("Bridge project contains no usable scenes.");
        setCurrentProjectId(`bridge-${projectId}`);
        setScenes(bridgeScenes);
        setProjectName(String(data.project.name || "AI Bridge Video"));
        setActiveScene(bridgeScenes[0].id);
        setShowCaptions(data.project.showCaptions !== false);
        setAspectRatio(data.project.aspectRatio || "16:9");
        setHistory([]);
        setFuture([]);
        setShowBridgeModal(false);
        setNotice(`Loaded "${data.project.name || "Bridge Video"}" (${data.project.scenes.length} scenes).`);
      }
    } catch (err) {
      const restored = restoreLocalWorkspace();
      const message = err instanceof Error ? err.message : "Failed to load bridge project.";
      setNotice(restored ? `${message} — opened your last local project instead. The ChatGPT link may point to a project stored on another server instance.` : message);
    } finally {
      setHydrated(true);
      setBridgeBusy(false);
    }
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const bridgeId = params.get("bridgeProject");
    const bridgeToken = params.get("token");
    if (bridgeId && bridgeToken) {
      void loadBridgeProject(bridgeId, bridgeToken);
      setSaveStatus("saved");
      return;
    }

    try {
      const rawList = localStorage.getItem("lecture-studio-projects-v2");
      if (rawList) {
        const parsed = JSON.parse(rawList) as { activeId?: string; items?: SavedProjectRecord[] };
        if (Array.isArray(parsed?.items) && parsed.items.length > 0) {
          setProjects(parsed.items);
          const chosen = parsed.items.find(p => p.id === parsed.activeId) ?? parsed.items[0];
          setCurrentProjectId(chosen.id);
          setProjectName(chosen.name);
          setAspectRatio(chosen.aspectRatio || "16:9");
          setShowCaptions(chosen.showCaptions !== false);
          setMusicVolume(typeof chosen.musicVolume === "number" ? chosen.musicVolume : 0.18);
          setMusicFadeInSec(typeof chosen.musicFadeInSec === "number" && Number.isFinite(chosen.musicFadeInSec) ? Math.max(0, Math.min(30, chosen.musicFadeInSec)) : 0);
          setMusicFadeOutSec(typeof chosen.musicFadeOutSec === "number" && Number.isFinite(chosen.musicFadeOutSec) ? Math.max(0, Math.min(30, chosen.musicFadeOutSec)) : 0);
          if (chosen.quality === "720p" || chosen.quality === "1080p") setExportQuality(chosen.quality);
          if (typeof chosen.defaultVoice === "string") setSelectedVoice(chosen.defaultVoice);
          if (typeof chosen.defaultRate === "string") setSelectedRate(chosen.defaultRate);
          if (typeof chosen.defaultPitch === "string") setSelectedPitch(chosen.defaultPitch);
          const normalizedChosen = normalizeScenes((chosen as { scenes?: unknown }).scenes);
          setScenes(normalizedChosen.length ? normalizedChosen : initialScenes);
          setActiveScene((normalizedChosen[0] || initialScenes[0]).id);
          setHydrated(true);
          setSaveStatus("saved");
          return;
        }
      }

      const legacy = localStorage.getItem("lecture-studio-project-v1");
      if (legacy) {
        const parsed = JSON.parse(legacy);
        if (parsed && Array.isArray(parsed.scenes) && parsed.scenes.length) {
          const clean = sanitizeScenesForStorage(parsed.scenes);
          const name = typeof parsed.projectName === "string" ? parsed.projectName : "Untitled educational video";
          const initialRec: SavedProjectRecord = {
            id: "default", name, aspectRatio: "16:9", showCaptions: true, musicVolume: 0.18, musicFadeInSec: 0, musicFadeOutSec: 0,
            quality: "1080p", defaultVoice: "auto", defaultRate: "+0%", defaultPitch: "+0Hz",
            scenes: clean, updatedAt: new Date().toISOString()
          };
          setProjects([initialRec]);
          setCurrentProjectId("default");
          const normalizedLegacy = normalizeScenes(clean);
          const legacyScenes = normalizedLegacy.length ? normalizedLegacy : initialScenes;
          setScenes(legacyScenes);
          setProjectName(name);
          setActiveScene(legacyScenes[0].id);
        }
      }
    } catch { /* Ignore invalid local draft. */ }
    setHydrated(true);
    setSaveStatus("saved");
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== "lecture-studio-projects-v2" || !event.newValue) return;
      try {
        const parsed = JSON.parse(event.newValue) as { items?: SavedProjectRecord[] };
        if (Array.isArray(parsed.items)) setProjects(parsed.items);
      } catch { /* ignore malformed cross-tab update */ }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const saveTimer = window.setTimeout(() => {
    setSaveStatus("saving");
    try {
      const clean = sanitizeScenesForStorage(scenes);
      const currentRecord: SavedProjectRecord = {
        id: currentProjectId,
        name: projectName,
        aspectRatio,
        showCaptions,
        musicVolume,
        musicFadeInSec,
        musicFadeOutSec,
        quality: exportQuality,
        defaultVoice: selectedVoice,
        defaultRate: selectedRate,
        defaultPitch: selectedPitch,
        scenes: clean,
        updatedAt: new Date().toISOString()
      };
      const prevList = projectsRef.current;
      const idx = prevList.findIndex((p) => p.id === currentProjectId);
      const nextList = (idx >= 0 ? prevList.map((p, i) => (i === idx ? currentRecord : p)) : [currentRecord, ...prevList]).slice(0, 20);
      try {
        localStorage.setItem("lecture-studio-projects-v2", JSON.stringify({ activeId: currentProjectId, items: nextList }));
      } catch {
        // Quota full: keep editing in memory with a clear notice instead
        // of throwing (a throw inside a state updater crashes the page).
        setSaveStatus("error");
        setNotice("Browser storage is full (quota) — your work is safe in this tab but cannot autosave. Download a project backup from the Projects menu and delete old saved projects to free space.");
        projectsRef.current = nextList;
        setProjects(nextList);
        return;
      }
      projectsRef.current = nextList;
      setProjects(nextList);
      setSaveStatus("saved");
    } catch {
      setSaveStatus("error");
      setNotice("Local autosave failed or storage is full. Download a project backup.");
    }
    }, 800);
    return () => window.clearTimeout(saveTimer);
  }, [hydrated, currentProjectId, projectName, aspectRatio, showCaptions, musicVolume, musicFadeInSec, musicFadeOutSec, exportQuality, selectedVoice, selectedRate, selectedPitch, scenes]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem("lecture-studio-projects-v2") || "";
      const bytes = new Blob([raw]).size;
      setStorageUsage({ bytes, pct: Math.min(100, Math.round((bytes / (5 * 1024 * 1024)) * 100)) });
    } catch {
      setStorageUsage({ bytes: 0, pct: 0 });
    }
  }, [projects, saveStatus]);

  useEffect(() => {
    if (!bgMusicFile) {
      setBgMusicUrl(undefined);
      setBgMusicPlaying(false);
      return;
    }
    const url = URL.createObjectURL(bgMusicFile);
    setBgMusicUrl(url);
    setBgMusicPlaying(false);
    return () => URL.revokeObjectURL(url);
  }, [bgMusicFile]);

  useEffect(() => {
    if (bgMusicRef.current) bgMusicRef.current.volume = musicVolume;
  }, [musicVolume, bgMusicUrl]);

  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);

  // Keep stock-video preview scenes in sync with the transport instead of
  // autoplay-looping independently of playback state.
  useEffect(() => {
    const v = document.querySelector<HTMLVideoElement>(".video-canvas video");
    if (!v) return;
    if (playing) {
      const resumeAt = Math.min(Math.max(0, sceneElapsedSec), Math.max(0.1, durationSeconds(selected?.duration || "00:15") - 0.1));
      if (Math.abs(v.currentTime - resumeAt) > 1.5) v.currentTime = resumeAt;
      void v.play().catch(() => undefined);
    } else {
      v.pause();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, activeScene]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
      if (event.key === "+" || event.key === "=") setZoom((z) => Math.min(160, z + 5));
      else if (event.key === "-") setZoom((z) => Math.max(40, z - 5));
      else if (event.key === "0") setZoom(68);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Keep the pause position honest: selecting another scene while paused must
  // not show the previous scene's elapsed time.
  useEffect(() => {
    if (playingRef.current) return;
    setSceneElapsedSec(0);
    setLiveAudioMs(0);
    resumePositionRef.current = null;
  }, [activeScene]);

  // Gapless, audio-driven live synchronization (captions + step highlights + seamless transitions).
  // Resumes from the exact pause/seek position inside the current scene instead of restarting it.
  useEffect(() => {
    if (!playing || scenes.length < 1) return;
    const current = scenes.findIndex((scene) => scene.id === activeScene);
    const activeItem = scenes[Math.max(0, current)];
    const targetSec = durationSeconds(activeItem?.duration || "00:15");
    const player = previewAudioRef.current;
    const hasAudio = Boolean(selectedAudioSrc && player);
    const resumeSec = activeItem && resumePositionRef.current?.sceneId === activeItem.id
      ? Math.max(0, Math.min(Math.max(0, targetSec - 0.06), resumePositionRef.current.sec))
      : 0;
    // A seek was already honored by the cleanup that produced this run.
    pendingSeekRef.current = false;

    const advanceToNext = () => {
      if (current >= scenes.length - 1) {
        setPlaying(false);
        setSceneElapsedSec(0);
        setLiveAudioMs(0);
        resumePositionRef.current = null;
      } else {
        setActiveScene(scenes[current + 1].id);
      }
    };

    if (hasAudio && player) {
      let rafId = 0;
      let endTimer: number | undefined;
      let lastBucket = -1;
      const syncFromAudio = () => {
        const ms = (player.currentTime || 0) * 1000;
        const bucket = Math.floor(ms / 100);
        if (bucket !== lastBucket) {
          lastBucket = bucket;
          setLiveAudioMs(ms);
          setSceneElapsedSec(ms / 1000);
        }
        rafId = window.requestAnimationFrame(syncFromAudio);
      };
      let playCancelled = false;
      const onEnded = () => {
        window.cancelAnimationFrame(rafId);
        endTimer = window.setTimeout(advanceToNext, 180);
      };
      const onAudioError = () => {
        window.cancelAnimationFrame(rafId);
        const sceneId = activeItem.id;
        if ((activeItem.ttsAudioId || activeItem.ttsAudioUrl) && !voiceRegenAttemptedRef.current.has(sceneId)) {
          voiceRegenAttemptedRef.current.add(sceneId);
          setNotice(`Voice file for "${activeItem.title}" was not found on this server instance — regenerating it now.`);
          void generateSceneVoice(activeItem).then((data) => {
            if (data) { if (playingRef.current) { setPlaybackNonce((value) => value + 1); setPlaying(true); } }
            else if (playingRef.current) advanceToNext();
          });
          return;
        }
        endTimer = window.setTimeout(advanceToNext, 600);
      };

      const audioLimit = Number.isFinite(player.duration) && player.duration > 0.4
        ? Math.max(0, player.duration - 0.15)
        : resumeSec;
      const startSec = Math.min(resumeSec, audioLimit);
      const applyStartPosition = () => {
        if (!player) return;
        const limit = Number.isFinite(player.duration) && player.duration > 0.4
          ? Math.max(0, player.duration - 0.15)
          : startSec;
        const safeStart = Math.min(startSec, limit);
        player.currentTime = safeStart > 0.25 ? safeStart : 0;
      };
      if (startSec > 0.25) {
        if (player.readyState >= 1) applyStartPosition();
        else player.addEventListener("loadedmetadata", applyStartPosition, { once: true });
        setSceneElapsedSec(startSec);
        setLiveAudioMs(startSec * 1000);
      } else {
        player.currentTime = 0;
      }
      pendingSeekRef.current = false;
      if (player.error) {
        // The src already failed during preload (e.g. voice file stored on
        // another serverless instance): regenerate/advance now instead of
        // spinning forever waiting for events that will never fire again.
        onAudioError();
        return () => { playCancelled = true; pendingSeekRef.current = false; };
      }
      const watchdog = window.setTimeout(() => {
        if (player.paused && player.currentTime < 0.1) onAudioError();
      }, (targetSec + 4) * 1000);
      player.addEventListener("ended", onEnded, { once: true });
      player.addEventListener("error", onAudioError, { once: true });
      rafId = window.requestAnimationFrame(syncFromAudio);
      void player.play().catch((err) => {
        if (playCancelled || (err instanceof Error && err.name === "AbortError")) return;
        if ((activeItem.ttsAudioId || activeItem.ttsAudioUrl) && !voiceRegenAttemptedRef.current.has(activeItem.id)) {
          onAudioError();
          return;
        }
        window.cancelAnimationFrame(rafId);
        setPlaying(false);
        setNotice("Click Play again to start studio audio playback.");
      });

      return () => {
        playCancelled = true;
        window.clearTimeout(watchdog);
        window.cancelAnimationFrame(rafId);
        if (endTimer !== undefined) window.clearTimeout(endTimer);
        player.removeEventListener("ended", onEnded);
        player.removeEventListener("error", onAudioError);
        player.removeEventListener("loadedmetadata", applyStartPosition);
        if (!pendingSeekRef.current && player.currentTime > 0.25
          && (!Number.isFinite(player.duration) || player.currentTime < player.duration - 0.25)) {
          resumePositionRef.current = { sceneId: activeItem.id, sec: player.currentTime };
        }
        pendingSeekRef.current = false;
        player.pause();
      };
    }

    let elapsed = resumeSec;
    setSceneElapsedSec(resumeSec);
    setLiveAudioMs(resumeSec * 1000);
    const tick = window.setInterval(() => {
      elapsed = Math.min(targetSec, elapsed + 0.15);
      setSceneElapsedSec(elapsed);
      setLiveAudioMs(elapsed * 1000);
    }, 150);

    const remainingSec = Math.max(0.2, targetSec - resumeSec);
    const timer = window.setTimeout(advanceToNext, remainingSec * 1000);

    return () => {
      window.clearInterval(tick);
      window.clearTimeout(timer);
      if (!pendingSeekRef.current && elapsed > 0.25 && elapsed < targetSec - 0.25) {
        resumePositionRef.current = { sceneId: activeItem.id, sec: elapsed };
      }
      pendingSeekRef.current = false;
    };
  }, [playing, activeScene, scenes, selectedAudioSrc, playbackNonce]);

  function createNewProject(preset?: { name: string; scenes: Scene[] }) {
    const id = `proj-${Date.now()}`;
    const newScenes = preset?.scenes ?? [{
      id: Date.now(),
      title: "Introduction",
      duration: "00:15",
      kind: "title",
      layout: "hero-title",
      description: "Introduce your lesson topic and learning goal clearly.",
      visualText: "New Educational Lesson",
      background: "navy",
      transition: "fade",
      accentColor: "#82aaff"
    }];
    setCurrentProjectId(id);
    setProjectName(preset?.name ?? "New educational video");
    const normalizedNewScenes = normalizeScenes(newScenes);
    const appliedNewScenes = normalizedNewScenes.length ? normalizedNewScenes : newScenes;
    setScenes(appliedNewScenes);
    setActiveScene(appliedNewScenes[0].id);
    setAspectRatio("16:9");
    setShowCaptions(true);
    setLocalMediaFiles({});
    setLocalAudioFiles({});
    setBgMusicFile(undefined);
    setHistory([]);
    setFuture([]);
    setShowProjectsModal(false);
    setNotice(`Opened project "${preset?.name ?? "New educational video"}".`);
  }

  function mergeProjectScenesIntoCurrent(incoming: Scene[], sourceName: string) {
    const cleanIncoming = normalizeScenes(incoming.map(scene => scene.assetUrl?.startsWith("blob:") ? { ...scene, assetUrl: undefined } : scene));
    if (!cleanIncoming.length) { setNotice("Nothing to merge: that project has no usable scenes."); return; }
    const baseId = Math.max(0, ...scenes.map(s => s.id)) + 1;
    const remapped = cleanIncoming.map((scene, i) => ({ ...scene, id: baseId + i }));
    commit([...scenes, ...remapped]);
    setNotice(`Merged ${remapped.length} scenes from "${sourceName}" — now ${scenes.length + remapped.length} scenes in this video.`);
  }

  function openSavedProject(rec: SavedProjectRecord) {
    setCurrentProjectId(rec.id);
    setProjectName(rec.name);
    setAspectRatio(rec.aspectRatio || "16:9");
    setShowCaptions(rec.showCaptions !== false);
    setMusicVolume(typeof rec.musicVolume === "number" ? rec.musicVolume : 0.18);
    setMusicFadeInSec(typeof rec.musicFadeInSec === "number" && Number.isFinite(rec.musicFadeInSec) ? Math.max(0, Math.min(30, rec.musicFadeInSec)) : 0);
    setMusicFadeOutSec(typeof rec.musicFadeOutSec === "number" && Number.isFinite(rec.musicFadeOutSec) ? Math.max(0, Math.min(30, rec.musicFadeOutSec)) : 0);
    if (rec.quality === "720p" || rec.quality === "1080p") setExportQuality(rec.quality);
    if (typeof rec.defaultVoice === "string") setSelectedVoice(rec.defaultVoice);
    if (typeof rec.defaultRate === "string") setSelectedRate(rec.defaultRate);
    if (typeof rec.defaultPitch === "string") setSelectedPitch(rec.defaultPitch);
    const normalizedRecScenes = normalizeScenes(rec.scenes);
    const recScenes = normalizedRecScenes.length ? normalizedRecScenes : initialScenes;
    setScenes(recScenes);
    setActiveScene(recScenes[0].id);
    setLocalMediaFiles({});
    setLocalAudioFiles({});
    setHistory([]);
    setFuture([]);
    setShowProjectsModal(false);
    setNotice(`Switched to "${rec.name}".`);
  }

  function deleteSavedProject(rec: SavedProjectRecord) {
    if (!window.confirm(`Delete project "${rec.name}"? This cannot be undone.`)) return;
    const remaining = projects.filter(p => p.id !== rec.id);
    projectsRef.current = remaining;
    setProjects(remaining);
    try {
      localStorage.setItem("lecture-studio-projects-v2", JSON.stringify({ activeId: remaining[0]?.id || "default", items: remaining }));
    } catch { /* ignore */ }
    if (rec.id === currentProjectId) {
      if (remaining.length > 0) openSavedProject(remaining[0]);
      else createNewProject();
    }
  }

  // Hear a voice before committing to it: synthesizes one short
  // language-matched sample line (not attached to any scene).
  async function previewVoiceSample(voiceId: string) {
    const lang = voiceId.startsWith("ar-") || voiceId === "groq:noura" || voiceId === "groq:fahad" ? "ar" : voiceId.startsWith("fr-") ? "fr" : "en";
    const sample = lang === "ar" ? "مرحبًا، هذا مثال قصير على الصوت المختار." : lang === "fr" ? "Bonjour, voici un court exemple de la voix sélectionnée." : "Hello, this is a short sample of the selected voice.";
    setNotice("Loading voice preview…");
    try {
      const res = await fetch("/api/video/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: sample, voice: voiceId, rate: selectedRate, pitch: selectedPitch, preview: true })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Voice preview failed.");
      const src = data?.audioDataUrl || data?.dataUrl || data?.audioUrl;
      if (!src) throw new Error("Voice preview returned no audio.");
      await new Audio(src).play();
      setNotice(`Voice preview playing (${data?.voice || voiceId}) — sample only, not attached to the scene.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Voice preview failed.");
    }
  }

  async function playSingleSceneVoice() {
    if (!selected?.description?.trim()) { setNotice("Add narration text to this scene first."); return; }
    if (selectedAudioSrc && previewAudioRef.current) {
      const player = previewAudioRef.current;
      if (!player.paused) {
        player.pause();
        return;
      }
      player.currentTime = 0;
      void player.play().catch(() => setNotice("Could not play studio voice audio."));
      return;
    }
    const generated = await generateSceneVoice(selected);
    if (generated?.audioUrl && previewAudioRef.current) {
      window.setTimeout(() => {
        void previewAudioRef.current?.play().catch(() => undefined);
      }, 150);
    }
  }

  async function playSyncedFullLesson() {
    if (playing) {
      setPlaying(false);
      return;
    }
    // Preflight the starting scene's stored voice file: on serverless hosts
    // it may exist only on another instance (404). Regenerate it BEFORE
    // starting the transport instead of racing audio error events.
    const startScene = scenes[activeIndex >= scenes.length - 1 ? 0 : activeIndex];
    if (startScene?.ttsAudioUrl && !voiceRegenAttemptedRef.current.has(startScene.id)) {
      try {
        const probe = await fetch(startScene.ttsAudioUrl, { headers: { Range: "bytes=0-1" } });
        if (!probe.ok) throw new Error(`Voice file returned HTTP ${probe.status}.`);
      } catch {
        voiceRegenAttemptedRef.current.add(startScene.id);
        setNotice(`Voice file for "${startScene.title}" was not found on this server instance — regenerating it now.`);
        await generateSceneVoice(startScene);
      }
    }
    const needsVoice = scenes.some((s) => s.description.trim() && !s.ttsAudioUrl);
    if (needsVoice) {
      // Do not gate playback on slow sequential voice generation: start
      // playing now (silent-timer sync for unvoiced scenes) and generate
      // voices in the background; the sync effect upgrades each scene to
      // real audio as its voice arrives.
      setNotice("Generating voices in the background while the preview plays…");
      void voiceAllScenes(true);
    }
    if (activeIndex >= scenes.length - 1) setActiveScene(scenes[0].id);
    setPlaying(true);
  }

  function seekPlaybackToRatio(ratio: number) {
    if (!scenes.length || totalSeconds <= 0) return;
    const targetSec = Math.max(0, Math.min(0.999, ratio)) * totalSeconds;
    let cursor = 0;
    for (const scene of scenes) {
      const dur = durationSeconds(scene.duration);
      if (targetSec < cursor + dur || scene === scenes[scenes.length - 1]) {
        const offsetSec = Math.max(0, Math.min(Math.max(0, dur - 0.06), targetSec - cursor));
        resumePositionRef.current = { sceneId: scene.id, sec: offsetSec };
        pendingSeekRef.current = true;
        setActiveScene(scene.id);
        setPlaybackNonce((value) => value + 1);
        if (!playing) setPlaying(true);
        break;
      }
      cursor += dur;
    }
  }

  function commit(next: Scene[]) {
    if (editTimerRef.current) clearTimeout(editTimerRef.current);
    editTimerRef.current = null;
    editGroupRef.current = false;
    setHistory((items) => [...items.slice(-29), scenes]);
    setFuture([]);
    const normalized = normalizeScenes(next);
    const applied = normalized.length ? normalized : next;
    setScenes(applied);
    return applied;
  }

  function addScene(kind: SceneKind = "text") {
    const id = Math.max(0, ...scenes.map((scene) => scene.id)) + 1;
    const defaults: Record<SceneKind, { title: string; visualText: string; description: string; layout: SceneLayout; diagramType?: DiagramStyle }> = {
      title: { title: "Section title", layout: "hero-title", visualText: "Key Question or Concept", description: "Introduce this section and what learners will discover." },
      text: { title: "Concept explanation", layout: "recap-checklist", visualText: "Core takeaway in one clear line", description: "Explain the concept step-by-step with a concrete example." },
      diagram: { title: "Visual diagram", layout: "diagram-visual", diagramType: "flowchart", visualText: "Step 1 · Step 2 · Step 3", description: "First stage leads to transformation, producing the final outcome." },
      image: { title: "Visual scene", layout: "split-media", visualText: "Illustrated example", description: "Describe what the viewer should focus on in this visual." },
      video: { title: "Video clip", layout: "fullscreen-cinematic", visualText: "Demonstrated in action", description: "Narrate what is happening in the video clip." },
      audio: { title: "Voiceover segment", layout: "fullscreen-cinematic", visualText: "Spoken explanation", description: "Write the full narration script for this segment." },
      caption: { title: "Rule / quote", layout: "quote-spotlight", visualText: "Important rule to remember", description: "Highlight the key takeaway for students to remember." }
    };
    const d = defaults[kind];
    const scene: Scene = { id, ...d, duration: "00:15", kind, background: "navy", transition: "fade", accentColor: "#82aaff" };
    commit([...scenes, scene]);
    setActiveScene(id);
    setActiveTool("Select");
    setNotice(`${scene.title} added (00:15).`);
  }

  function applyTemplateToSelected(tpl: typeof CANVA_TEMPLATES[number], createNew = false) {
    if (createNew || !selected) {
      const id = Math.max(0, ...scenes.map((s) => s.id)) + 1;
      const newScene: Scene = {
        id,
        title: tpl.name,
        duration: tpl.duration || "00:15",
        kind: tpl.kind,
        layout: tpl.layout,
        diagramType: tpl.diagramType,
        visualText: tpl.visualText || tpl.name,
        description: "Replace with your explanation and generate synced voiceover.",
        bullets: tpl.bullets || ["Key point 1", "Key point 2", "Key point 3"],
        ...(tpl.captionKaraoke ? { captionKaraoke: true } : {}),
        background: tpl.background,
        accentColor: tpl.accentColor,
        transition: tpl.transition || "fade",
        ...(tpl.mediaMotion ? { mediaMotion: tpl.mediaMotion } : {}),
        ...(tpl.badge ? { badge: tpl.badge } : {})
      };
      commit([...scenes, newScene]);
      setActiveScene(id);
      setShowTemplatesModal(false);
      setNotice(`Added scene with "${tpl.name}" template.`);
      return;
    }
    updateSelected({
      layout: tpl.layout,
      background: tpl.background,
      kind: selected.assetUrl && tpl.kind === "image" ? selected.kind : tpl.kind,
      ...(tpl.diagramType ? { diagramType: tpl.diagramType } : {}),
      ...(tpl.transition ? { transition: tpl.transition } : {}),
      ...(tpl.mediaMotion ? { mediaMotion: tpl.mediaMotion } : {}),
      ...(tpl.captionKaraoke ? { captionKaraoke: true } : {}),
      ...(tpl.badge ? { badge: tpl.badge } : {}),
      accentColor: tpl.accentColor
    });
    setShowTemplatesModal(false);
    setNotice(`Applied "${tpl.name}" layout to "${selected.title}".`);
  }

  function applyVisualStyle(style: VisualStyle) {
    const styled = scenes.map((scene, index) => ({
      ...scene,
      background: style.backgroundFor(scene, index),
      accentColor: style.accentColor,
      transition: style.transitionFor(scene, index),
      mediaMotion: style.mediaMotion
    }));
    commit(styled);
    setShowTemplatesModal(false);
    setNotice(`Visual style "${style.name}" applied to all ${styled.length} scenes (backgrounds, accent, transitions and media motion restyled coherently). Undo available.`);
  }

  function splitSelectedScene() {
    if (!selected) return;
    const totalSec = durationSeconds(selected.duration);
    if (totalSec < 4) {
      setNotice("Scene is too short to split (minimum 4 seconds).");
      return;
    }
    const sentences = selected.description.split(/(?<=[.!?؟؛\n])\s+/).map(s => s.trim()).filter(Boolean);
    const mid = Math.max(1, Math.ceil(sentences.length / 2));
    const partA = sentences.length > 1 ? sentences.slice(0, mid).join(" ") : selected.description;
    const partB = sentences.length > 1 ? sentences.slice(mid).join(" ") : selected.description;
    const secA = Math.max(2, Math.floor(totalSec / 2));
    const secB = Math.max(2, totalSec - secA);
    const newId = Math.max(Date.now(), ...scenes.map(s => s.id)) + 1;

    const bulletMid = Math.max(1, Math.ceil((selected.bullets?.length ?? 0) / 2));
    const firstScene: Scene = { ...selected, title: `${selected.title} (1)`, duration: formatDuration(secA), description: partA, bullets: selected.bullets?.length ? selected.bullets.slice(0, bulletMid) : selected.bullets, ttsAudioId: undefined, ttsAudioUrl: undefined, captions: undefined };
    const secondScene: Scene = { ...selected, id: newId, title: `${selected.title} (2)`, duration: formatDuration(secB), description: partB, bullets: selected.bullets?.length ? selected.bullets.slice(bulletMid) : selected.bullets, ttsAudioId: undefined, ttsAudioUrl: undefined, captions: undefined };
    if (localMediaFiles[selected.id]) setLocalMediaFiles(current => ({ ...current, [newId]: localMediaFiles[selected.id] }));
    const next = [...scenes];
    next.splice(activeIndex, 1, firstScene, secondScene);
    commit(next);
    setNotice(`Split "${selected.title}" into two scenes.`);
  }

  function mergeWithNextScene() {
    if (!selected || activeIndex >= scenes.length - 1) {
      setNotice("Select a scene that has a following scene to merge with.");
      return;
    }
    const nextSceneItem = scenes[activeIndex + 1];
    const combinedSec = durationSeconds(selected.duration) + durationSeconds(nextSceneItem.duration);
    const merged: Scene = {
      ...selected,
      title: `${selected.title} + ${nextSceneItem.title}`.slice(0, 100),
      duration: formatDuration(combinedSec),
      bullets: [...(selected.bullets ?? []), ...(nextSceneItem.bullets ?? [])].filter(Boolean).slice(0, 6),
      description: [selected.description, nextSceneItem.description].filter(Boolean).join(" "),
      ttsAudioId: undefined,
      ttsAudioUrl: undefined,
      captions: undefined
    };
    const next = [...scenes];
    next.splice(activeIndex, 2, merged);
    commit(next);
    setActiveScene(merged.id);
    setNotice("Merged two adjacent scenes.");
  }

  function updateSelected(patch: Partial<Scene>) {
    if (!editGroupRef.current) {
      setHistory((items) => [...items.slice(-29), scenes]);
      editGroupRef.current = true;
    }
    if (editTimerRef.current) clearTimeout(editTimerRef.current);
    editTimerRef.current = setTimeout(() => {
      editGroupRef.current = false;
      editTimerRef.current = null;
    }, 700);
    setFuture([]);
    const targetId = selected?.id;
    if (targetId === undefined) return;
    setScenes((current) => current.map((scene) => scene.id === targetId ? { ...scene, ...patch } : scene));
  }

  function undo() {
    if (editTimerRef.current) clearTimeout(editTimerRef.current);
    editTimerRef.current = null;
    editGroupRef.current = false;
    if (!history.length) return;
    const restored = history[history.length - 1];
    setFuture((items) => [scenes, ...items]);
    setScenes(restored);
    // The restored snapshot may not contain the active scene (e.g. undoing
    // the scene creation that selected it): fall back to its first scene so
    // inspector edits (which patch by activeScene id) keep working.
    if (restored.length && !restored.some((scene) => scene.id === activeScene)) {
      setActiveScene(restored[0].id);
    }
    setHistory((items) => items.slice(0, -1));
  }

  function redo() {
    if (editTimerRef.current) clearTimeout(editTimerRef.current);
    editTimerRef.current = null;
    editGroupRef.current = false;
    if (!future.length) return;
    const restored = future[0];
    setHistory((items) => [...items, scenes]);
    setScenes(restored);
    if (restored.length && !restored.some((scene) => scene.id === activeScene)) {
      setActiveScene(restored[0].id);
    }
    setFuture((items) => items.slice(1));
  }

  function duplicateScene() {
    if (!selected) return;
    const id = Math.max(...scenes.map((scene) => scene.id)) + 1;
    const copy = { ...selected, id, title: `${selected.title} copy` };
    if (localMediaFiles[selected.id]) setLocalMediaFiles(current => ({ ...current, [id]: localMediaFiles[selected.id] }));
    if (localAudioFiles[selected.id]) setLocalAudioFiles(current => ({ ...current, [id]: localAudioFiles[selected.id] }));
    const next = [...scenes];
    next.splice(activeIndex + 1, 0, copy);
    commit(next);
    setActiveScene(id);
  }

  function clearCurrentVideo() {
    if (!window.confirm("Clear all scenes and start a new blank video? Your other saved projects stay untouched. You can undo right after.")) return;
    const id = Math.max(0, ...scenes.map(s => s.id)) + 1;
    commit([{
      id,
      title: "Introduction",
      duration: "00:15",
      kind: "title",
      layout: "hero-title",
      description: "Introduce the central question and learning objective.",
      visualText: "Your lesson headline here",
      background: "navy",
      transition: "fade",
      accentColor: "#82aaff"
    }]);
    setLocalMediaFiles({});
    setLocalAudioFiles({});
    setProjectName("Untitled educational video");
    setActiveScene(id);
    setPlaying(false);
    resumePositionRef.current = null;
    voiceRegenAttemptedRef.current.clear();
    setNotice("Cleared — new blank video ready. Upload a lecture or paste a script to begin.");
  }

  function deleteScene() {
    if (scenes.length <= 1) { setNotice("A project must contain at least one scene."); return; }
    if (selected?.assetUrl?.startsWith("blob:")) URL.revokeObjectURL(selected.assetUrl);
    setLocalMediaFiles(current => { const copy = { ...current }; delete copy[activeScene]; return copy; });
    setLocalAudioFiles(current => { const copy = { ...current }; delete copy[activeScene]; return copy; });
    const next = scenes.filter((scene) => scene.id !== activeScene);
    commit(next);
    setActiveScene(next[Math.max(0, activeIndex - 1)].id);
  }

  function moveScene(direction: -1 | 1) {
    const target = activeIndex + direction;
    if (target < 0 || target >= scenes.length) return;
    const next = [...scenes];
    [next[activeIndex], next[target]] = [next[target], next[activeIndex]];
    commit(next);
  }

  function reorderScene(draggedId: number, targetId: number) {
    if (draggedId === targetId) return;
    const from = scenes.findIndex((scene) => scene.id === draggedId);
    const to = scenes.findIndex((scene) => scene.id === targetId);
    if (from < 0 || to < 0) return;
    const next = [...scenes];
    const [moving] = next.splice(from, 1);
    next.splice(to, 0, moving);
    commit(next);
    setActiveScene(draggedId);
    setNotice("Scene order updated.");
  }

  function handleAsset(file?: File, kind: "image" | "video" | "audio" = "image") {
    if (!file || !selected) return;
    if (kind === "audio") {
      const previewUrl = URL.createObjectURL(file);
      setLocalAudioFiles(current => ({ ...current, [selected.id]: file }));
      updateSelected({ ttsAudioUrl: previewUrl, ttsAudioId: undefined, ttsVoice: file.name });
      setNotice(`Narration audio "${file.name}" attached to "${selected.title}".`);
      return;
    }
    if (selected.assetUrl?.startsWith("blob:")) URL.revokeObjectURL(selected.assetUrl);
    const previewUrl = URL.createObjectURL(file);
    setLocalMediaFiles(current => ({ ...current, [selected.id]: file }));
    updateSelected({ assetName: file.name, assetUrl: previewUrl, generatedImageId: undefined, kind, layout: selected.layout ?? "split-media" });
    setNotice(`${file.name} attached to "${selected.title}".`);
  }

  async function previewSelectedVoice() {
    const voice = selected?.narrationVoice ?? selectedVoice;
    const rate = selected?.narrationRate ?? selectedRate;
    const pitch = selected?.narrationPitch ?? selectedPitch;
    const isArabic = voice.startsWith("ar-") || voice === "groq:noura" || voice === "groq:fahad";
    const isFrench = voice.startsWith("fr-");
    const sampleText = isArabic
      ? "مرحبًا بكم في هذا الدرس. سنشرح الفكرة خطوةً خطوة، مع أمثلة واضحة."
      : isFrench
        ? "Bienvenue dans cette leçon. Nous allons expliquer cette idée étape par étape, avec des exemples simples."
        : "Welcome to this lesson. We will explain the idea step by step, using clear and practical examples.";
    setVoicePreviewBusy(true);
    try {
      const response = await fetch("/api/video/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: sampleText, voice, rate, pitch, preview: true })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error || "Voice preview failed.");
      const player = new Audio(data.previewAudioDataUrl);
      await player.play();
      setNotice("Previewing " + data.voice + " · " + Math.round(data.durationSeconds || 0) + "s. This sample is not attached to the scene.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not preview this voice.");
    } finally {
      setVoicePreviewBusy(false);
    }
  }

  async function generateSceneVoice(sceneToVoice?: Scene) {
    const target = sceneToVoice ?? selected;
    if (!target?.description?.trim()) {
      setNotice("Write narration text in the scene description first.");
      return null;
    }
    setTtsBusy(true);
    try {
      const res = await fetch("/api/video/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: target.description, voice: target.narrationVoice ?? selectedVoice, rate: target.narrationRate ?? selectedRate, pitch: target.narrationPitch ?? selectedPitch })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Voice generation failed.");
      const syncedDuration = formatDuration(Math.max(3, Math.ceil(Number(data.durationSeconds || 4))));
      setScenes(current => current.map(s => s.id === target.id ? {
        ...s,
        ttsAudioId: data.ttsAudioId,
        ttsAudioUrl: data.audioDataUrl && data.audioDataUrl.length < 400_000 ? data.audioDataUrl : data.audioUrl,
        ttsVoice: data.voice,
        narrationVoice: target.narrationVoice ?? selectedVoice,
        narrationRate: target.narrationRate ?? selectedRate,
        narrationPitch: target.narrationPitch ?? selectedPitch,
        audioDurationSec: data.durationSeconds,
        captions: data.captions,
        duration: syncedDuration
      } : s));
      setNotice(`Synced voiceover (${data.voice}, ${data.durationSeconds}s) ready for "${target.title}".`);
      return data;
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Voice synthesis failed.");
      return null;
    } finally {
      setTtsBusy(false);
    }
  }

  async function voiceAllScenes(onlyMissing = false) {
    setTtsBusy(true);
    let okCount = 0;
    const failures: string[] = [];
    try {
      const targets = scenes.filter((scene) => scene.description.trim() && !(onlyMissing && scene.ttsAudioUrl));
      for (let batchStart = 0; batchStart < targets.length; batchStart += 4) {
        const batch = targets.slice(batchStart, batchStart + 4);
        const results = await Promise.allSettled(batch.map(async (scene) => {
          const res = await fetch("/api/video/tts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: scene.description, voice: scene.narrationVoice ?? selectedVoice, rate: scene.narrationRate ?? selectedRate, pitch: scene.narrationPitch ?? selectedPitch })
          });
          const data = await res.json().catch(() => null);
          if (!res.ok || !data) throw new Error(data?.error || `Voice failed on "${scene.title}"`);
          return { scene, data };
        }));
        for (const result of results) {
          if (result.status !== "fulfilled") {
            // Continue past failures: collect them for the final report
            // instead of aborting every later batch.
            const reason = result.reason instanceof Error ? result.reason.message : "Voice generation failed.";
            failures.push(reason);
            continue;
          }
          const { scene, data } = result.value;
          const syncedDuration = formatDuration(Math.max(3, Math.ceil(Number(data.durationSeconds || 4))));
          setScenes(current => current.map(s => s.id === scene.id ? {
            ...s,
            ttsAudioId: data.ttsAudioId,
            ttsAudioUrl: data.audioDataUrl && data.audioDataUrl.length < 400_000 ? data.audioDataUrl : data.audioUrl,
            ttsVoice: data.voice,
            narrationVoice: scene.narrationVoice ?? selectedVoice,
            narrationRate: scene.narrationRate ?? selectedRate,
            narrationPitch: scene.narrationPitch ?? selectedPitch,
            audioDurationSec: data.durationSeconds,
            captions: data.captions,
            duration: syncedDuration
          } : s));
          okCount += 1;
        }
      }
      if (failures.length) {
        setNotice(`Voiced ${okCount}/${targets.length} scenes. Failed: ${failures.join(" · ")}`);
      } else if (okCount > 0) {
        setNotice(`Generated & synced neural voiceover for ${okCount} scenes.`);
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Voice generation stopped.");
    } finally {
      setTtsBusy(false);
    }
  }

  async function generateAiImageForSelected() {
    if (!selected) return;
    const prompt = [selected.title, selected.visualText, selected.description].filter(Boolean).join(". ").slice(0, 800);
    if (prompt.length < 8) {
      setNotice("Add a short description to the scene before generating an AI image.");
      return;
    }
    setAiImageBusy(true);
    try {
      const res = await fetch("/api/media/generate-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: `Educational illustration: ${prompt}` })
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.error || "AI image generation failed.");
      }
      const imageId = res.headers.get("X-Generated-Image-Id") || undefined;
      const imageUrl = res.headers.get("X-Generated-Image-Url") || URL.createObjectURL(await res.blob());
      updateSelected({
        kind: "image",
        layout: selected.layout ?? "split-media",
        generatedImageId: imageId,
        assetUrl: imageUrl,
        assetName: `${selected.title} (AI)`,
        assetProvider: "Cloudflare Workers AI"
      });
      setNotice(`AI image generated and attached to "${selected.title}".`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not generate AI image.");
    } finally {
      setAiImageBusy(false);
    }
  }

  async function runAiDirector() {
    if (directorPrompt.trim().length < 6) {
      setNotice("Write a clear video command or topic (at least 6 characters).");
      return;
    }
    setDirectorBusy(true);
    try {
      const res = await fetch("/api/video/auto-produce", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: directorPrompt,
          language: directorLanguage,
          motionStyle: directorMotionStyle,
          voice: selectedVoice,
          sceneCount: directorScenesCount,
          autoMedia: directorAutoMedia,
          useAiImages: directorUseAiImages,
          autoVoice: directorAutoVoice,
          twoHostDialogue: directorTwoHost
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "AI Director failed.");
      const appliedDirectorScenes = commit(data.scenes);
      setProjectName(data.projectName || "AI Produced Video");
      if (appliedDirectorScenes[0]) setActiveScene(appliedDirectorScenes[0].id);
      setPlaying(false);
      setShowDirectorModal(false);
      const allWarnings = Array.isArray(data.warnings) ? data.warnings.filter(Boolean) : [];
      const warnSuffix = allWarnings.length ? ` Warnings: ${allWarnings.join(" ")}` : "";
      setNotice(`Created "${data.projectName}" via ${data.provider}: ${data.scenes.length} scenes ready.${warnSuffix}`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "AI Director could not build the video.");
    } finally {
      setDirectorBusy(false);
    }
  }

  async function askAiAssistant(presetText?: string) {
    const instr = (presetText ?? assistantInstruction).trim();
    if (instr.length < 3) {
      setNotice("Write what you want the assistant to improve.");
      return;
    }
    setAssistantBusy(true);
    setAssistantProposal(null);
    try {
      const res = await fetch("/api/video/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instruction: instr,
          projectName,
          selectedSceneId: selected?.id,
          scenes
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Assistant request failed.");
      setAssistantProposal({
        explanation: data.explanation,
        scope: data.scope,
        proposedScenes: data.proposedScenes,
        provider: data.provider
      });
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Assistant failed.");
    } finally {
      setAssistantBusy(false);
    }
  }

  function applyAssistantProposal() {
    if (!assistantProposal) return;
    const appliedProposalScenes = commit(assistantProposal.proposedScenes);
    if (appliedProposalScenes[0] && !appliedProposalScenes.some(s => s.id === activeScene)) {
      setActiveScene(appliedProposalScenes[0].id);
    }
    setAssistantProposal(null);
    setAssistantInstruction("");
    setShowAssistantModal(false);
    setNotice("Assistant changes applied. You can undo anytime.");
  }

  function downloadSrt() {
    const blob = new Blob([buildProjectSrt(scenes)], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${projectName.replace(/[^a-z0-9-_]+/gi, "-") || "lecture"}.srt`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    setNotice("SRT subtitles downloaded.");
  }

  function downloadVtt() {
    const blob = new Blob([buildProjectVtt(scenes)], { type: "text/vtt;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${projectName.replace(/[^a-z0-9-_]+/gi, "-") || "lecture"}.vtt`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    setNotice("WebVTT subtitles downloaded.");
  }

  function downloadYouTubePack() {
    const chapters = buildSceneChapters(scenes);
    const totalSec = chapters.reduce((sum, chapter) => sum + (chapter.endSec - chapter.startSec), 0);
    const formatStamp = (sec: number) => {
      const safe = Math.max(0, Math.floor(sec));
      const h = Math.floor(safe / 3600);
      const m = Math.floor((safe % 3600) / 60);
      const s = safe % 60;
      return h > 0
        ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
        : `${m}:${String(s).padStart(2, "0")}`;
    };
    const chapterLines = chapters
      .map((chapter) => `${formatStamp(chapter.startSec)} ${chapter.title}`)
      .join("\n");
    const description = [
      projectName,
      "",
      `Complete lesson video (${formatStamp(totalSec)}).`,
      "",
      "Chapters:",
      chapterLines
    ].join("\n");
    const blob = new Blob([description], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${projectName.replace(/[^a-z0-9-_]+/gi, "-") || "lecture"}-youtube.txt`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    setNotice("YouTube description + chapter timestamps downloaded.");
  }

  function downloadStandaloneHtmlLesson() {
    const safeTitle = projectName.replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const safeScenes = JSON.stringify(sanitizeScenesForStorage(scenes)).replace(/</g, "\\u003c");
    const html = `<!DOCTYPE html><html lang="ar"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safeTitle}</title><style>body{margin:0;font-family:system-ui,sans-serif;background:#0b1730;color:#fff;display:flex;flex-direction:column;min-height:100vh}header{padding:14px 20px;background:#101f3d;display:flex;justify-content:space-between;align-items:center}main{flex:1;display:grid;place-items:center;padding:20px}.card{max-width:860px;width:100%;background:#162b52;border-radius:18px;padding:34px;box-shadow:0 20px 50px rgba(0,0,0,.4)}h1{margin:10px 0;font-size:32px}p{line-height:1.7;color:#cfe0ff;font-size:18px}footer{padding:14px 20px;display:flex;justify-content:center;gap:12px;background:#101f3d}button{padding:10px 18px;border:0;border-radius:8px;background:#3459bd;color:#fff;font-weight:700;cursor:pointer}</style></head><body><header><strong>${safeTitle}</strong><span id="counter"></span></header><main><div class="card"><div id="eyebrow" style="color:#82aaff;font-size:12px;font-weight:700"></div><h1 id="title"></h1><p id="desc"></p></div></main><footer><button onclick="prev()">Previous</button><button onclick="next()">Next</button></footer><script>const scenes=${safeScenes};let i=0;function show(){const s=scenes[i];document.getElementById('counter').textContent=(i+1)+' / '+scenes.length;document.getElementById('eyebrow').textContent=s.title;document.getElementById('title').textContent=s.visualText||s.title;document.getElementById('desc').textContent=s.description;}function next(){i=(i+1)%scenes.length;show();}function prev(){i=(i-1+scenes.length)%scenes.length;show();}show();</script></body></html>`;
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${projectName.replace(/[^a-z0-9-_]+/gi, "-") || "lesson"}.html`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    setNotice("Standalone Interactive HTML lesson package downloaded.");
  }

  function downloadProject() {
    const portableScenes = sanitizeScenesForStorage(scenes);
    const payload = { app: "Lecture Studio", schemaVersion: 1, name: projectName, aspectRatio, quality: exportQuality, showCaptions, musicVolume, musicFadeInSec, musicFadeOutSec, defaultVoice: selectedVoice, defaultRate: selectedRate, defaultPitch: selectedPitch, mode: "assisted", scenes: portableScenes, exportedAt: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${projectName.replace(/[^a-z0-9-_]+/gi, "-") || "lecture-project"}.lecture.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    setNotice("Project backup downloaded.");
  }

  function importProject(file?: File) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result || ""));
        if (!Array.isArray(data?.scenes) || !data.scenes.length) throw new Error("Invalid project: no scenes found.");
        const incomingScenes = normalizeScenes(data.scenes.map((scene: Scene) => scene.assetUrl?.startsWith("blob:") ? { ...scene, assetUrl: undefined } : scene));
        const importedName = typeof data.name === "string" ? data.name : file.name.replace(/\.lecture\.json$/i, "");
        const shouldMerge = scenes.length > 1 && window.confirm(`Import "${importedName}" (${incomingScenes.length} scenes)?\n\nOK = Merge into current video (append at the end)\nCancel = Replace current scenes`);
        if (shouldMerge) {
          mergeProjectScenesIntoCurrent(incomingScenes, importedName);
          return;
        }
        setScenes(incomingScenes.length ? incomingScenes : initialScenes);
        setLocalMediaFiles({});
        setLocalAudioFiles({});
        setProjectName(importedName);
        if (["16:9", "9:16", "1:1"].includes(data.aspectRatio)) setAspectRatio(data.aspectRatio);
        if (typeof data.showCaptions === "boolean") setShowCaptions(data.showCaptions);
        if (typeof data.musicVolume === "number" && Number.isFinite(data.musicVolume)) setMusicVolume(Math.max(0, Math.min(1, data.musicVolume)));
        if (typeof data.musicFadeInSec === "number" && Number.isFinite(data.musicFadeInSec)) setMusicFadeInSec(Math.max(0, Math.min(30, data.musicFadeInSec)));
        if (typeof data.musicFadeOutSec === "number" && Number.isFinite(data.musicFadeOutSec)) setMusicFadeOutSec(Math.max(0, Math.min(30, data.musicFadeOutSec)));
        if (data.quality === "720p" || data.quality === "1080p") setExportQuality(data.quality);
        if (typeof data.defaultVoice === "string") setSelectedVoice(data.defaultVoice);
        if (typeof data.defaultRate === "string") setSelectedRate(data.defaultRate);
        if (typeof data.defaultPitch === "string") setSelectedPitch(data.defaultPitch);
        setActiveScene((incomingScenes[0] || initialScenes[0]).id);
        setHistory([]);
        setFuture([]);
        setNotice("Project imported.");
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "Could not import this project file.");
      }
    };
    reader.readAsText(file);
  }

  async function exportVideo() {
    if (isExporting) {
      exportAbortRef.current?.abort();
      if (exportJobId) {
        try {
          await fetch(`/api/video/render/${exportJobId}/cancel`, { method: "POST" });
          setNotice("Cancellation requested…");
        } catch {
          setNotice("Could not cancel render.");
        }
      }
      return;
    }

    const invalidScene = scenes.find(scene => !/^\d{1,4}:\d{2}$/.test(scene.duration) || Number(scene.duration.split(":")[1]) > 59);
    if (invalidScene) {
      setNotice(`Correct the duration of “${invalidScene.title}” before exporting.`);
      return;
    }

    if (renderCapable === false) {
      const message = "MP4 rendering cannot run on this host (Vercel serverless has no Chrome/FFmpeg workspace). Edit and download SRT/VTT/HTML here, or render the MP4 on your computer/VPS with this same app (see docs/deploy-vercel.md).";
      setExportError(message);
      setShowExportModal(true);
      setNotice(message);
      return;
    }
    setIsExporting(true);
    setExportProgress(1);
    setExportError("");
    setNotice("Uploading project and starting Remotion + FFmpeg render…");
    try {
      const portableScenes = sanitizeScenesForStorage(scenes);
      const form = new FormData();
      const projectJson = JSON.stringify({
        app: "Lecture Studio",
        schemaVersion: 1,
        name: projectName,
        mode: "assisted",
        aspectRatio,
        quality: exportQuality,
        showCaptions,
        musicVolume,
        musicFadeInSec,
        musicFadeOutSec,
        scenes: portableScenes
      });
      if (projectJson.length > 1_990_000) throw new Error("Embedded voice audio exceeds the render upload limit (2 MB). Remove some generated voices or render on a local/VPS host (see docs/deploy-vercel.md).");
      form.append("project", projectJson);
      let musicFileToSend = bgMusicFile;
      if (!musicFileToSend && bgMusicUrl && /^https?:\/\//i.test(bgMusicUrl)) {
        try {
          const musicRes = await fetch(bgMusicUrl);
          if (musicRes.ok) {
            const blob = await musicRes.blob();
            musicFileToSend = new File([blob], "background-music.mp3", { type: blob.type || "audio/mpeg" });
          }
        } catch { /* remote music unavailable: export without music */ }
      }
      if (musicFileToSend) {
        form.append("project-music", musicFileToSend, musicFileToSend.name);
      }
      for (const [sceneId, file] of Object.entries(localMediaFiles)) {
        if (scenes.some(scene => scene.id === Number(sceneId))) {
          form.append(`asset-${sceneId}`, file, file.name);
        }
      }
      for (const [sceneId, file] of Object.entries(localAudioFiles)) {
        if (scenes.some(scene => scene.id === Number(sceneId))) {
          form.append(`asset-audio-${sceneId}`, file, file.name);
        }
      }

      const controller = new AbortController();
      exportAbortRef.current = controller;
      const started = await fetch("/api/video/render", { method: "POST", body: form, signal: controller.signal });
      const initial = await started.json().catch(() => null) as any;
      if (!started.ok) throw new Error(initial?.error || "The MP4 render could not be started.");
      if (!initial?.id) throw new Error("The render service did not return a job id.");
      setExportJobId(initial.id);
      setShowExportModal(false);

      let pollFailures = 0;
      const pollDeadline = Date.now() + 60 * 60 * 1000;
      let completed = false;
      while (Date.now() < pollDeadline) {
        if (controller.signal.aborted) throw new Error("Export cancelled.");
        await new Promise(resolve => window.setTimeout(resolve, 1400));
        if (controller.signal.aborted) throw new Error("Export cancelled.");
        let status: any = null;
        try {
          const statusResponse = await fetch(`/api/video/render/${initial.id}`, { cache: "no-store", signal: controller.signal });
          status = await statusResponse.json().catch(() => null);
          if (!statusResponse.ok || !status) throw new Error(status?.error || "Could not read render progress.");
          pollFailures = 0;
        } catch (pollError) {
          pollFailures += 1;
          if (pollFailures >= 6) throw pollError instanceof Error ? pollError : new Error("Lost connection to the render job.");
          continue;
        }
        setExportProgress(Number(status.progress) || 0);
        setNotice(status.message || "Rendering MP4…");

        if (status.status === "completed") {
          if (!status.downloadUrl) throw new Error("Render completed but no download URL was returned.");
          const anchor = document.createElement("a");
          // Server sets the filename (Content-Disposition) from ?name= so the
          // saved file matches the project even with spaces/unicode stripped.
          const nameParam = encodeURIComponent(projectName || "lecture-video");
          anchor.href = status.downloadUrl.includes("?") ? `${status.downloadUrl}&name=${nameParam}` : `${status.downloadUrl}?name=${nameParam}`;
          anchor.download = `${projectName.replace(/[^a-z0-9-_]+/gi, "-") || "lecture-video"}.mp4`;
          document.body.appendChild(anchor);
          anchor.click();
          anchor.remove();
          setNotice("MP4 exported successfully!");
          completed = true;
          break;
        }
        if (status.status === "failed" || status.status === "cancelled") {
          throw new Error(status.error || status.message || "The video render did not complete.");
        }
      }
      if (!completed) throw new Error("Render is taking unusually long. It may still finish on the server — wait before starting another export.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Video export failed.";
      setExportError(message);
      setNotice(message);
      // The error box + Retry live inside the Export hub — reopen it so the
      // failure (and retry) is actually visible instead of a closed modal.
      setShowExportModal(true);
    } finally {
      exportAbortRef.current = null;
      setIsExporting(false);
      setExportProgress(0);
      setExportJobId("");
    }
  }

  function applyGeneratedStoryboard(generated: GeneratedScene[]) {
    if (!window.confirm("Replace the current scene sequence with the AI-generated storyboard? You can undo afterward.")) return;
    const firstId = Math.max(Date.now(), ...scenes.map(scene => scene.id + 1));
    const next: Scene[] = generated.map((scene, index) => ({ ...scene, id: scene.id ?? firstId + index }));
    const appliedGenerated = commit(next);
    if (appliedGenerated[0]) setActiveScene(appliedGenerated[0].id);
    setPlaying(false);
    setNotice(`Generated ${next.length} lecture scenes.`);
  }

  function applyAutoProducedProject(payload: { projectName: string; scenes: GeneratedScene[]; provider?: string; warnings?: string[]; coverage?: { sentencesTotal: number; sentencesUncovered: number; supplementedScenes: number; uncoveredSentences?: string[] } }) {
    const firstId = Math.max(Date.now(), ...scenes.map(scene => scene.id + 1));
    const next: Scene[] = payload.scenes.map((scene, index) => ({ ...scene, id: scene.id ?? firstId + index }));
    const appliedAutoProduced = commit(next);
    setProjectName(payload.projectName);
    if (appliedAutoProduced[0]) setActiveScene(appliedAutoProduced[0].id);
    setPlaying(false);
    const warn = payload.warnings?.length ? ` (${payload.warnings.join(" ")})` : "";
    const coverageNote = payload.coverage && payload.coverage.sentencesUncovered > 0
      ? ` Coverage: the AI script missed ${payload.coverage.sentencesUncovered} of ${payload.coverage.sentencesTotal} source sentences; ${payload.coverage.supplementedScenes} completion scene(s) were added${payload.coverage.uncoveredSentences?.length ? ` — first missed: ${payload.coverage.uncoveredSentences.slice(0, 3).join(" / ")}` : ""}. Review those scenes in the sequence and delete any that duplicate the AI scenes.`
      : "";
    setNotice(`Full video "${payload.projectName}" produced via ${payload.provider || "AI"} with ${next.length} synced scenes!${warn}${coverageNote}`);
  }

  function sendBeautifierTextToEditor(text: string) {
    if (!text.trim()) return;
    setBeautifierScriptText(text);
    setShowBeautifier(false);
    setNotice("Improved lesson loaded into the lecture & script workspace. Review it, then create scenes or auto-produce the video.");
  }

  function sendBeautifierSlidesToEditor(slides: Array<{ title: string; subtitle?: string; bullets: string[]; speakerNotes?: string; visual?: string }>) {
    if (!slides.length) return;
    if (!window.confirm(`Replace the current scene sequence with ${slides.length} beautified lesson slides? You can undo afterward.`)) return;
    const firstId = Math.max(Date.now(), ...scenes.map(scene => scene.id + 1));
    const backgrounds = ["navy", "blue", "light", "dark"];
    const next: Scene[] = slides.map((slide, index) => ({
      id: firstId + index,
      title: slide.title?.trim() || `Slide ${index + 1}`,
      duration: "00:15",
      kind: index === 0 ? "title" : "text",
      layout: index === 0 ? "hero-title" : "recap-checklist",
      description: slide.speakerNotes?.trim() || slide.bullets.join(". "),
      visualText: slide.subtitle?.trim() || slide.title,
      bullets: slide.bullets,
      background: backgrounds[index % backgrounds.length],
      transition: "fade",
      accentColor: ACCENT_SWATCHES[index % ACCENT_SWATCHES.length]
    }));
    const appliedSlides = commit(next);
    if (appliedSlides[0]) setActiveScene(appliedSlides[0].id);
    setPlaying(false);
    setShowBeautifier(false);
    setNotice(`Created ${next.length} video scenes from the beautified slides.`);
  }

  const [musicQuery, setMusicQuery] = useState("");
  const [musicResults, setMusicResults] = useState<Array<{ id: string; title: string; mediaUrl: string; creator?: string; license?: string; durationSec?: number }>>([]);
  const [musicBusy, setMusicBusy] = useState(false);
  async function searchMusicTracks() {
    if (musicQuery.trim().length < 2) return;
    setMusicBusy(true);
    try {
      const res = await fetch(`/api/media/music?q=${encodeURIComponent(musicQuery.trim())}`);
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Music search failed.");
      const results = Array.isArray(data?.results) ? data.results : [];
      setMusicResults(results);
      if (!results.length) setNotice("No free music found for that search — try different keywords.");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Music search failed.");
    } finally {
      setMusicBusy(false);
    }
  }
  function useMusicTrack(track: { title: string; mediaUrl: string }) {
    setBgMusicFile(undefined);
    setBgMusicUrl(track.mediaUrl);
    setNotice(`Background music "${track.title}" attached from the free library.`);
  }

  function toggleBgMusicPreview() {
    const player = bgMusicRef.current;
    if (!player || !bgMusicUrl) return;
    if (player.paused) {
      void player.play().catch(() => setNotice("Could not preview background music in this browser."));
    } else {
      player.pause();
    }
  }

  function layerPreviewAnimation(layer: SceneLayer) {
    if (!layer.animation || layer.animation === "none") return {};
    return {
      animationName: `layer-${layer.animation}-in`,
      animationDuration: `${Math.max(200, layer.animationDurationMs ?? 600)}ms`,
      animationDelay: `${Math.max(0, layer.animationDelayMs ?? 0)}ms`,
      animationFillMode: "both",
      animationTimingFunction: "ease-out",
      // The fade keyframe ends at this opacity so fill-mode "both" cannot
      // override a translucent layer back to fully opaque in preview.
      "--layer-opacity": layer.opacity ?? 1
    } as CSSProperties;
  }

  function moveSceneLayer(layerId: number, direction: -1 | 1) {
    if (!selected?.layers) return;
    const layers = [...selected.layers];
    const index = layers.findIndex((l) => l.id === layerId);
    const swapIndex = index + direction;
    if (index < 0 || swapIndex < 0 || swapIndex >= layers.length) return;
    [layers[index], layers[swapIndex]] = [layers[swapIndex], layers[index]];
    updateSelected({ layers });
  }

  function updateSceneLayer(layerId: number, patch: Partial<SceneLayer>) {
    if (!selected) return;
    updateSelected({ layers: (selected.layers ?? []).map((layer) => layer.id === layerId ? { ...layer, ...patch } : layer) });
  }

  function addSceneLayer(kind: "text" | "shape") {
    if (!selected) return;
    const id = Math.max(0, ...(selected.layers ?? []).map((layer) => layer.id)) + 1;
    const layer: SceneLayer = kind === "text"
      ? { id, kind, x: 15, y: 18, width: 50, text: "New text layer", fontSize: 30, color: "#ffffff", opacity: 1 }
      : { id, kind, x: 15, y: 18, width: 45, color: selected.accentColor || "#82aaff", opacity: 0.9 };
    updateSelected({ layers: [...(selected.layers ?? []), layer] });
    setActiveLayerId(id);
  }

  function removeSceneLayer(layerId: number) {
    if (!selected) return;
    const remaining = (selected.layers ?? []).filter((layer) => layer.id !== layerId);
    updateSelected({ layers: remaining });
    setActiveLayerId(remaining[0]?.id ?? null);
  }

  function handleLayerImage(file?: File) {
    if (!file || !selected) return;
    if (file.size > 2_500_000) { setNotice("Layer image is larger than 2.5 MB — compress it first (browser storage limit)."); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result || "");
      if (!url.startsWith("data:image/")) { setNotice("Could not read that image file."); return; }
      if (editingLayerId !== null) {
        updateSceneLayer(editingLayerId, { kind: "image", assetUrl: url, assetName: file.name });
      } else {
        const id = Math.max(0, ...(selected.layers ?? []).map((layer) => layer.id)) + 1;
        updateSelected({ layers: [...(selected.layers ?? []), { id, kind: "image", x: 55, y: 12, width: 35, assetUrl: url, assetName: file.name, opacity: 1 }] });
        setActiveLayerId(id);
      }
      setEditingLayerId(null);
      setNotice(`Layer image "${file.name}" attached.`);
    };
    reader.onerror = () => setNotice("Could not read that image file.");
    reader.readAsDataURL(file);
  }

  function attachStockAsset(asset: FreeMediaAsset) {
    if (!selected) return;
    const previousUrl = selected.assetUrl;
    if (previousUrl?.startsWith("blob:")) URL.revokeObjectURL(previousUrl);
    setLocalMediaFiles(current => { const next = { ...current }; delete next[selected.id]; return next; });
    updateSelected({
      kind: asset.kind,
      layout: selected.layout ?? "split-media",
      generatedImageId: undefined,
      assetName: asset.title,
      assetUrl: asset.mediaUrl,
      assetSourceUrl: asset.sourceUrl,
      assetProvider: asset.provider,
      assetLicense: asset.license,
      assetLicenseUrl: asset.licenseUrl,
      assetAuthor: asset.author
    });
    setShowMediaLibrary(false);
    setNotice(`${asset.provider} media attached to "${selected.title}".`);
  }

  function chooseTool(label: string) {
    if (label === "Templates") { setShowTemplatesModal(true); return; }
    if (label === "Media") { mediaRef.current?.click(); setActiveTool("Select"); return; }
    if (label === "Audio") { audioRef.current?.click(); setActiveTool("Select"); return; }
    setActiveTool(label);
    if (label === "Text") addScene("text");
    if (label === "Diagram") addScene("diagram");
    if (label === "Captions") addScene("caption");
  }

  function handleLoadBridgeInput() {
    const raw = bridgeInput.trim();
    if (!raw) return;
    try {
      if (raw.includes("bridgeProject=")) {
        const u = new URL(raw.startsWith("http") ? raw : `https://local${raw.startsWith("/") ? "" : "/"}${raw}`);
        const id = u.searchParams.get("bridgeProject");
        const token = u.searchParams.get("token");
        if (id && token) {
          void loadBridgeProject(id, token);
          return;
        }
      }
      const parts = raw.split(/\s+/);
      if (parts.length === 2) {
        void loadBridgeProject(parts[0], parts[1]);
        return;
      }
      setNotice("Paste the full studioUrl returned by ChatGPT Bridge (or '<projectId> <token>').");
    } catch {
      setNotice("Invalid Bridge URL format.");
    }
  }

  const canvasClass = aspectRatio === "9:16" ? "video-canvas ratio-portrait" : aspectRatio === "1:1" ? "video-canvas ratio-square" : "video-canvas";
  const accent = selected?.accentColor || "#82aaff";
  // Caption size must scale relative to the chosen caption style: the
  // renderer multiplies the big-caption base by 0.85 (sm) / 1.15 (lg) and
  // the pill base by 0.82 / 1.18. Applying the pill clamps to big captions
  // made "big + small" render at pill size in preview only.
  const captionFontSize = selected?.captionStyle === "big"
    ? selected?.captionSize === "sm" ? "clamp(17px,2.2vw,29px)" : selected?.captionSize === "lg" ? "clamp(23px,3vw,39px)" : undefined
    : selected?.captionSize === "sm" ? "clamp(9px,0.95vw,12px)" : selected?.captionSize === "lg" ? "clamp(12px,1.35vw,17px)" : undefined;
  const overlayAlpha = selected?.overlayOpacity ?? 0.55;

  return (
    <main className="studio-shell">
      <header className="topbar">
        <div className="brand"><div className="brand-mark"><Clapperboard size={19} /></div><div><strong>Lecture Studio</strong><span>CREATIVE WORKSPACE</span></div></div>
        <div className="top-divider" />
        <button className="project-name" onClick={() => { const next = window.prompt("Project name", projectName); if (next?.trim()) setProjectName(next.trim()); }}>{projectName}<ChevronDown size={14} /></button>
        <div className="save-state">
          <span className={`save-dot ${saveStatus === "error" ? "err" : ""}`} />
          {saveStatus === "loading" ? "Loading…" : saveStatus === "saving" ? "Saving…" : saveStatus === "error" ? "Save failed" : "Saved locally"}
        </div>
        <div className="top-actions">
          <button className="icon-button" aria-label="Undo" title="Undo" onClick={undo} disabled={!history.length}><Undo2 size={17} /></button>
          <button className="icon-button" aria-label="Redo" title="Redo" onClick={redo} disabled={!future.length}><Redo2 size={17} /></button>
          <button className="icon-button" aria-label="Help" title="Help" onClick={() => setShowHelpModal(true)}><CircleHelp size={17} /></button>
          <button className="beautifier-launch" onClick={() => setShowProjectsModal(true)}><FolderKanban size={15}/> Projects</button>
          <button className="beautifier-launch director-launch" onClick={() => setShowDirectorModal(true)}><Sparkles size={15}/> AI Director</button>
          <button className="beautifier-launch" onClick={() => setShowAssistantModal(true)}><MessageSquarePlus size={15}/> AI Assistant</button>
          <button className="beautifier-launch" onClick={() => setShowBridgeModal(true)}><Bot size={15}/> ChatGPT Bridge</button>
          <button className="beautifier-launch" onClick={() => setShowBeautifier(true)}><BookOpenText size={15}/> Lecture Beautifier</button>
          <button className="beautifier-launch settings-launch" onClick={() => setShowSettingsModal(true)} title="Open all studio settings"><Settings2 size={15}/> Settings</button>
           <button className="icon-button" title="Open project backup" aria-label="Open project backup" onClick={() => projectInputRef.current?.click()}><FolderOpen size={16}/></button>
          <button className="share-button" onClick={() => isExporting ? void exportVideo() : setShowExportModal(true)}>
            <Share2 size={14} /> {isExporting ? `Cancel (${exportProgress}%)` : "Export & Publish"}
          </button>
        </div>
      </header>

      {showBeautifier ? <LectureBeautifierWorkspace onBack={() => setShowBeautifier(false)} onSendText={sendBeautifierTextToEditor} onSendSlides={sendBeautifierSlidesToEditor} /> : <>
      <div className="workspace" style={{ gridTemplateColumns: `${showLeftPanel ? "246px" : "0px"} minmax(420px,1fr) ${showRightPanel ? "278px" : "0px"}` }}>
        <aside className="left-panel" style={{ display: showLeftPanel ? undefined : "none" }}>
          <DocumentReader onCreateStoryboard={applyGeneratedStoryboard} onAutoProduceProject={applyAutoProducedProject} initialScriptText={beautifierScriptText || undefined} autoProduceVoice={selectedVoice} />
          <div className="panel-heading"><span>CANVA STUDIO TOOLS</span><MoreHorizontal size={17} /></div>
          <button className="nav-item" onClick={() => setShowTemplatesModal(true)}><LayoutTemplate size={17} /> Scene templates</button>
          <button className="nav-item" onClick={() => mediaRef.current?.click()}><FolderOpen size={17} /> Import photo / video</button>
          <button className="nav-item" onClick={() => setShowMediaLibrary(true)}><Library size={17} /> Free stock library</button>
          <button className="nav-item" onClick={() => void voiceAllScenes(false)} disabled={ttsBusy}><Volume2 size={17} /> {ttsBusy ? "Generating voices…" : "Voice all scenes (Natural TTS)"}</button>
          <div className="panel-separator" />
          <div className="panel-heading"><span>SCENE SEQUENCE ({scenes.length})</span><span style={{ display: "flex", gap: 4 }}><button type="button" onClick={clearCurrentVideo} title="Clear video and start a new one" aria-label="Clear video and start a new one" style={{ display: "flex", alignItems: "center", gap: 5, height: 28, padding: "0 10px", borderRadius: 999, border: "1px solid #fecdd3", background: "#fff1f2", color: "#be123c", fontSize: 11, fontWeight: 700 }}><Trash2 size={14} />Clear video</button><button className="tiny-icon" onClick={() => addScene("text")} aria-label="Add scene"><Plus size={16} /></button></span></div>
          <div className="scene-list">
            {scenes.map((scene, index) => (
              <button key={scene.id} draggable onDragStart={(event) => { event.dataTransfer.setData("text/plain", String(scene.id)); event.dataTransfer.effectAllowed = "move"; }} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); reorderScene(Number(event.dataTransfer.getData("text/plain")), scene.id); }} className={activeScene === scene.id ? "scene-card active" : "scene-card"} onClick={() => setActiveScene(scene.id)}>
                <div className="scene-thumb">
                  <span className="scene-number">{String(index + 1).padStart(2, "0")}</span>
                  {scene.assetUrl && scene.kind !== "video" && scene.kind !== "audio" ? (
                    <img src={scene.assetUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: 6 }} />
                  ) : scene.kind === "diagram" ? <Grid2X2 size={21} /> : scene.kind === "image" ? <FileImage size={21} /> : scene.kind === "audio" ? <FileAudio size={21} /> : scene.kind === "title" || scene.kind === "text" ? <Type size={21} /> : <Captions size={21} />}
                </div>
                <div className="scene-meta" title={scene.title}><strong style={{ maxWidth: "100%" }}>{scene.title}</strong><span>{scene.duration} · {scene.layout || scene.kind}{scene.ttsAudioId || scene.ttsAudioUrl ? " · voiced" : ""}</span></div>
                <GripVertical size={15} className="scene-more" aria-hidden="true" />
              </button>
            ))}
          </div>
          <button className="add-scene" onClick={() => addScene("text")}><Plus size={16} /> Add scene</button>
          <div className="left-bottom"><div className="storage-label"><span>WORKSPACE</span><span>{projects.length} saved · {(storageUsage.bytes / 1024).toFixed(1)} KB</span></div><div className="storage-track"><i style={{ width: `${storageUsage.bytes ? Math.max(1, storageUsage.pct) : 0}%` }} /></div><span className="muted-small">Auto-saved in browser · Format {aspectRatio} · {renderCapable === false ? "MP4 rendering runs on your computer or VPS — see the export hub for the exact steps." : "MP4 export from the export hub."}</span></div>
        </aside>

        <section className="center-panel">
          <div className="canvas-toolbar">
            <div className="breadcrumb"><span>Scenes</span><ChevronRight size={14} /><strong title={selected?.title} style={{ maxWidth: 340, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{selected?.title}</strong></div>
            <div className="canvas-tools">
              <label className="caption-toggle"><input type="checkbox" checked={showCaptions} onChange={(e) => setShowCaptions(e.target.checked)} /> Captions</label>
              <select className="ratio-select" aria-label="Aspect ratio" value={aspectRatio} onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}>
                <option value="16:9">16:9 YouTube</option>
                <option value="9:16">9:16 Reels / Shorts</option>
                <option value="1:1">1:1 Square</option>
              </select>
              <button className="icon-button small" onClick={() => setZoom(Math.max(40, zoom - 5))} aria-label="Zoom out"><ZoomOut size={15} /></button><span className="zoom-value">{zoom}%</span>
              <button className="icon-button small" onClick={() => setZoom(Math.min(160, zoom + 5))} aria-label="Zoom in"><ZoomIn size={15} /></button>
              <button className="icon-button small" aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen preview"} title={isFullscreen ? "Exit fullscreen" : "Fullscreen preview"} onClick={() => { const el = stageRef.current; if (!el) return; if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined); else void el.requestFullscreen?.().catch(() => undefined); }}>{isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}</button>
              <button className="icon-button small" onClick={() => setShowLeftPanel((v) => !v)} aria-label="Toggle lecture panel" aria-pressed={showLeftPanel} title="Lecture panel (left)"><PanelLeft size={15} /></button>
              <button className="icon-button small" onClick={() => setShowRightPanel((v) => !v)} aria-label="Toggle inspector panel" aria-pressed={showRightPanel} title="Inspector panel (right)"><PanelRight size={15} /></button>
              <button className="icon-button small" onClick={() => setShowTimelinePanel((v) => !v)} aria-label="Toggle timeline panel" aria-pressed={showTimelinePanel} title="Timeline panel (bottom)"><PanelBottom size={15} /></button>
            </div>
          </div>
          <div className="canvas-stage" ref={stageRef} onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; }} onDrop={(e) => { e.preventDefault(); try { const raw = e.dataTransfer.getData("application/json"); if (!raw) return; const asset = JSON.parse(raw); if (asset && typeof asset.mediaUrl === "string") void attachStockAsset(asset); } catch { /* ignore drops from outside the media library */ } }}>
            <div key={`${selected?.id}-${transitionKey}`} dir={selectedRtl ? "rtl" : "ltr"} className={`${canvasClass} canvas-${selected?.background ?? "navy"} transition-${selected?.transition ?? "fade"}`} style={{ transform: `scale(${zoom / 68})`, textAlign: selected?.textAlign === "center" ? "center" : undefined }}>
              {scenes.length >= 3 && (scenes.length <= 12 ? (
                <div className="progress-rail" aria-hidden="true">
                  <div className="progress-rail-track" />
                  <div className="progress-rail-fill" style={{ width: `${scenes.length > 1 ? (activeIndex / (scenes.length - 1)) * 100 : 100}%`, background: accent }} />
                  {scenes.map((s, i) => <span key={s.id} className={`progress-node${i <= activeIndex ? " filled" : ""}`} style={i <= activeIndex ? { background: accent, borderColor: accent } : undefined}>{i + 1}</span>)}
                </div>
              ) : (
                <div className="progress-bar" aria-hidden="true"><div style={{ width: `${((activeIndex + 1) / scenes.length) * 100}%`, background: accent }} /></div>
              ))}
              {selected.badge && <div className="scene-badge" style={{ background: accent }}>{selected.badge.toUpperCase()}</div>}
              {selected?.assetUrl && selected.kind !== "video" && selected.kind !== "audio" && resolvedLayout !== "split-media" && (
                <img key={`${selected.id}-${selected.assetUrl}-${selected.mediaMotion || "zoom-in"}`} src={selected.assetUrl} alt={selected.assetName || "Scene visual"} onError={(event) => { const el = event.currentTarget; if (el.dataset.regenDone) { el.style.display = "none"; return; } el.dataset.regenDone = "1"; if (selected.generatedImageId || selected.assetUrl?.startsWith("/api/media/generated/")) void generateAiImageForSelected(); }} className={(selected.mediaMotion || "zoom-in") !== "none" ? `kb-${selected.mediaMotion || "zoom-in"}` : undefined} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: selected.mediaFit || "cover", filter: mediaFilterCss(selected.mediaFilter), animationDuration: `${Math.max(2, durationSeconds(selected.duration) / Math.max(1, selectedBullets.length))}s` }} />
              )}
              {selected?.assetUrl && selected.kind === "video" && resolvedLayout !== "split-media" && (
                <video src={selected.assetUrl} muted loop playsInline style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: selected.mediaFit || "cover", filter: mediaFilterCss(selected.mediaFilter) }} />
              )}
              {selected?.assetUrl && selected.kind !== "audio" && resolvedLayout !== "split-media" && (
                <div style={{ position: "absolute", inset: 0, background: `linear-gradient(180deg, rgba(10,18,35,${overlayAlpha}) 0%, rgba(10,18,35,${Math.min(0.9, overlayAlpha + 0.2)}) 100%)` }} />
              )}

              {resolvedLayout === "split-media" && selected?.assetUrl && selected.kind !== "audio" ? (
                <div className="canvas-split-grid">
                  <div className="canvas-split-copy">
                    <div className="eyebrow" style={{ color: accent }}><span style={{ background: accent }} /> LECTURE STUDIO · {String(activeIndex + 1).padStart(2, "0")}</div>
                    <h1 className={`fs-${selected?.fontScale || "md"}`}>{kineticWords(selected?.title || selected?.visualText || "", accent)}</h1>
                    {selected?.visualText && selected.visualText !== selected.title ? <h2 className="canvas-subtitle" style={{ color: subtitleColorFor(selected.background) }}>{selected.visualText}</h2> : null}
                    <ul className="canvas-bullets">
                      {selectedBullets.slice(0, 3).map((b, i) => (
                        <li key={i} className={playing && i === liveActiveStep ? "active-step" : playing && i > liveActiveStep ? "future-step" : ""} style={{ animationDelay: `${i * 0.35}s`, ...(playing && i === liveActiveStep ? { borderColor: accent } : {}) }}>
                          <b style={{ color: accent }}>●</b> {highlightTerm(b, selected?.title || "", accent)}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="canvas-split-media" style={{ borderColor: accent }}>
                    {selected.kind === "video" ? <video key={`${selected.id}-${selected.assetUrl}`} src={selected.assetUrl} muted loop playsInline autoPlay className={(selected.mediaMotion || "zoom-in") !== "none" ? `kb-${selected.mediaMotion || "zoom-in"}` : undefined} style={{ filter: mediaFilterCss(selected.mediaFilter), animationDuration: `${Math.max(2, durationSeconds(selected.duration) / Math.max(1, selectedBullets.length))}s` }} /> : <img key={`${selected.id}-${selected.assetUrl}-${selected.mediaMotion || "zoom-in"}`} src={selected.assetUrl} alt={selected.assetName || ""} onError={(event) => { const el = event.currentTarget; if (el.dataset.regenDone) { el.style.display = "none"; return; } el.dataset.regenDone = "1"; if (selected.generatedImageId || selected.assetUrl?.startsWith("/api/media/generated/")) void generateAiImageForSelected(); }} className={(selected.mediaMotion || "zoom-in") !== "none" ? `kb-${selected.mediaMotion || "zoom-in"}` : undefined} style={{ filter: mediaFilterCss(selected.mediaFilter), animationDuration: `${Math.max(2, durationSeconds(selected.duration) / Math.max(1, selectedBullets.length))}s` }} />}
                  </div>
                </div>
              ) : (
                <div className={`canvas-content ${resolvedLayout === "quote-spotlight" ? "quote-mode" : ""}`}>
                  <div className="eyebrow" style={{ color: accent }}><span style={{ background: accent }} /> LECTURE STUDIO · {String(activeIndex + 1).padStart(2, "0")}{selected?.kind === "diagram" ? ` · ${(selected.diagramType || "flowchart").toUpperCase()}` : ""}</div>
                  <h1 className={`fs-${selected?.fontScale || "md"}`}>{kineticWords(resolvedLayout === "quote-spotlight" ? (selected?.visualText || selected?.title || "") : (selected?.title || selected?.visualText || ""), accent)}</h1>
                  {resolvedLayout !== "quote-spotlight" && selected?.visualText && selected.visualText !== selected.title ? <h2 className="canvas-subtitle" style={{ color: subtitleColorFor(selected.background), textAlign: selected.textAlign === "center" ? "center" : undefined }}>{selected.visualText}</h2> : null}
                  {resolvedLayout === "diagram-visual" || selected?.kind === "diagram" ? (
                    diagramMode === "concept-map" ? (
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, flexWrap: "wrap" }}>
                        {selectedBullets.slice(0, 2).map((b, i) => <span key={i} className="canvas-diagram-box" style={{ borderColor: accent, padding: "8px 10px" }}><span>{b}</span></span>)}
                        <span style={{ border: `2px solid ${accent}`, borderRadius: 12, padding: "10px 14px", fontWeight: 800, background: "rgba(255,255,255,.12)" }}>{selected?.visualText || selected?.title}</span>
                        {selectedBullets.slice(2, 4).map((b, i) => <span key={i + 2} className="canvas-diagram-box" style={{ borderColor: accent, padding: "8px 10px" }}><span>{b}</span></span>)}
                      </div>
                    ) : diagramMode === "table" ? (
                      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                        <tbody>
                          {tableRows.map((row, ri) => (
                            <tr key={ri}>{Array.from({ length: tableCols }).map((_, ci) => (
                              <td key={ci} style={{ border: `1px solid ${accent}66`, padding: "6px 8px", background: ri === 0 && tableRows.length > 1 ? accent + "33" : "rgba(255,255,255,.06)", fontWeight: ri === 0 && tableRows.length > 1 ? 800 : 600 }}>{row[ci] ?? ""}</td>
                            ))}</tr>
                          ))}
                        </tbody>
                      </table>
                    ) : diagramMode === "chart" ? (
                      <div style={{ display: "grid", gap: 7, width: "100%" }}>
                        {chartData.map((entry, i) => (
                          <div key={i} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <span style={{ minWidth: 92, fontSize: 12, fontWeight: 700 }}>{entry.label}</span>
                            <span style={{ flex: 1, height: 14, borderRadius: 999, background: "rgba(255,255,255,.12)", overflow: "hidden", display: "block" }}><span style={{ display: "block", height: "100%", width: `${Math.max(3, (entry.value / chartMax) * 100)}%`, background: accent, borderRadius: 999 }} /></span>
                            <b style={{ color: accent, fontSize: 12, minWidth: 44, textAlign: "right" }}>{entry.raw}</b>
                          </div>
                        ))}
                      </div>
                    ) : diagramMode === "timeline" ? (
                      <div style={{ display: "grid", gap: 7, width: "100%", borderInlineStart: `3px solid ${accent}`, paddingInlineStart: 12 }}>
                        {selectedBullets.slice(0, 3).map((b, i) => (
                          <div key={i} className={`canvas-diagram-box ${playing && i === liveActiveStep ? "active-step" : ""}`} style={{ borderColor: accent, padding: "7px 10px" }}><b style={{ color: accent }}>{i + 1}</b><span>{b}</span></div>
                        ))}
                      </div>
                    ) : diagramMode === "comparison" ? (
                      <div className="canvas-diagram-grid">
                        {selectedBullets.slice(0, 4).map((b, i) => (
                          <div key={i} className={`canvas-diagram-box ${playing && i === liveActiveStep ? "active-step" : ""}`} style={{ borderColor: accent }}><b style={{ color: accent }}>{i < 2 ? "A" : "B"}</b><span>{b}</span></div>
                        ))}
                      </div>
                    ) : diagramMode === "hierarchy" ? (
                      <div style={{ display: "grid", gap: 6, width: "100%" }}>
                        {selectedBullets.slice(0, 3).map((b, i) => {
                          const parts = b.split(/\s*(?:\/|>)\s*/).map((part) => part.trim()).filter(Boolean);
                          const depth = parts.length > 1 ? parts.length - 1 : 0;
                          return <div key={i} className={`canvas-diagram-box ${playing && i === liveActiveStep ? "active-step" : ""}`} style={{ borderColor: accent, marginInlineStart: depth * 18, padding: "7px 10px" }}><b style={{ color: accent }}>L{depth + 1}</b><span>{parts[parts.length - 1] || b}</span></div>;
                        })}
                      </div>
                    ) : diagramMode === "venn" ? (
                      <div style={{ position: "relative", width: "100%", height: 150 }}>
                        {selectedBullets.slice(0, 3).map((b, i) => (
                          <span key={i} style={{ position: "absolute", left: i === 0 ? "3%" : i === 1 ? "33%" : "18%", top: i === 2 ? "34%" : "4%", width: "50%", height: 138, borderRadius: "50%", border: `2px solid ${accent}`, background: accent + "22", display: "flex", alignItems: "flex-start", justifyContent: i === 1 ? "flex-end" : "flex-start", padding: 12, fontSize: 12, fontWeight: 700, boxSizing: "border-box", lineHeight: 1.25 }}>{b}</span>
                        ))}
                        <span style={{ position: "absolute", left: "50%", top: "46%", transform: "translate(-50%,-50%)", fontSize: 12, fontWeight: 800, maxWidth: "30%", textAlign: "center", lineHeight: 1.25 }}>{selected?.visualText || selected?.title}</span>
                      </div>
                    ) : diagramMode === "vocabulary" ? (
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, width: "100%" }}>
                        {(selected.terms?.length ? selected.terms : selectedBullets.map((b): { term: string; meaning?: string; imageUrl?: string } => { const [term, ...rest] = b.split(/[:=—-]/).map((x) => x.trim()); return { term: term || b, meaning: rest.join(": ").trim() || undefined }; })).slice(0, 6).map((t, i) => (
                          <div key={i} className={`canvas-diagram-box ${playing && i === liveActiveStep ? "active-step" : ""}`} style={{ borderColor: accent, padding: 0, overflow: "hidden", textAlign: "center" }}>
                            {t.imageUrl ? <img src={t.imageUrl} alt="" style={{ width: "100%", height: 56, objectFit: "cover", display: "block" }} /> : <div style={{ height: 56, display: "grid", placeItems: "center", fontSize: 24, fontWeight: 900, color: accent, background: accent + "22" }}>{t.term.trim().charAt(0).toUpperCase()}</div>}
                            <div style={{ padding: "5px 8px 7px" }}><strong>{t.term}</strong>{t.meaning ? <div style={{ fontSize: 11, opacity: 0.8 }}>{t.meaning}</div> : null}</div>
                          </div>
                        ))}
                      </div>
                    ) : diagramMode === "quiz" ? (
                      <div style={{ display: "grid", gap: 6, width: "100%" }}>
                        <div className="canvas-diagram-box" style={{ borderColor: accent, fontWeight: 800 }}>{selectedBullets[0] || selected?.visualText || selected?.title}</div>
                        {selectedBullets.slice(1, 6).map((b, i) => {
                          const correct = /^[✓✔]\s/.test(b.trim()) || /^correct[:\s]/i.test(b.trim());
                          return <div key={i} className={`canvas-diagram-box ${playing && i + 1 === liveActiveStep ? "active-step" : ""}`} style={{ borderColor: correct ? "#22c55e" : accent }}><b style={{ color: accent }}>{String.fromCharCode(65 + i)}.</b><span>{b.replace(/^[✓✔]\s*/, "")}</span></div>;
                        })}
                      </div>
                    ) : diagramMode === "matrix" ? (
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, width: "100%" }}>
                        {[0, 1, 2, 3].map((i) => (
                          <div key={i} className={`canvas-diagram-box ${playing && i === liveActiveStep ? "active-step" : ""}`} style={{ borderColor: accent }}><b style={{ color: accent }}>Q{i + 1}</b><span>{selectedBullets[i] ?? "—"}</span></div>
                        ))}
                      </div>
                    ) : diagramMode === "cards" ? (
                      <div className="canvas-diagram-grid">
                        {selectedBullets.slice(0, 3).map((b, i) => (
                          <div key={i} className={`canvas-diagram-box ${playing && i === liveActiveStep ? "active-step" : ""}`} style={{ borderColor: accent }}><b style={{ color: accent }}>KEY {i + 1}</b><span>{b}</span></div>
                        ))}
                      </div>
                    ) : (
                      <div style={{ display: "flex", alignItems: "center", gap: 7, width: "100%" }}>
                        {selectedBullets.slice(0, 3).map((b, i, arr) => (
                          <div key={i} style={{ display: "contents" }}>
                            <div className={`canvas-diagram-box ${playing && i === liveActiveStep ? "active-step" : ""}`} style={{ borderColor: accent, flex: 1, padding: "9px 8px" }}><b style={{ color: accent }}>{i + 1}</b><span>{b}</span></div>
                            {i < arr.length - 1 ? <span style={{ color: accent, fontWeight: 800 }}>{selectedRtl ? "←" : "→"}</span> : null}
                          </div>
                        ))}
                      </div>
                    )
                  ) : resolvedLayout === "recap-checklist" ? (
                    <div className="canvas-checklist">
                      {selectedBullets.slice(0, 3).map((b, i) => (
                        <div key={i} className={`canvas-check-item ${playing && i === liveActiveStep ? "active-step" : ""}`} style={playing && i === liveActiveStep ? { borderColor: accent } : undefined}><span style={{ background: accent }}>✓</span>{b}</div>
                      ))}
                    </div>
                  ) : selectedBullets.length ? (
                    <ul className="canvas-bullets" style={{ maxWidth: "88%" }}>
                      {selectedBullets.slice(0, 3).map((b, i) => (
                        <li key={i} className={playing && i === liveActiveStep ? "active-step" : playing && i > liveActiveStep ? "future-step" : ""} style={{ animationDelay: `${i * 0.35}s`, ...(playing && i === liveActiveStep ? { borderColor: accent } : {}) }}>
                          <b style={{ color: accent }}>●</b> {highlightTerm(b, selected?.title || "", accent)}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>{selected?.description}</p>
                  )}
                  {activeCaptionText && (
                    <div
                      className={`canvas-caption-preview${selected?.captionPosition === "top" ? " caption-top" : ""}${selected?.captionStyle === "big" ? " big-caption" : ""}`}
                      style={{ fontSize: captionFontSize }}
                    >
                      {selected?.captionKaraoke && activeCaptionCue
                        ? captionWithHighlight(activeCaptionText, activeCaptionCue, liveAudioMs, accent, selected?.captionStyle === "big")
                        : activeCaptionText}
                    </div>
                  )}
                  <div className="canvas-bottom"><span>LECTURE VIDEO STUDIO</span><span>{selected?.ttsAudioUrl ? "VOICE SYNCED" : "VISUAL PREVIEW"}</span></div>
                </div>
              )}
              {resolvedLayout === "split-media" && selected?.assetUrl && activeCaptionText && (
                <div
                  className={`canvas-caption-split${selected?.captionPosition === "top" ? " caption-top" : ""}${selected?.captionStyle === "big" ? " big-caption" : ""}`}
                  style={{ fontSize: captionFontSize }}
                >
                  {selected?.captionKaraoke && activeCaptionCue
                    ? captionWithHighlight(activeCaptionText, activeCaptionCue, liveAudioMs, accent, selected?.captionStyle === "big")
                    : activeCaptionText}
                </div>
              )}
              {selected?.layers?.map((layer) => (
                layer.kind === "image" && layer.assetUrl ? (
                  <img key={`${selected?.id}-${layer.id}-${layerReplayNonce}`} src={layer.assetUrl} alt={layer.assetName || ""} style={{ position: "absolute", left: `${layer.x}%`, top: `${layer.y}%`, width: `${layer.width}%`, opacity: layer.opacity ?? 1, borderRadius: layer.blobMask ? "58% 42% 55% 45% / 55% 48% 52% 45%" : 8, zIndex: 6, pointerEvents: "none", ...layerPreviewAnimation(layer) }} />
                ) : layer.kind === "text" ? (
                  <div key={`${selected?.id}-${layer.id}-${layerReplayNonce}`} dir={hasArabicText(layer.text || "") ? "rtl" : "ltr"} style={{ position: "absolute", left: `${layer.x}%`, top: `${layer.y}%`, width: `${layer.width}%`, color: layer.color || "#ffffff", fontSize: layer.fontSize ?? 30, fontWeight: 700, background: "rgba(9,15,29,.45)", borderRadius: 8, padding: "6px 10px", opacity: layer.opacity ?? 1, zIndex: 6, pointerEvents: "none", ...layerPreviewAnimation(layer) }}>{layer.text}</div>
                ) : (
                  <div key={`${selected?.id}-${layer.id}-${layerReplayNonce}`} style={{ position: "absolute", left: `${layer.x}%`, top: `${layer.y}%`, width: `${layer.width}%`, height: 56, borderRadius: 14, background: layer.color || accent, opacity: layer.opacity ?? 0.9, zIndex: 6, pointerEvents: "none", ...layerPreviewAnimation(layer) }} />
                )
              ))}
            </div>
          </div>
          <div className="playback-bar">
            <div className="playback-left">
              <button className="play-button" onClick={() => void playSyncedFullLesson()} disabled={ttsBusy && !playing} aria-label={playing ? "Pause preview" : "Play synced preview"}>
                {ttsBusy ? <LoaderCircle size={13} className="reader-spin" /> : playing ? <Square size={13} fill="currentColor" /> : <Play size={14} fill="currentColor" />}
              </button>
              <span className="timecode">{playing ? "PLAYING SYNCED" : "READY"} <i>·</i> {formatPlayhead(elapsedBeforeSelected + sceneElapsedSec)} <i>/</i> {duration}</span>
            </div>
            <div className="playback-track" title="Click to jump to that point" style={{ cursor: "pointer" }} role="slider" tabIndex={0} aria-label="Seek playback" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(playbackPercent)} aria-valuetext={`${formatPlayhead(elapsedBeforeSelected + sceneElapsedSec)} of ${duration}`} onClick={(event) => { const rect = event.currentTarget.getBoundingClientRect(); if (rect.width > 0) seekPlaybackToRatio((event.clientX - rect.left) / rect.width); }} onKeyDown={(event) => { const currentRatio = totalSeconds > 0 ? (elapsedBeforeSelected + sceneElapsedSec) / totalSeconds : 0; if (event.key === "ArrowRight" || event.key === "ArrowUp") { event.preventDefault(); seekPlaybackToRatio(currentRatio + 0.02); } else if (event.key === "ArrowLeft" || event.key === "ArrowDown") { event.preventDefault(); seekPlaybackToRatio(currentRatio - 0.02); } else if (event.key === "Home") { event.preventDefault(); seekPlaybackToRatio(0); } else if (event.key === "End") { event.preventDefault(); seekPlaybackToRatio(0.999); } }}><span style={{ width: `${playbackPercent}%` }} /></div>
            <button className="icon-button small" aria-label="Play or generate scene voice" title="Play or generate scene voice" onClick={() => void playSingleSceneVoice()} disabled={ttsBusy}><Volume2 size={16} /></button>
          </div>
        </section>

        <aside className="right-panel" style={{ display: showRightPanel ? undefined : "none" }}>
          <div className="inspector-title"><div><span>PROPERTIES</span><strong>Canva Scene Editor</strong></div><Settings2 size={17} /></div>
          {selected && <>
            <div className="inspector-section">
              <div className="section-label">LAYOUT & STYLE</div>
              <label className="field-label">Scene title</label><input className="text-field" value={selected.title} onChange={(event) => updateSelected({ title: event.target.value })} />
              <label className="field-label">Badge (optional pill label)<input className="text-field" value={selected.badge || ""} placeholder="e.g. KEY TERM" onChange={(event) => updateSelected({ badge: event.target.value || undefined })} /></label>
              <label className="field-label">Canva layout</label>
              <select className="studio-select" value={resolvedLayout} onChange={(e) => updateSelected({ layout: e.target.value as SceneLayout })}>
                {CANVA_TEMPLATES.filter((t, i, arr) => arr.findIndex(x => x.layout === t.layout) === i).map(t => <option key={t.layout} value={t.layout}>{t.name}</option>)}
              </select>
              <label className="field-label">Scene type</label>
              <select className="studio-select" value={selected.kind} onChange={(event) => updateSelected({ kind: event.target.value as SceneKind })}>
                {(["title", "text", "diagram", "image", "video", "audio", "caption"] as SceneKind[]).map((kind) => <option key={kind} value={kind}>{kind[0].toUpperCase() + kind.slice(1)}</option>)}
              </select>
              {(selected.kind === "diagram" || resolvedLayout === "diagram-visual") && (
                <>
                  <label className="field-label">Diagram layout</label>
                  <select className="studio-select" value={selected.diagramType || "flowchart"} onChange={(event) => updateSelected({ diagramType: event.target.value as DiagramStyle })}>
                    <option value="flowchart">Flowchart (Step → Step)</option>
                    <option value="comparison">Comparison (A vs B columns)</option>
                    <option value="timeline">Timeline (nodes · dates like 2020: event)</option>
                    <option value="cards">Concept Cards</option>
                    <option value="concept-map">Concept Map (center + connected ideas)</option>
                    <option value="table">Data Table (bullets with | separators)</option>
                    <option value="chart">Bar Chart (bullets like Label: 42)</option>
                    <option value="hierarchy">Hierarchy Tree (bullets like Root / Child / Leaf)</option><option value="pyramid">Pyramid (levels top to base)</option><option value="steps">Steps Chain (linked sequence)</option><option value="waveform">Waveform (audio bars)</option>
                    <option value="venn">Venn Diagram (2-3 overlapping sets)</option>
                    <option value="matrix">2×2 Matrix (four quadrants)</option>
                    <option value="quiz">Quiz Card (question + options + answer)</option>
                    <option value="vocabulary">Vocabulary Picture Cards (term + meaning + image)</option>
                  </select>
                </>
              )}
              <div className="director-grid" style={{ gridTemplateColumns: "1fr 1fr", marginTop: 8 }}>
                <label>Font size
                  <select className="studio-select" value={selected.fontScale || "md"} onChange={(e) => updateSelected({ fontScale: e.target.value as Scene["fontScale"] })}>
                    <option value="sm">Small</option><option value="md">Medium</option><option value="lg">Large</option><option value="xl">Extra Large</option>
                  </select>
                </label>
                <label>Transition
                  <select className="studio-select" value={selected.transition} onChange={(event) => updateSelected({ transition: event.target.value as TransitionKind })}>
                    <option value="fade">Fade</option><option value="slide">Slide</option><option value="zoom">Zoom</option><option value="wipe">Wipe</option><option value="flip">Flip</option><option value="push">Push</option><option value="none">None</option>
                  </select>
                </label>
              </div>
              <label className="field-label">Accent color</label>
              <div className="swatch-row">
                {ACCENT_SWATCHES.map(hex => (
                  <button key={hex} type="button" className={accent === hex ? "swatch active" : "swatch"} style={{ background: hex }} onClick={() => updateSelected({ accentColor: hex })} aria-label={`Accent ${hex}`} />
                ))}
              </div>
              <div className="director-grid" style={{ gridTemplateColumns: "1fr 1fr", marginTop: 8 }}>
                <label>Background
                  <select className="studio-select" value={selected.background || "navy"} onChange={(e) => updateSelected({ background: e.target.value })}>
                    <option value="navy">Navy gradient</option><option value="blue">Blue gradient</option><option value="light">Light</option><option value="dark">Dark</option><option value="paper">Paper (cream)</option><option value="teal">Teal bold</option><option value="purple">Purple bold</option><option value="board">Whiteboard</option>
                  </select>
                </label>
                <label>Text align
                  <select className="studio-select" value={selected.textAlign ?? (resolvedLayout === "hero-title" || resolvedLayout === "quote-spotlight" ? "center" : "start")} onChange={(e) => updateSelected({ textAlign: e.target.value as Scene["textAlign"] })}>
                    <option value="start">Start</option><option value="center">Center</option>
                  </select>
                </label>
              </div>
              <label className="field-label">Duration (mm:ss)</label><div className="duration-field"><Clock3 size={15} /><input inputMode="numeric" placeholder="00:15" aria-label="Scene duration" value={selected.duration} onChange={(event) => { const value = event.target.value; if (/^\d{0,4}(:\d{0,2})?$/.test(value)) updateSelected({ duration: value }); }} onBlur={() => { if (!/^\d{1,4}:\d{2}$/.test(selected.duration) || Number(selected.duration.split(":")[1]) > 59) updateSelected({ duration: "00:15" }); else { const [m, s] = selected.duration.split(":").map(Number); updateSelected({ duration: formatDuration(m * 60 + s) }); } }} /></div>
            </div>

            <div className="inspector-section">
              <div className="section-label">CONTENT, MEDIA & VOICE</div>
              <label className="field-label">Headline / visual text</label><textarea dir={selectedRtl ? "rtl" : "ltr"} className="notes-field" rows={2} value={selected.visualText} onChange={(event) => updateSelected({ visualText: event.target.value })} />
              <label className="field-label">Key bullet points (one per line)</label><textarea dir={selectedRtl ? "rtl" : "ltr"} className="notes-field" rows={3} placeholder="Point 1&#10;Point 2&#10;Point 3" value={(selected.bullets ?? []).join("\n")} onChange={(e) => updateSelected({ bullets: e.target.value.split("\n").map(l => l.trim()).filter(Boolean).slice(0, 6) })} />
              <label className="field-label">Spoken narration script</label><textarea dir={selectedRtl ? "rtl" : "ltr"} className="notes-field" value={selected.description} onChange={(event) => updateSelected({ description: event.target.value, ttsAudioId: undefined, ttsAudioUrl: undefined, ttsVoice: undefined, audioDurationSec: undefined, captions: undefined })} rows={4} />
              {selected.sourceRef && <div className="attached-asset" dir={hasArabicText(selected.sourceRef) ? "rtl" : "ltr"} title={selected.sourceRef}><BookOpenText size={14} /><span>Source: {selected.sourceRef.length > 140 ? `${selected.sourceRef.slice(0, 140)}…` : selected.sourceRef}</span></div>}
              <label className="field-label">Natural neural voice</label>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <select style={{ flex: 1 }} className="studio-select" value={selected.narrationVoice ?? selectedVoice} onChange={(e) => updateSelected({ narrationVoice: e.target.value, ttsAudioId: undefined, ttsAudioUrl: undefined, captions: undefined, audioDurationSec: undefined })}>
                  {VOICE_OPTIONS.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
                </select>
                <button type="button" onClick={() => void previewVoiceSample(selected.narrationVoice ?? selectedVoice)} aria-label="Preview this voice" title="Hear a short sample of this voice"><Play size={14} /></button>
              </div>
              <div className="director-grid" style={{ gridTemplateColumns: "1fr 1fr", marginTop: 8 }}>
                <label>Speech speed
                  <select className="studio-select" value={selected.narrationRate ?? selectedRate} onChange={(e) => updateSelected({ narrationRate: e.target.value, ttsAudioId: undefined, ttsAudioUrl: undefined, captions: undefined, audioDurationSec: undefined })}>
                    <option value="-20%">Very slow</option><option value="-10%">Slow</option><option value="+0%">Normal</option><option value="+10%">Fast</option><option value="+20%">Very fast</option>
                  </select>
                </label>
                <label>Voice pitch
                  <select className="studio-select" value={selected.narrationPitch ?? selectedPitch} onChange={(e) => updateSelected({ narrationPitch: e.target.value, ttsAudioId: undefined, ttsAudioUrl: undefined, captions: undefined, audioDurationSec: undefined })}>
                    <option value="-10Hz">Lower</option><option value="-5Hz">Slightly lower</option><option value="+0Hz">Normal</option><option value="+5Hz">Slightly higher</option><option value="+10Hz">Higher</option>
                  </select>
                </label>
              </div>
              <div className="attached-asset"><AudioLines size={14} /><span>{selected.ttsAudioUrl ? `Generated: ${selected.ttsVoice ?? "voice"} · ${selected.audioDurationSec ?? "?"}s` : `Settings for this scene · ${(selected.narrationVoice ?? selectedVoice) === "auto" ? "Automatic voice" : (VOICE_OPTIONS.find(v => v.id === (selected.narrationVoice ?? selectedVoice))?.label ?? selected.narrationVoice)}`}</span></div>
              {selected.ttsVoice?.startsWith("google-translate:") && <p className="muted-small" style={{ marginTop: 6 }}>Actual voice: Google Translate fallback — Edge Neural could not be reached from this server (blocked/403), so the selected neural voice was substituted. Accept Groq Orpheus terms or generate voice on a local host for the neural voice.</p>}
              <div className="scene-action-grid" style={{ marginTop: 8 }}>
                <button onClick={() => void previewSelectedVoice()} disabled={voicePreviewBusy || ttsBusy}>{voicePreviewBusy ? <LoaderCircle size={14} className="reader-spin" /> : <Play size={14} />}Preview voice</button>
                <button onClick={() => void generateSceneVoice()} disabled={ttsBusy || !selected.description.trim()}>{ttsBusy ? <LoaderCircle size={14} className="reader-spin" /> : <Volume2 size={14} />}{selected.ttsAudioUrl ? "Regenerate voice" : "Generate voice"}</button>
                <button onClick={() => void playSingleSceneVoice()} disabled={ttsBusy || !selected.ttsAudioUrl && !selected.description.trim()}><Play size={14} />Listen</button>
                <button onClick={() => { commit(scenes.map(scene => ({ ...scene, narrationVoice: selected.narrationVoice ?? selectedVoice, narrationRate: selected.narrationRate ?? selectedRate, narrationPitch: selected.narrationPitch ?? selectedPitch }))); setNotice("Voice settings applied to all scenes. Existing recordings are preserved; use Regenerate all to apply the new settings to every scene."); }}><Check size={14} />Apply to all scenes</button>
                <button onClick={() => void voiceAllScenes(false)} disabled={ttsBusy}><AudioLines size={14} />Regenerate all</button>
                <button onClick={() => updateSelected({ ttsAudioId: undefined, ttsAudioUrl: undefined, ttsVoice: undefined, audioDurationSec: undefined, captions: undefined })} disabled={!selected.ttsAudioUrl && !selected.ttsAudioId}><X size={14} />Remove voice</button>
                <label className="field-label">Media search query<input className="text-field" value={selected.mediaQuery || ""} placeholder="Keywords for stock search…" onChange={(e) => updateSelected({ mediaQuery: e.target.value })} /></label>
                <button onClick={() => setShowMediaLibrary(true)}><Library size={14} />Stock media</button>
                <button onClick={() => void generateAiImageForSelected()} disabled={aiImageBusy}>{aiImageBusy ? <LoaderCircle size={14} className="reader-spin" /> : <WandSparkles size={14} />}AI image</button>
              </div>
              {selected.assetUrl && selected.kind !== "audio" && (
                <>
                  <label className="field-label">Media fit
                    <select className="studio-select" value={selected.mediaFit || "cover"} onChange={(e) => updateSelected({ mediaFit: e.target.value as Scene["mediaFit"] })}>
                      <option value="cover">Cover (fill frame)</option><option value="contain">Contain (full image)</option>
                    </select>
                  </label>
                  <label className="field-label">Media motion
                    <select className="studio-select" value={selected.mediaMotion || "zoom-in"} onChange={(e) => updateSelected({ mediaMotion: e.target.value as Scene["mediaMotion"] })}>
                      <option value="zoom-in">Slow zoom in</option><option value="zoom-out">Slow zoom out</option><option value="pan-left">Pan left</option><option value="pan-right">Pan right</option><option value="float">Gentle float</option><option value="none">None (static)</option>
                    </select>
                  </label>
                  <label className="field-label">Color filter
                    <select className="studio-select" value={selected.mediaFilter || "none"} onChange={(e) => updateSelected({ mediaFilter: e.target.value as Scene["mediaFilter"] })}>
                      <option value="none">None (original colors)</option><option value="vivid">Vivid (pop)</option><option value="cinematic">Cinematic</option><option value="noir">Noir (B/W contrast)</option><option value="warm">Warm</option><option value="cool">Cool</option><option value="mono">Mono</option>
                    </select>
                  </label>
                  <label className="field-label">Overlay darkness ({Math.round(overlayAlpha * 100)}%)
                    <input type="range" min={10} max={85} value={Math.round(overlayAlpha * 100)} onChange={(e) => updateSelected({ overlayOpacity: Number(e.target.value) / 100 })} />
                  </label>
                </>
              )}
              {selected.ttsVoice && <div className="attached-asset"><AudioLines size={14} /><span>Voice: {selected.ttsVoice} ({selected.audioDurationSec ?? "?"}s)</span></div>}
              {selected.ttsAudioUrl && (
                <div>
                  <label className="field-label">Narration volume ({Math.round((selected.narrationVolume ?? 1) * 100)}%)
                    <input type="range" min={0} max={100} value={Math.round((selected.narrationVolume ?? 1) * 100)} onChange={(e) => updateSelected({ narrationVolume: Number(e.target.value) / 100 })} />
                  </label>
                  <div className="director-grid" style={{ gridTemplateColumns: "1fr 1fr", marginTop: 8 }}>
                    <label>Narration fade in (render)
                      <select className="studio-select" value={String(selected.audioFadeInSec ?? 0)} onChange={(e) => updateSelected({ audioFadeInSec: Number(e.target.value) })}>
                        <option value="0">None</option><option value="0.5">0.5s</option><option value="1">1s</option><option value="2">2s</option>
                      </select>
                    </label>
                    <label>Narration fade out (render)
                      <select className="studio-select" value={String(selected.audioFadeOutSec ?? 0)} onChange={(e) => updateSelected({ audioFadeOutSec: Number(e.target.value) })}>
                        <option value="0">None</option><option value="0.5">0.5s</option><option value="1">1s</option><option value="2">2s</option>
                      </select>
                    </label>
                  </div>
                </div>
              )}
              {showCaptions && (
                <div>
                  <div className="field-label" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span>Captions — edit cues</span>
                    <button type="button" className="tiny-icon" title="Add caption cue" aria-label="Add caption cue" onClick={() => { const cues = selected.captions ?? []; const start = cues.length ? cues[cues.length - 1].endMs : 0; updateSelected({ captions: [...cues, { startMs: start, endMs: start + 2000, text: "" }] }); }}><Plus size={13} /></button>
                  </div>
                  {selected.captions?.length ? (
                    <div style={{ display: "grid", gap: 6, maxHeight: 190, overflow: "auto" }}>
                      {selected.captions.map((cue, idx) => (
                        <div key={idx} style={{ display: "grid", gridTemplateColumns: "64px 64px 1fr 28px", gap: 6, alignItems: "center" }}>
                          <input type="number" min={0} step={0.5} className="text-field" aria-label={`Caption ${idx + 1} start seconds`} value={Number((cue.startMs / 1000).toFixed(1))} onChange={(e) => updateSelected({ captions: selected.captions?.map((c, ci) => ci === idx ? { ...c, startMs: Math.max(0, Math.round(Number(e.target.value || 0) * 1000)) } : c) })} />
                          <input type="number" min={0} step={0.5} className="text-field" aria-label={`Caption ${idx + 1} end seconds`} value={Number((cue.endMs / 1000).toFixed(1))} onChange={(e) => updateSelected({ captions: selected.captions?.map((c, ci) => ci === idx ? { ...c, endMs: Math.max(0, Math.round(Number(e.target.value || 0) * 1000)) } : c) })} />
                          <textarea className="notes-field" rows={1} value={cue.text} aria-label={`Caption cue ${idx + 1}`} onChange={(e) => updateSelected({ captions: selected.captions?.map((c, ci) => ci === idx ? { ...c, text: e.target.value } : c) })} />
                          <button type="button" className="tiny-icon" aria-label="Delete caption cue" onClick={() => updateSelected({ captions: selected.captions?.filter((_, ci) => ci !== idx) })}><X size={13} /></button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="muted-small">{selected.ttsAudioUrl ? "No timed captions yet — use + to add a cue manually, or regenerate the voice." : "Generate the scene voice to get timed cues, or add cues manually."}</p>
                  )}
                  <div className="director-grid" style={{ gridTemplateColumns: "1fr 1fr", marginTop: 8 }}>
                    <label>Position
                      <select className="studio-select" value={selected.captionPosition || "bottom"} onChange={(e) => updateSelected({ captionPosition: e.target.value as "bottom" | "top" })}>
                        <option value="bottom">Bottom</option><option value="top">Top</option>
                      </select>
                    </label>
                    <label>Size
                      <select className="studio-select" value={selected.captionSize || "md"} onChange={(e) => updateSelected({ captionSize: e.target.value as "sm" | "md" | "lg" })}>
                        <option value="sm">Small</option><option value="md">Medium</option><option value="lg">Large</option>
                      </select>
                    </label>
                  </div>
                  <label className="field-label">Caption style
                    <select className="studio-select" value={selected.captionStyle || "pill"} onChange={(e) => updateSelected({ captionStyle: e.target.value as Scene["captionStyle"] })}>
                      <option value="pill">Pill (bottom bar)</option><option value="big">Big center words</option><option value="tiktok">TikTok pop words</option>
                    </select>
                  </label>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
                    <input type="checkbox" checked={Boolean(selected.captionKaraoke)} onChange={(e) => updateSelected({ captionKaraoke: e.target.checked })} />
                    Highlight each spoken word
                  </label>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
                    <input type="checkbox" checked={selected.showCaptions !== false} onChange={(e) => updateSelected({ showCaptions: e.target.checked })} />
                    Show captions on this scene in the video
                  </label>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
                    <input type="checkbox" checked={Boolean(selected.lowerThird)} onChange={(e) => updateSelected({ lowerThird: e.target.checked })} />
                    Lower-third title bar over the media
                  </label>
                </div>
              )}
              {selected.assetName && <div className="attached-asset"><FileImage size={14} /><span>{selected.assetName}{selected.assetProvider ? ` · ${selected.assetProvider}` : ""}{selected.assetLicense ? ` · ${selected.assetLicense}` : ""}</span><button onClick={() => { if (selected.assetUrl?.startsWith("blob:")) URL.revokeObjectURL(selected.assetUrl); setLocalMediaFiles(current => { const next = { ...current }; delete next[selected.id]; return next; }); updateSelected({ assetName: undefined, assetUrl: undefined, generatedImageId: undefined, assetSourceUrl: undefined, assetProvider: undefined, assetLicense: undefined, assetLicenseUrl: undefined, assetAuthor: undefined }); }} aria-label="Remove attached file"><X size={14} /></button></div>}
            </div>

            <div className="inspector-section">
              <div className="section-label">BACKGROUND MUSIC</div>
              <div className="scene-action-grid">
                <button onClick={() => bgMusicInputRef.current?.click()}><Music2 size={14} />{bgMusicFile ? "Change music" : "Add music"}</button>
                <button onClick={toggleBgMusicPreview} disabled={!bgMusicFile && !bgMusicUrl}>{bgMusicPlaying ? <Square size={14} /> : <Play size={14} />}{bgMusicPlaying ? "Stop preview" : "Preview music"}</button>
                <button onClick={() => { setBgMusicFile(undefined); setBgMusicUrl(undefined); }} disabled={!bgMusicFile && !bgMusicUrl}><X size={14} />Clear music</button>
              </div>
              <div style={{ marginTop: 10 }}>
                <div style={{ display: "flex", gap: 6 }}>
                  <input className="text-field" placeholder="Search free music (Openverse)…" value={musicQuery} onChange={(e) => setMusicQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void searchMusicTracks(); }} aria-label="Search free background music" />
                  <button onClick={() => void searchMusicTracks()} disabled={musicBusy} style={{ whiteSpace: "nowrap" }}>{musicBusy ? "Searching…" : "Search"}</button>
                </div>
                {musicResults.map((track) => (
                  <div key={track.id} style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6 }}>
                    <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{track.title} <small style={{ opacity: 0.65 }}>· {track.creator || "Unknown artist"}{track.license ? ` · ${track.license}` : ""}{track.durationSec ? ` · ${Math.round(track.durationSec)}s` : ""}</small></span>
                    <button onClick={() => useMusicTrack(track)} style={{ whiteSpace: "nowrap" }}>Use</button>
                  </div>
                ))}
              </div>
              {(bgMusicFile || bgMusicUrl) && (
                <>
                  <label className="field-label">Music volume ({Math.round(musicVolume * 100)}%)
                    <input type="range" min={5} max={80} value={Math.round(musicVolume * 100)} onChange={(e) => setMusicVolume(Number(e.target.value) / 100)} />
                  </label>
                  <div className="director-grid" style={{ gridTemplateColumns: "1fr 1fr", marginTop: 8 }}>
                    <label>Music fade in
                      <select className="studio-select" value={String(musicFadeInSec)} onChange={(e) => setMusicFadeInSec(Number(e.target.value))}>
                        <option value="0">None</option><option value="1">1s</option><option value="2">2s</option><option value="4">4s</option>
                      </select>
                    </label>
                    <label>Music fade out
                      <select className="studio-select" value={String(musicFadeOutSec)} onChange={(e) => setMusicFadeOutSec(Number(e.target.value))}>
                        <option value="0">None</option><option value="1">1s</option><option value="2">2s</option><option value="4">4s</option>
                      </select>
                    </label>
                  </div>
                </>
              )}
            </div>

            <div className="inspector-section">
              <div className="section-label">LAYERS</div>
              <div className="scene-action-grid">
                <button onClick={() => addSceneLayer("text")}><Type size={14} />Text layer</button>
                <button onClick={() => addSceneLayer("shape")}><Grid2X2 size={14} />Shape layer</button>
                <button onClick={() => { setEditingLayerId(null); layerImageInputRef.current?.click(); }}><ImagePlus size={14} />Image layer…</button>
                <button onClick={() => activeLayer && moveSceneLayer(activeLayer.id, 1)} disabled={!activeLayer}><ArrowUp size={14} />Bring front</button>
                <button onClick={() => activeLayer && moveSceneLayer(activeLayer.id, -1)} disabled={!activeLayer}><ArrowDown size={14} />Send back</button>
                <button onClick={() => activeLayer && removeSceneLayer(activeLayer.id)} disabled={!activeLayer}><X size={14} />Remove layer</button>
              </div>
              {activeLayer ? (
                <>
                  <label className="field-label">Active layer</label>
                  <select className="studio-select" value={activeLayer.id} onChange={(e) => setActiveLayerId(Number(e.target.value))}>
                    {(selected.layers ?? []).map((layer, index) => (
                      <option key={layer.id} value={layer.id}>{layer.kind} {index + 1}{layer.text ? ` — ${layer.text.slice(0, 24)}` : layer.assetName ? ` — ${layer.assetName}` : ""}</option>
                    ))}
                  </select>
                  <label className="field-label">Layer type</label>
                  <select className="studio-select" value={activeLayer.kind} onChange={(e) => updateSceneLayer(activeLayer.id, { kind: e.target.value as SceneLayer["kind"] })}>
                    <option value="image">Image</option><option value="text">Text</option><option value="shape">Shape</option>
                  </select>
                  <label className="field-label">Position X ({activeLayer.x}%)
                    <input type="range" min={0} max={90} value={activeLayer.x} onChange={(e) => updateSceneLayer(activeLayer.id, { x: Number(e.target.value) })} />
                  </label>
                  <label className="field-label">Position Y ({activeLayer.y}%)
                    <input type="range" min={0} max={90} value={activeLayer.y} onChange={(e) => updateSceneLayer(activeLayer.id, { y: Number(e.target.value) })} />
                  </label>
                  <label className="field-label">Width ({activeLayer.width}%)
                    <input type="range" min={10} max={100} value={activeLayer.width} onChange={(e) => updateSceneLayer(activeLayer.id, { width: Number(e.target.value) })} />
                  </label>
                  {activeLayer.kind === "image" && (
                    <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
                      <input type="checkbox" checked={Boolean(activeLayer.blobMask)} onChange={(e) => updateSceneLayer(activeLayer.id, { blobMask: e.target.checked })} />
                      Blob mask shape
                    </label>
                  )}
                  <label className="field-label">Opacity ({Math.round((activeLayer.opacity ?? 1) * 100)}%)
                    <input type="range" min={10} max={100} value={Math.round((activeLayer.opacity ?? 1) * 100)} onChange={(e) => updateSceneLayer(activeLayer.id, { opacity: Number(e.target.value) / 100 })} />
                  </label>
                  <label className="field-label">Entrance animation
                    <select className="studio-select" value={activeLayer.animation || "none"} onChange={(e) => updateSceneLayer(activeLayer.id, { animation: e.target.value as SceneLayerAnimation })}>
                      <option value="none">None (visible immediately)</option>
                      <option value="fade">Fade in</option>
                      <option value="slide">Slide up</option>
                      <option value="zoom">Zoom in</option>
                    </select>
                  </label>
                  {activeLayer.animation && activeLayer.animation !== "none" && (
                    <>
                      <label className="field-label">Animation delay ({activeLayer.animationDelayMs ?? 0} ms)
                        <input type="range" min={0} max={3000} step={100} value={activeLayer.animationDelayMs ?? 0} onChange={(e) => updateSceneLayer(activeLayer.id, { animationDelayMs: Number(e.target.value) })} />
                      </label>
                      <label className="field-label">Animation duration ({activeLayer.animationDurationMs ?? 600} ms)
                        <input type="range" min={200} max={2500} step={100} value={activeLayer.animationDurationMs ?? 600} onChange={(e) => updateSceneLayer(activeLayer.id, { animationDurationMs: Number(e.target.value) })} />
                      </label>
                      <div className="scene-action-grid" style={{ marginTop: 8 }}>
                        <button type="button" onClick={() => setLayerReplayNonce((value) => value + 1)}><Play size={14} />Replay entrance</button>
                      </div>
                    </>
                  )}
                  {activeLayer.kind === "text" && (
                    <>
                      <label className="field-label">Layer text</label>
                      <textarea dir={hasArabicText(activeLayer.text || "") ? "rtl" : "ltr"} className="notes-field" rows={2} value={activeLayer.text ?? ""} onChange={(e) => updateSceneLayer(activeLayer.id, { text: e.target.value })} />
                      <label className="field-label">Font size ({activeLayer.fontSize ?? 30}px)
                        <input type="range" min={12} max={72} value={activeLayer.fontSize ?? 30} onChange={(e) => updateSceneLayer(activeLayer.id, { fontSize: Number(e.target.value) })} />
                      </label>
                      <label className="field-label">Text color<input type="color" value={activeLayer.color || "#ffffff"} onChange={(e) => updateSceneLayer(activeLayer.id, { color: e.target.value })} /></label>
                    </>
                  )}
                  {activeLayer.kind === "shape" && (
                    <label className="field-label">Shape color<input type="color" value={activeLayer.color || "#82aaff"} onChange={(e) => updateSceneLayer(activeLayer.id, { color: e.target.value })} /></label>
                  )}
                  {activeLayer.kind === "image" && (
                    <>
                      <div className="attached-asset"><FileImage size={14} /><span>{activeLayer.assetName || "No image attached yet"}</span></div>
                      <div className="scene-action-grid" style={{ marginTop: 8 }}>
                        <button onClick={() => { setEditingLayerId(activeLayer.id); layerImageInputRef.current?.click(); }}><ImagePlus size={14} />Attach / replace image</button>
                      </div>
                    </>
                  )}
                </>
              ) : (
                <p className="muted-small">No layers yet. Add a text, shape, or image layer above the scene layout; the layout media remains the primary visual.</p>
              )}
              <input ref={layerImageInputRef} type="file" accept="image/*" hidden onChange={(event) => { handleLayerImage(event.target.files?.[0]); event.currentTarget.value = ""; }} />
            </div>

            <div className="inspector-section">
              <div className="section-label">SCENE ACTIONS</div>
              <div className="scene-action-grid">
                <button onClick={duplicateScene}><Copy size={14} />Duplicate</button><button onClick={deleteScene}><Trash2 size={14} />Delete</button>
                <button onClick={() => moveScene(-1)} disabled={activeIndex === 0}><ArrowUp size={14} />Move up</button><button onClick={() => moveScene(1)} disabled={activeIndex === scenes.length - 1}><ArrowDown size={14} />Move down</button>
                <button onClick={splitSelectedScene}><Scissors size={14} />Split scene</button><button onClick={mergeWithNextScene} disabled={activeIndex >= scenes.length - 1}><Merge size={14} />Merge next</button>
              </div>
            </div>
          </>}
          <div className="inspector-foot"><WandSparkles size={15} /><span>Groq Orpheus + Edge Neural TTS + Stock Media + Remotion MP4 Export.</span></div>
        </aside>
      </div>

      <section className="timeline-panel" style={{ display: showTimelinePanel ? undefined : "none" }}>
        <div className="timeline-header">
          <div className="timeline-title"><Film size={16} /><strong>Timeline</strong><span className="timeline-badge">EDIT</span><span className="timeline-total">{scenes.length} scenes · {duration}</span></div>
          <div className="timeline-actions">
            <button className="icon-button small" title="Split selected scene" aria-label="Split selected scene" onClick={splitSelectedScene}><Scissors size={15} /></button>
            <button className="icon-button small" title="Merge with next scene" aria-label="Merge with next scene" onClick={mergeWithNextScene} disabled={activeIndex >= scenes.length - 1}><Merge size={15} /></button>
            <button className="icon-button small" title="Attach narration audio" aria-label="Attach narration audio" onClick={() => audioRef.current?.click()}><Music2 size={15} /></button>
            <button className="icon-button small" title={`Zoom timeline out (${Math.round(timelineZoom * 100)}%)`} aria-label={`Zoom timeline out (${Math.round(timelineZoom * 100)}%)`} onClick={() => setTimelineZoom((value) => Math.max(0.5, +(value - 0.25).toFixed(2)))}><ZoomOut size={15} /></button>
            <button className="icon-button small" title={`Zoom timeline in (${Math.round(timelineZoom * 100)}%)`} aria-label={`Zoom timeline in (${Math.round(timelineZoom * 100)}%)`} onClick={() => setTimelineZoom((value) => Math.min(3, +(value + 0.25).toFixed(2)))}><ZoomIn size={15} /></button>
          </div>
        </div>
        <div className="timeline-body">
          <div className="track-labels"><div><Film size={14} /> Video</div><div><Captions size={14} /> Captions</div><div><FileAudio size={14} /> Audio</div></div>
          <div className="tracks">
            <div className="track-row video-track" style={{ minWidth: `${Math.round(600 * timelineZoom)}px` }}>{scenes.map((scene, index) => <button key={scene.id} onClick={() => setActiveScene(scene.id)} className={activeScene === scene.id ? "clip active" : "clip"} style={{ flex: durationSeconds(scene.duration), minWidth: `${Math.round(56 * timelineZoom)}px` }}>
              <span>{String(index + 1).padStart(2, "0")}</span><strong>{scene.title}</strong><small>{scene.duration}</small></button>)}<button className="track-add" onClick={() => addScene("text")}><Plus size={16} /></button></div>
            <div className="track-row text-track" style={{ minWidth: `${Math.round(600 * timelineZoom)}px` }}>{scenes.map((scene) => <button key={scene.id} className="text-clip" style={{ flex: durationSeconds(scene.duration), minWidth: `${Math.round(56 * timelineZoom)}px` }} onClick={() => setActiveScene(scene.id)}><Type size={13} />{scene.captions?.length ? `${scene.captions.length} cues` : scene.visualText || scene.title}</button>)}<span style={{ width: 28, flex: "none" }} /></div>
            <div className="track-row audio-track" style={{ minWidth: `${Math.round(600 * timelineZoom)}px` }}>{scenes.map((scene) => <button key={scene.id} className="audio-clip" style={{ flex: durationSeconds(scene.duration), minWidth: `${Math.round(64 * timelineZoom)}px` }} onClick={() => setActiveScene(scene.id)}><AudioLines size={14} />{scene.ttsVoice || (scene.kind === "audio" ? scene.assetName : "") || "No voice"}<span>{scene.ttsAudioUrl ? "Synced" : "—"}</span></button>)}<span style={{ width: 28, flex: "none" }} /></div>
          </div>
        </div>
      </section>

      <div className="tool-dock">{toolItems.map(({ label, icon: Icon, hint }) => <button key={label} title={hint} className={activeTool === label ? "dock-tool active" : "dock-tool"} onClick={() => chooseTool(label)}><Icon size={17} /><span>{label}</span></button>)}</div>
      <audio ref={previewAudioRef} src={selectedAudioSrc} preload="metadata" hidden onPlay={(event) => { event.currentTarget.volume = selected?.narrationVolume ?? 1; }} onTimeUpdate={(event) => { if (!playing) { const ms = event.currentTarget.currentTime * 1000; setLiveAudioMs(ms); setSceneElapsedSec(event.currentTarget.currentTime); } }} />
      <audio ref={preloadAudioRef} src={nextAudioSrc} preload="auto" hidden />
      <audio ref={bgMusicRef} src={bgMusicUrl} preload="metadata" hidden onPlay={() => setBgMusicPlaying(true)} onPause={() => setBgMusicPlaying(false)} onEnded={() => setBgMusicPlaying(false)} />
      <input ref={projectInputRef} type="file" accept=".json,.lecture.json,application/json" hidden onChange={event => { importProject(event.target.files?.[0]); event.currentTarget.value = ""; }} />
      <input ref={bgMusicInputRef} type="file" accept="audio/*" hidden onChange={event => { const file = event.target.files?.[0]; if (file) { setBgMusicFile(file); setNotice(`Background music "${file.name}" attached.`); } event.currentTarget.value = ""; }} />
      {isExporting && <div className="upload-toast" role="status"><span>Rendering MP4 · {exportProgress}%</span><div style={{height:4,width:"100%",background:"#dbe4f4",borderRadius:9,overflow:"hidden"}}><i style={{display:"block",height:"100%",width:`${exportProgress}%`,background:"#4169d8"}}/></div><button onClick={exportVideo} aria-label="Cancel export"><X size={15}/></button></div>}
      <input ref={mediaRef} type="file" accept="image/*,video/*" hidden onChange={(event) => { const file = event.target.files?.[0]; handleAsset(file, file?.type.startsWith("video/") ? "video" : "image"); event.currentTarget.value = ""; }} />
      <input ref={audioRef} type="file" accept="audio/*" hidden onChange={(event) => { handleAsset(event.target.files?.[0], "audio"); event.currentTarget.value = ""; }} />
      {showMediaLibrary && <FreeMediaLibrary onClose={() => setShowMediaLibrary(false)} onSelect={attachStockAsset} initialQuery={[selected?.mediaQuery, selected?.title].filter(Boolean).join(" ").slice(0, 100)} />}

      {showTemplatesModal && (
        <div className="media-library-overlay" role="dialog" aria-modal="true" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowTemplatesModal(false); }}>
          <section className="media-library-dialog studio-modal-compact">
            <header className="media-library-header">
              <div><span>CANVA SCENE TEMPLATES</span><h2>Choose a visual scene layout</h2><p>Apply a template to the selected scene or insert a new scene with ready-made educational styling.</p></div>
              <button className="media-library-close" onClick={() => setShowTemplatesModal(false)} aria-label="Close templates"><X size={19} /></button>
            </header>
            <div style={{ marginBottom: 14 }}>
              <strong style={{ fontSize: 12 }}>Visual styles — restyle the whole video at once</strong>
              <div className="templates-grid" style={{ marginTop: 8 }}>
                {ALL_VISUAL_STYLES.map((style) => (
                  <div key={style.key} className="template-card">
                    <div className="template-swatch" style={{ borderColor: style.accentColor }}>
                      <span style={{ color: style.accentColor }}>{style.key.toUpperCase().slice(0, 14)}</span>
                      <strong>{style.name}</strong>
                      <small>{style.hint}</small>
                    </div>
                    <div className="template-actions">
                      <button type="button" className="beautify-button" style={{ background: style.swatch, color: style.key === "documentary" || style.key === "flat-signals" ? "#f5f7fb" : "#1c2430" }} onClick={() => applyVisualStyle(style)}>Apply to all scenes</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="templates-grid">
              {CANVA_TEMPLATES.map((tpl) => (
                <div key={tpl.key} className="template-card">
                  <div className="template-swatch" style={{ borderColor: tpl.accentColor }}>
                    <div className={`template-thumb canvas-${tpl.background}`} aria-hidden="true">
                      {tpl.layout === "split-media" ? <><span className="thumb-media" /><span className="thumb-lines" /></> : tpl.layout === "hero-title" ? <span className="thumb-hero" /> : tpl.layout === "diagram-visual" ? <span className="thumb-diagram" /> : tpl.layout === "quote-spotlight" ? <span className="thumb-quote" /> : <span className="thumb-lines" />}
                    </div>
                    <span style={{ color: tpl.accentColor }}>{tpl.key.toUpperCase().slice(0, 14)}</span>
                    <strong>{tpl.name}</strong>
                    <small>{tpl.hint}</small>
                  </div>
                  <div className="template-actions">
                    <button type="button" className="beautify-button" onClick={() => applyTemplateToSelected(tpl, false)}>Apply to scene</button>
                    <button type="button" className="media-library-close" onClick={() => applyTemplateToSelected(tpl, true)}>+ Add new</button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {showSettingsModal && (
        <div className="media-library-overlay" role="dialog" aria-modal="true" aria-labelledby="studio-settings-title" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowSettingsModal(false); }}>
          <section className="media-library-dialog studio-modal-compact settings-dialog">
            <header className="media-library-header">
              <div><span>STUDIO CONTROL CENTER</span><h2 id="studio-settings-title">Settings & quick actions</h2><p>All common project, playback, narration and export controls in one place.</p></div>
              <button className="media-library-close" onClick={() => setShowSettingsModal(false)} aria-label="Close settings"><X size={19}/></button>
            </header>
            <div className="settings-group">
              <h3>Project & playback</h3>
              <div className="settings-grid">
                <label>Project name<input className="text-field" value={projectName} onChange={(e) => setProjectName(e.target.value)}/></label>
                <label>Video format<select className="studio-select" value={aspectRatio} onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}><option value="16:9">16:9 · YouTube / lessons</option><option value="9:16">9:16 · Shorts / Reels</option><option value="1:1">1:1 · Square</option></select></label>
                <label>Export quality<select className="studio-select" value={exportQuality} onChange={(e) => setExportQuality(e.target.value as "1080p" | "720p")}><option value="1080p">1080p · Full HD</option><option value="720p">720p · Faster</option></select></label>
                <label className="settings-check"><input type="checkbox" checked={showCaptions} onChange={(e) => setShowCaptions(e.target.checked)}/> Include captions in video</label>
              </div>
            </div>
            <div className="settings-group">
              <h3>Default narration</h3>
              <div className="settings-grid">
                <div><label>Voice</label><div style={{ display: "flex", gap: 6, marginTop: 4 }}><select style={{ flex: 1 }} className="studio-select" value={selectedVoice} onChange={(e) => setSelectedVoice(e.target.value)}>{VOICE_OPTIONS.map(v => <option key={v.id} value={v.id}>{v.label}</option>)}</select><button type="button" onClick={() => void previewVoiceSample(selectedVoice)} aria-label="Preview this voice" title="Hear a short sample of this voice"><Play size={14} /></button></div></div>
                <label>Speech speed<select className="studio-select" value={selectedRate} onChange={(e) => setSelectedRate(e.target.value)}><option value="-20%">Very slow</option><option value="-10%">Slow</option><option value="+0%">Normal</option><option value="+10%">Fast</option><option value="+20%">Very fast</option></select></label>
                <label>Voice pitch<select className="studio-select" value={selectedPitch} onChange={(e) => setSelectedPitch(e.target.value)}><option value="-10Hz">Lower</option><option value="-5Hz">Slightly lower</option><option value="+0Hz">Normal</option><option value="+5Hz">Slightly higher</option><option value="+10Hz">Higher</option></select></label>
                <label>Background music ({Math.round(musicVolume * 100)}%)<input type="range" min="0" max="80" value={Math.round(musicVolume * 100)} onChange={(e) => setMusicVolume(Number(e.target.value) / 100)}/></label>
              </div>
              <div className="settings-actions">
                <button onClick={() => { if (!selected) return; updateSelected({ narrationVoice: selectedVoice, narrationRate: selectedRate, narrationPitch: selectedPitch }); setNotice("Default narration settings copied to the selected scene."); }} disabled={!selected}><Check size={14}/>Apply defaults to selected scene</button>
                <button onClick={() => { if (!selected) return; commit(scenes.map(scene => ({...scene,narrationVoice:selectedVoice,narrationRate:selectedRate,narrationPitch:selectedPitch}))); setNotice("Default narration settings applied to all scenes. Existing audio is preserved."); }}><Check size={14}/>Apply defaults to all scenes</button>
                <button onClick={() => void voiceAllScenes(false)} disabled={ttsBusy}><AudioLines size={14}/>Generate / regenerate all voices</button>
              </div>
            </div>
            <div className="settings-group">
              <h3>Quick access</h3>
              <div className="settings-actions">
                <button onClick={() => {setShowSettingsModal(false);setShowProjectsModal(true);}}><FolderKanban size={14}/>Projects</button>
                <button onClick={() => {setShowSettingsModal(false);setShowTemplatesModal(true);}}><LayoutTemplate size={14}/>Scene templates</button>
                <button onClick={() => {setShowSettingsModal(false);setShowMediaLibrary(true);}}><Library size={14}/>Stock media</button>
                <button onClick={() => {setShowSettingsModal(false);mediaRef.current?.click();}}><ImagePlus size={14}/>Import image / video</button>
                <button onClick={() => {setShowSettingsModal(false);audioRef.current?.click();}}><FileAudio size={14}/>Import audio</button>
                <button onClick={() => {setShowSettingsModal(false);setShowAssistantModal(true);}}><MessageSquarePlus size={14}/>AI assistant</button>
                <button onClick={() => {setShowSettingsModal(false);setShowBridgeModal(true);}}><Bot size={14}/>ChatGPT Bridge</button>
                <button onClick={() => {setShowSettingsModal(false);setShowExportModal(true);}}><Share2 size={14}/>Export center</button>
                <button onClick={() => {setShowSettingsModal(false);projectInputRef.current?.click();}}><FolderOpen size={14}/>Import project backup</button>
              </div>
            </div>
            <footer className="settings-footer"><span>Changes are saved with the project automatically.</span><button className="beautify-button" onClick={() => setShowSettingsModal(false)}>Done</button></footer>
          </section>
        </div>
      )}

      {showExportModal && (
        <div className="media-library-overlay" role="dialog" aria-modal="true" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowExportModal(false); }}>
          <section className="media-library-dialog studio-modal-compact">
            <header className="media-library-header">
              <div><span>EXPORT & PUBLISH HUB</span><h2>Render video & share across platforms</h2><p>Export a complete MP4 with synced voiceover & captions, or download standalone subtitles and interactive web lessons.</p></div>
              <button className="media-library-close" onClick={() => setShowExportModal(false)} aria-label="Close export"><X size={19} /></button>
            </header>
            <div className="director-grid" style={{ gridTemplateColumns: "1fr 1fr" }}>
              <label>Platform Format
                <select className="studio-select" value={aspectRatio} onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}>
                  <option value="16:9">YouTube / LMS Lecture (16:9)</option>
                  <option value="9:16">TikTok / Reels / Shorts (9:16)</option>
                  <option value="1:1">Instagram / LinkedIn (1:1)</option>
                </select>
              </label>
              <label>Video Quality
                <select className="studio-select" value={exportQuality} onChange={(e) => setExportQuality(e.target.value as "1080p" | "720p")}>
                  <option value="1080p">Full HD 1080p (Best)</option>
                  <option value="720p">HD 720p (Faster render)</option>
                </select>
              </label>
            </div>
            <div style={{ marginTop: 12, border: "1px solid #e2e8f0", background: "#f8fafc", borderRadius: 12, padding: "10px 14px", display: "grid", gap: 4, fontSize: 12 }}>
              <strong style={{ fontSize: 12 }}>Pre-export check</strong>
              {(() => {
                const voiced = scenes.filter((s) => s.ttsAudioUrl || s.ttsAudioId).length;
                const captioned = scenes.filter((s) => (s.captions && s.captions.length > 0) || s.description?.trim()).length;
                const visuals = scenes.filter((s) => s.assetUrl || s.kind === "diagram" || s.layout === "diagram-visual").length;
                // The renderer gives a scene max(manual duration, narration
                // audio + 0.4s tail) — pace/total must use that effective
                // length, not the manual duration alone.
                const effectiveSec = effectiveSceneSeconds;
                const totalSec = Math.round(scenes.reduce((sum, s) => sum + effectiveSec(s), 0));
                const longTitles = scenes.filter((s) => s.title.trim().split(/\s+/).filter(Boolean).length > 8).length;
                const row = (ok: boolean, label: string, jumpToSceneId?: number) => (
                  <span style={{ color: ok ? "#166534" : "#b45309", cursor: jumpToSceneId ? "pointer" : undefined, textDecoration: jumpToSceneId ? "underline dotted" : undefined }} title={jumpToSceneId ? "Jump to the first affected scene" : undefined} onClick={jumpToSceneId ? () => { setActiveScene(jumpToSceneId); setShowExportModal(false); } : undefined}>{ok ? "✓" : "⚠"} {label}</span>
                );
                return (<>
                  {row(scenes.length > 0, `${scenes.length} scenes · total ${String(Math.floor(totalSec / 60)).padStart(2, "0")}:${String(totalSec % 60).padStart(2, "0")}`)}
                  {row(voiced === scenes.length, `Voiceover on ${voiced}/${scenes.length} scenes${voiced < scenes.length ? " — use Voice all scenes before exporting" : ""}`)}
                  {row(captioned === scenes.length, `Narration/captions on ${captioned}/${scenes.length} scenes`)}
                  {row(visuals === scenes.length, `Visual (image, video or diagram) on ${visuals}/${scenes.length} scenes${visuals < scenes.length ? " — text-only scenes render as typography cards" : ""}`)}
                  {row(longTitles === 0, longTitles === 0 ? "All scene titles are short" : `${longTitles} scene title(s) are long — consider shortening for timeline navigation`)}
                  {(() => {
                    // Effective bullets include the description fallback the
                    // preview/renderer draw when no explicit bullets exist.
                    const longBullets = scenes.filter((s) => sceneBullets(s).some((b) => b.length > 160)).length;
                    // Renderer caps by layout first: quote-spotlight shows
                    // no bullets, diagrams show 4 (venn 3 sets, table/chart
                    // 6 rows), split-media/recap/generic show 4.
                    const bulletCapFor = (s: Scene) => {
                      const layout = s.layout ?? (s.kind === "diagram" ? "diagram-visual" : s.kind === "title" ? "hero-title" : s.assetUrl ? "split-media" : "fullscreen-cinematic");
                      if (layout === "quote-spotlight") return 0;
                      if (layout === "diagram-visual" || s.kind === "diagram") {
                        const dt = s.diagramType || "flowchart";
                        if (dt === "table" || dt === "chart" || dt === "quiz" || dt === "vocabulary") return 6;
                        if (dt === "venn") return 3;
                        return 4;
                      }
                      return 4;
                    };
                    const overflowRisk = scenes.filter((s) => sceneBullets(s).length > bulletCapFor(s)).length;
                    const imageNoAsset = scenes.filter((s) => (s.kind === "image" || s.kind === "video") && !s.assetUrl && !s.generatedImageId).length;
                    const thinDiagrams = scenes.filter((s) => (s.kind === "diagram" || s.layout === "diagram-visual") && sceneBullets(s).length < 2).length;
                    const paceIssues = scenes.filter((s) => {
                      const secs = effectiveSec(s);
                      const words = (s.description || "").trim().split(/\s+/).filter(Boolean).length;
                      return secs >= 4 && words > 0 && (words / secs < 1.1 || words / secs > 3.2);
                    }).length;
                    // Cut-off detection: narration ending on a dangling
                    // connector/preposition or a trailing clause comma, or
                    // a long title that is just a prefix of the narration
                    // (quiz/lecture text split mid-sentence at a word cap).
                    const DANGLING_END_WORDS = new Set(["the", "a", "an", "and", "or", "but", "of", "to", "in", "on", "for", "with", "by", "at", "as", "is", "are", "was", "were", "which", "that", "who", "when", "while", "because", "than", "then", "so", "if"]);
                    const lastWordOf = (t: string) => (t.trim().split(/\s+/).filter(Boolean).pop() || "").toLowerCase().replace(/[^\p{L}]/gu, "");
                    const isCutOffScene = (s: Scene) => {
                      const desc = (s.description || "").trim();
                      const descWords = desc.split(/\s+/).filter(Boolean);
                      const descCut = descWords.length >= 8 && (DANGLING_END_WORDS.has(lastWordOf(desc)) || /[,;:،؛]$/.test(desc));
                      const title = (s.title || "").trim();
                      const titleWords = title.split(/\s+/).filter(Boolean);
                      const titleCut = titleWords.length >= 7 && desc.toLowerCase().startsWith(title.toLowerCase()) && desc.length > title.length + 8;
                      return descCut || titleCut;
                    };
                    const cutOffScenes = scenes.filter(isCutOffScene).length;
                    const firstLongBulletId = scenes.find((s) => sceneBullets(s).some((b) => b.length > 160))?.id;
                    const firstOverflowId = scenes.find((s) => sceneBullets(s).length > bulletCapFor(s))?.id;
                    const firstNoAssetId = scenes.find((s) => (s.kind === "image" || s.kind === "video") && !s.assetUrl && !s.generatedImageId)?.id;
                    const firstPaceId = scenes.find((s) => {
                      const secs = effectiveSec(s);
                      const words = (s.description || "").trim().split(/\s+/).filter(Boolean).length;
                      return secs >= 4 && words > 0 && (words / secs < 1.1 || words / secs > 3.2);
                    })?.id;
                    const firstCutId = scenes.find(isCutOffScene)?.id;
                    return (<>
                      {row(longBullets === 0, longBullets === 0 ? "No bullet text risks overflowing its card" : `${longBullets} scene(s) have bullets over 160 characters — shorten or split them`, firstLongBulletId)}
                      {row(overflowRisk === 0 && thinDiagrams === 0, overflowRisk === 0 && thinDiagrams === 0 ? "Diagram/detail capacity looks healthy" : `${overflowRisk} scene(s) exceed their on-screen bullet cap for their layout/type (venn 3 sets, 4 generally, 6 table/chart, quote scenes show no bullets)${thinDiagrams ? `, ${thinDiagrams} diagram scene(s) have under 2 bullets` : ""}`, firstOverflowId)}
                      {row(imageNoAsset === 0, imageNoAsset === 0 ? "Every media scene has artwork" : `${imageNoAsset} image/video scene(s) have no asset yet — pick stock or switch the layout`, firstNoAssetId)}
                      {row(paceIssues === 0, paceIssues === 0 ? "Narration pace looks consistent across scenes" : `${paceIssues} scene(s) read unusually slow or fast for their duration — check voice/rate settings`, firstPaceId)}
                      {row(cutOffScenes === 0, cutOffScenes === 0 ? "No scene text looks cut off mid-sentence" : `${cutOffScenes} scene(s) look cut off mid-sentence (dangling ending or truncated title) — review the narration/title text`, firstCutId)}
                    </>);
                  })()}
                  {(() => {
                    const voices = [...new Set(scenes.map((s) => s.ttsVoice).filter(Boolean))] as string[];
                    if (!voices.length) return row(false, "No narration voice recorded yet");
                    const fallback = voices.filter((v) => v.startsWith("google-translate:"));
                    return row(fallback.length === 0, fallback.length === 0
                      ? `Actual narration voice: ${voices.join(", ")}`
                      : `Actual narration voice is the fallback ${fallback.join(", ")} — the selected neural voice was unavailable on this host`);
                  })()}
                  {(() => {
                    const renderable = (url?: string) => !url || url.startsWith("data:") || url.startsWith("/api/media/generated/") || /\.(mp4|webm|mov|jpg|jpeg|png|webp|gif|avif)(\?|$)/i.test(url);
                    const risky = scenes.filter((s) => s.assetUrl && !renderable(s.assetUrl)).length;
                    return row(risky === 0, risky === 0 ? "All scene media URLs look renderable" : `${risky} scene media URL(s) look preview-only and may fail in MP4 — replace them from the media library`);
                  })()}
                </>);
              })()}
            </div>
            {exportError && (
              <div role="alert" style={{ marginTop: 12, border: "1px solid #e7b4b4", background: "#fff3f3", borderRadius: 12, padding: "10px 12px", display: "grid", gap: 6 }}>
                <strong style={{ color: "#8f2f2f", fontSize: 13 }}>Last render failed</strong>
                <span style={{ color: "#6b3b3b", fontSize: 12, overflowWrap: "anywhere" }}>{exportError}</span>
                <button type="button" className="beautify-button" style={{ justifySelf: "start", height: 32 }} onClick={() => void exportVideo()}>Retry render</button>
              </div>
            )}
            <div className="export-hub-actions">
              <button className="beautify-button" style={{ width: "100%", height: 42 }} disabled={renderCapable === false} title={renderCapable === false ? "MP4 rendering needs a local/VPS host (Chrome + FFmpeg cannot run in Vercel functions)" : undefined} onClick={() => void exportVideo()}><Film size={16} /> {renderCapable === false ? "MP4 Render — use local/VPS host" : `Render & Download MP4 (${aspectRatio} · ${exportQuality})`}</button>
              {renderCapable === false && <p className="muted-small" style={{ marginTop: 8 }}>MP4 cannot render on Vercel (serverless functions have no Chrome/FFmpeg). To get the MP4: (1) download the project backup below (.lecture.json); (2) on your computer run this same app — <code>git clone …</code>, <code>npm install</code>, <code>npm run build</code>, <code>npm start</code> — with Chrome and FFmpeg installed; (3) open <code>http://localhost:3000</code>, import the backup, and press Render &amp; Download MP4. The same steps work on a small VPS. Subtitles (SRT/VTT), YouTube pack, HTML lesson, and project backup work here now.</p>}
              <div className="scene-action-grid" style={{ marginTop: 10 }}>
                <button onClick={downloadStandaloneHtmlLesson}><Share2 size={14} /> Interactive HTML Lesson</button>
                <button onClick={downloadSrt}><Captions size={14} /> Subtitles (.SRT)</button>
                <button onClick={downloadVtt}><Captions size={14} /> Subtitles (.VTT)</button>
                <button onClick={downloadYouTubePack}><Share2 size={14} /> YouTube chapters + description</button>
                <button onClick={downloadProject}><Download size={14} /> Backup (.lecture.json)</button>
                <button onClick={() => { setShowExportModal(false); setShowBridgeModal(true); }}><Bot size={14} /> ChatGPT Bridge API</button>
              </div>
            </div>
          </section>
        </div>
      )}

      {showProjectsModal && (
        <div className="media-library-overlay" role="dialog" aria-modal="true" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowProjectsModal(false); }}>
          <section className="media-library-dialog studio-modal-compact">
            <header className="media-library-header">
              <div><span>PROJECT WORKSPACE</span><h2>Manage your projects</h2><p>Switch between saved lessons, create a new project, or load the Present Continuous acceptance test lesson.</p></div>
              <button className="media-library-close" onClick={() => setShowProjectsModal(false)} aria-label="Close projects"><X size={19} /></button>
            </header>
            <div className="director-actions" style={{ justifyContent: "flex-start", gap: 8, marginBottom: 14 }}>
              <button className="beautify-button" onClick={() => createNewProject()}><Plus size={14} /> New blank project</button>
              <button className="beautify-button" style={{ background: "#1c7c6b" }} onClick={() => createNewProject({ name: "Present Continuous — English Lesson", scenes: PRESENT_CONTINUOUS_SCENES })}><Sparkles size={14} /> Load Present Continuous lesson</button>
            </div>
            <div className="project-list-box">
              {projects.map((p) => (
                <div key={p.id} className={`project-row ${p.id === currentProjectId ? "active" : ""}`}>
                  <div>
                    <strong>{p.name}</strong>
                    <small>{p.scenes.length} scenes · {p.aspectRatio || "16:9"} · updated {new Date(p.updatedAt).toLocaleString()}</small>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button className="beautify-button" onClick={() => mergeProjectScenesIntoCurrent(p.scenes, p.name)} title="Append this project's scenes at the end of the current video">Merge</button>
                    <button className="beautify-button" onClick={() => openSavedProject(p)}>Open</button>
                    <button type="button" className="media-library-close" onClick={() => deleteSavedProject(p)} title="Delete project" style={{ color: "#be123c", fontWeight: 700, fontSize: 11 }}>Delete</button>
                    <button className="media-library-close" onClick={() => deleteSavedProject(p)} title="Delete project" aria-label={`Delete project ${p.name}`}><Trash2 size={14} /></button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {showAssistantModal && (
        <div className="media-library-overlay" role="dialog" aria-modal="true" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowAssistantModal(false); }}>
          <section className="media-library-dialog studio-modal-compact">
            <header className="media-library-header">
              <div><span>AI CO-PILOT ASSISTANT</span><h2>Refine scene or lecture with review</h2><p>Ask the assistant to improve clarity, shorten screen text, add a diagram, split a scene, or review your lesson flow. Changes require your approval first.</p></div>
              <button className="media-library-close" onClick={() => setShowAssistantModal(false)} aria-label="Close assistant"><X size={19} /></button>
            </header>
            <div className="assistant-presets">
              {["Make the selected scene clearer", "Add a diagram explaining this idea", "Shorten on-screen visual text", "Split the selected scene into two", "Add a practical example", "Review overall lecture sequence"].map((preset) => (
                <button key={preset} type="button" onClick={() => { setAssistantInstruction(preset); void askAiAssistant(preset); }}>{preset}</button>
              ))}
            </div>
            <label className="field-label">Instruction (selected scene: {selected?.title})</label>
            <textarea className="notes-field" rows={3} placeholder="مثال: اجعل هذا المشهد أكثر وضوحاً وأضف مثالاً عملياً..." value={assistantInstruction} onChange={(e) => setAssistantInstruction(e.target.value)} />
            <div className="director-actions">
              <button className="beautify-button" onClick={() => void askAiAssistant()} disabled={assistantBusy}>{assistantBusy ? <LoaderCircle size={15} className="reader-spin" /> : <MessageSquarePlus size={15} />}{assistantBusy ? "Thinking…" : "Propose edit"}</button>
            </div>
            {assistantProposal && (
              <div className="assistant-proposal">
                <strong>Proposed change ({assistantProposal.scope} · {assistantProposal.provider})</strong>
                <p>{assistantProposal.explanation}</p>
                <small>{assistantProposal.proposedScenes.length} scenes in proposed timeline</small>
                <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                  <button className="beautify-button" onClick={applyAssistantProposal}><Check size={14} /> Approve & Apply</button>
                  <button className="media-library-close" onClick={() => setAssistantProposal(null)}>Reject</button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {showDirectorModal && (
        <div className="media-library-overlay" role="dialog" aria-modal="true" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowDirectorModal(false); }}>
          <section className="media-library-dialog studio-modal-compact">
            <header className="media-library-header">
              <div><span>AI VIDEO DIRECTOR (GROQ / GEMINI)</span><h2>Create full video from a command</h2><p>Write what you want to explain. Lecture Studio generates the script, matches free stock photos & videos, synthesizes synced voiceover, and aligns timings automatically.</p></div>
              <button className="media-library-close" onClick={() => setShowDirectorModal(false)} aria-label="Close AI director"><X size={19} /></button>
            </header>
            <label className="field-label">Video prompt / command</label>
            <textarea className="notes-field" rows={4} placeholder="مثال: اصنع فيديو تعليمي يشرح دورة الماء في الطبيعة بالعربية في 6 مشاهد مع صور مناسبة وتعليق صوتي واضح" value={directorPrompt} onChange={(e) => setDirectorPrompt(e.target.value)} />
            <div className="director-grid">
              <label>Language
                <select className="studio-select" value={directorLanguage} onChange={(e) => setDirectorLanguage(e.target.value)}>
                  <option value="auto">Auto-detect</option><option value="ar">Arabic (العربية)</option><option value="en">English</option><option value="fr">Français</option>
                </select>
              </label>
              <label>Motion style
                <select className="studio-select" value={directorMotionStyle} onChange={(e) => setDirectorMotionStyle(e.target.value)}>
                  <option value="calm">Calm (gentle fades)</option><option value="dynamic">Dynamic (mixed)</option><option value="bold">Bold (zooms & pans)</option>
                </select>
              </label>
              <div><label>Voice</label>
                <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
                  <select style={{ flex: 1 }} className="studio-select" value={selectedVoice} onChange={(e) => setSelectedVoice(e.target.value)}>
                    {VOICE_OPTIONS.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
                  </select>
                  <button type="button" onClick={() => void previewVoiceSample(selectedVoice)} aria-label="Preview this voice" title="Hear a short sample of this voice"><Play size={14} /></button>
                </div>
              </div>
              <label>Scenes count
                <input className="text-field" type="number" min={4} max={20} value={directorScenesCount} onChange={(e) => setDirectorScenesCount(Math.max(4, Math.min(20, Number(e.target.value) || 7)))} />
              </label>
            </div>
            <div className="director-checks">
              <label><input type="checkbox" checked={directorAutoMedia} onChange={(e) => setDirectorAutoMedia(e.target.checked)} /> Auto-attach free stock photos & videos</label>
              <label><input type="checkbox" checked={directorAutoVoice} onChange={(e) => setDirectorAutoVoice(e.target.checked)} /> Generate synced neural voiceover + captions</label>
              <label><input type="checkbox" checked={directorTwoHost} onChange={(e) => setDirectorTwoHost(e.target.checked)} /> Two-host dialogue narration (alternating voices)</label>
              <label><input type="checkbox" checked={directorUseAiImages} onChange={(e) => setDirectorUseAiImages(e.target.checked)} /> Generate a bespoke AI illustration per scene first (falls back to free stock media when unavailable)</label>
            </div>
            <div className="director-actions">
              <button className="beautify-button" onClick={runAiDirector} disabled={directorBusy}>{directorBusy ? <LoaderCircle size={15} className="reader-spin" /> : <Sparkles size={15} />}{directorBusy ? "Producing complete video…" : "Generate complete video"}</button>
            </div>
          </section>
        </div>
      )}

      {showBridgeModal && (
        <div className="media-library-overlay" role="dialog" aria-modal="true" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowBridgeModal(false); }}>
          <section className="media-library-dialog studio-modal-compact">
            <header className="media-library-header">
              <div><span>SECURE AI BRIDGE · CHATGPT CUSTOM GPT</span><h2>Connect ChatGPT safely to Lecture Studio</h2><p>Let ChatGPT create projects, search stock media, synthesize voiceovers, and trigger MP4 renders inside this workspace using a Bearer token.</p></div>
              <button className="media-library-close" onClick={() => setShowBridgeModal(false)} aria-label="Close bridge"><X size={19} /></button>
            </header>
            <div className="bridge-box">
              <strong>1. OpenAPI Schema URL (import in ChatGPT Custom GPT → Actions)</strong>
              <code>{localOrigin || "https://your-domain"}/api/bridge/openapi.json</code>
              <strong>2. Authentication</strong>
              <p>Set <code>BRIDGE_API_KEY</code> (16+ characters) in your hosting environment variables, and choose <b>API Key → Bearer</b> in ChatGPT Actions.</p>
            </div>
            <label className="field-label"><Link2 size={13} /> Open a Bridge project created by ChatGPT (paste studioUrl or &quot;projectId token&quot;)</label>
            <div className="bridge-load-row">
              <input className="text-field" placeholder="https://.../?bridgeProject=...&token=..." value={bridgeInput} onChange={(e) => setBridgeInput(e.target.value)} />
              <button className="beautify-button" onClick={handleLoadBridgeInput} disabled={bridgeBusy}>{bridgeBusy ? "Loading…" : "Load project"}</button>
            </div>
          </section>
        </div>
      )}

      {showHelpModal && (
        <div className="media-library-overlay" role="dialog" aria-modal="true" aria-labelledby="studio-help-title" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowHelpModal(false); }}>
          <section className="media-library-dialog studio-modal-compact">
            <header className="media-library-header">
              <div><span>STUDIO GUIDE</span><h2 id="studio-help-title">How Lecture Studio works</h2><p>Everything below is a real control in this workspace — nothing here is decorative.</p></div>
              <button className="media-library-close" onClick={() => setShowHelpModal(false)} aria-label="Close help"><X size={19} /></button>
            </header>
            <div className="settings-group">
              <h3>1 · Add your lecture</h3>
              <p>Upload PDF, DOCX, PPTX, TXT or an image (OCR), merge several files, or paste a script in the left <strong>Lecture &amp; script workspace</strong>. Use <strong>Analyze &amp; extract concepts</strong> to review the lecture understanding, then <strong>Create scenes from text</strong> or <strong>Auto-produce full video</strong>.</p>
            </div>
            <div className="settings-group">
              <h3>2 · Build and edit scenes</h3>
              <p>Drag scene cards to reorder, or use Duplicate / Delete / Move / Split / Merge in the inspector. Choose a Canva layout, scene type, diagram style, background, text alignment, accent color, transition and duration for every scene. Attach stock photos or videos from the free library, your own files, or AI images.</p>
            </div>
            <div className="settings-group">
              <h3>3 · Voice, captions and music</h3>
              <p>Write the narration script per scene, pick a free neural voice (Arabic, Algerian Arabic, English, French), speed and pitch, then <strong>Preview voice</strong> or <strong>Generate voice</strong>. Word-timed captions are created automatically and exported as burned-in captions or an .SRT file. Background music can be attached, previewed and mixed at your chosen volume.</p>
            </div>
            <div className="settings-group">
              <h3>4 · AI help</h3>
              <p><strong>AI Director</strong> turns a prompt into a complete video. <strong>AI Assistant</strong> proposes scene edits for your approval first. <strong>Lecture Beautifier</strong> rewrites a lecture into polished study material and can send the result back here as a script or as scenes. <strong>ChatGPT Bridge</strong> lets an authorized ChatGPT agent create and render projects through the secure API.</p>
            </div>
            <div className="settings-group">
              <h3>5 · Save and export</h3>
              <p>Projects autosave in this browser (see the real storage meter at the bottom left). Download a <strong>.lecture.json</strong> backup to move or archive a project. <strong>Export &amp; Publish</strong> {renderCapable === false ? "on this deployed copy cannot render MP4 (Vercel serverless has no Chrome/FFmpeg) — follow the 3 steps in the Export hub to render on your computer/VPS with this same app; subtitles, YouTube pack, HTML lesson and project backup work here" : "renders a real MP4 with synced voiceover and captions, plus standalone .SRT/VTT, YouTube pack and interactive HTML lessons"}.</p>
            </div>
            <div className="settings-group">
              <h3>Keyboard shortcuts</h3>
              <p><strong>Ctrl/Cmd + Z</strong> undo · <strong>Ctrl/Cmd + Shift + Z</strong> or <strong>Ctrl + Y</strong> redo · <strong>Esc</strong> or clicking outside a dialog closes it · <strong>Space</strong> play/pause preview · <strong>← / →</strong> previous/next scene · <strong>Ctrl/Cmd + E</strong> export hub. Text-field undo stays native while you are typing in a field.</p>
            </div>
            <footer className="settings-footer"><span>Your work is never hidden behind a paywall feature in this studio.</span><button className="beautify-button" onClick={() => setShowHelpModal(false)}>Done</button></footer>
          </section>
        </div>
      )}

      {notice && <div className="upload-toast"><span>{notice}</span><button onClick={() => setNotice("")} aria-label="Dismiss"><X size={15} /></button></div>}
      </>}
    </main>
  );
}
