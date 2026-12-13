"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import DocumentReader, { type GeneratedScene } from "@/components/DocumentReader";
import InterfaceLanguageToggle from "@/components/InterfaceLanguageToggle";
import { useI18n } from "@/lib/i18n";
import FreeMediaLibrary, { type FreeMediaAsset } from "@/components/FreeMediaLibrary";
import CloudConnectionPanel from "@/components/CloudConnectionPanel";
import CloudProjectLibrary from "@/components/CloudProjectLibrary";
import type { CloudScene } from "@/lib/cloud-projects";
import LectureBeautifierWorkspace from "@/components/LectureBeautifierWorkspace";
import SceneLayerInspector from "@/components/SceneLayerInspector";
import SceneClipContextMenu, { type SceneClipAction } from "@/components/SceneClipContextMenu";
import AdvancedTimeline from "@/components/AdvancedTimeline";
import StudioWorkspaceNav, { type StudioWorkspace } from "@/components/StudioWorkspaceNav";
import type { SceneVisualLayer } from "@/video-engine/remotion/types";
import { normalizeSceneLayers } from "@/lib/scene-layer-editor";
import { applyEditorSceneTransaction, validateImportedEditorScenes } from "@/lib/editor-scene-command-bridge";
import { clearProjectMedia, listProjectMedia, removeProjectMedia, saveProjectMedia } from "@/lib/local-media-vault";
import { resizeTimelineClipDurationMs, resolveNarratedSceneDurationMs, timelineClipWidthPx } from "@/lib/video-timeline";
import { buildSceneSearchQuery, rankMediaForQuery } from "@/lib/media-relevance";
import { EDUCATIONAL_PRESETS, type EducationalPresetId } from "@/lib/educational-presets";
import { LESSON_THEME_IDS, getLessonTheme, type LessonThemeId } from "@/lib/lesson-themes";
import {
  AudioLines, Captions, ChevronDown, ChevronRight, CircleHelp, Clapperboard,
  Clock3, Copy, Download, FileAudio, FileImage, Film, FolderOpen, Grid2X2,
  ImagePlus, Layers3, LayoutDashboard, Library, Link2, LoaderCircle, MoreHorizontal, Music2,
  Play, Plus, Scissors, Settings2, Sparkles, Square, Trash2, Type,
  Volume2, WandSparkles, ZoomIn, ZoomOut, ArrowDown, ArrowUp, Undo2, Redo2,
  X, BookOpenText, Bot, FolderKanban, MessageSquarePlus, Check, Merge, LayoutTemplate, Share2, GripVertical
} from "lucide-react";

type SceneKind = "title" | "text" | "diagram" | "image" | "video" | "audio" | "caption";
type SceneLayout =
  | "hero-title"
  | "split-media"
  | "fullscreen-cinematic"
  | "diagram-visual"
  | "quote-spotlight"
  | "recap-checklist";
type DiagramStyle = "flowchart" | "comparison" | "timeline" | "cards";
type AspectRatio = "16:9" | "9:16" | "1:1";
type TransitionKind = "fade" | "slide" | "zoom" | "wipe" | "none";
type CaptionCue = { startMs: number; endMs: number; text: string };
type MotionKeyframe = { at: number; x: number; y: number; scale: number; opacity: number };
type SceneDiagram = { nodes: { id: string; label: string; x?: number; y?: number }[]; edges: { from: string; to: string; label?: string }[] };
type VisualCue = { atMs: number; kind: "show-title" | "show-bullet" | "highlight-node" | "show-caption"; target?: string; text?: string };
type GrammarVisual = { stage: "title" | "usage" | "formula" | "affirmative" | "negative" | "question" | "spelling" | "keywords" | "practice"; translations: string[]; answer?: { english: string; arabic: string; revealAtMs: number } };

type Scene = {
  id: number;
  title: string;
  duration: string;
  kind: SceneKind;
  layout?: SceneLayout;
  diagramType?: DiagramStyle;
  diagram?: SceneDiagram;
  cues?: VisualCue[];
  grammarVisual?: GrammarVisual;
  description: string;
  visualText: string;
  bullets?: string[];
  accentColor?: string;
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
  mediaQuery?: string;
  assetName?: string;
  assetUrl?: string;
  assetSourceUrl?: string;
  assetProvider?: string;
  assetLicense?: string;
  assetLicenseUrl?: string;
  assetAuthor?: string;
  assetAuthorUrl?: string;
  generatedImageId?: string;
  ttsAudioId?: string;
  ttsAudioUrl?: string;
  ttsAudioFileName?: string;
  ttsVoice?: string;
  narrationVoice?: string;
  narrationRate?: string;
  narrationPitch?: string;
  audioDurationSec?: number;
  captions?: CaptionCue[];
  layers?: SceneVisualLayer[];
  background: string;
  themeId?: LessonThemeId;
  transition: TransitionKind;
};

type SavedProjectRecord = {
  id: string;
  cloudProjectId?: string;
  name: string;
  aspectRatio: AspectRatio;
  showCaptions: boolean;
  musicVolume: number;
  scenes: Scene[];
  updatedAt: string;
};

type DirectorAnalysisView = {
  centralIdea: string;
  learnerLevel: string;
  learningObjectives: string[];
  prerequisites: string[];
  keyConcepts: Array<{ term: string; explanation: string }>;
  likelyMisconceptions: string[];
  sourceGaps: string[];
};

type DirectorProposalView = {
  projectName: string;
  summary: string;
  scenes: Scene[];
  provider: string;
  model: string;
  analysis: DirectorAnalysisView;
  warnings: string[];
};

const ACCENT_SWATCHES = ["#82aaff", "#55c7ad", "#f2bd68", "#f472b6", "#a78bfa", "#38bdf8"];

const CANVA_TEMPLATES: Array<{
  id: SceneLayout;
  name: string;
  hint: string;
  kind: SceneKind;
  diagramType?: DiagramStyle;
  background: string;
  accentColor: string;
}> = [
  { id: "hero-title", name: "Cover / Hero Title", hint: "Opening hook with centered headline & badge", kind: "title", background: "navy", accentColor: "#82aaff" },
  { id: "split-media", name: "Canva 50/50 Split", hint: "Sharp photo/video on one side + key bullets", kind: "image", background: "navy", accentColor: "#38bdf8" },
  { id: "fullscreen-cinematic", name: "Cinematic Fullscreen", hint: "Full-bleed visual with dark scrim & captions", kind: "image", background: "dark", accentColor: "#a78bfa" },
  { id: "diagram-visual", name: "Diagram & Process", hint: "Flowchart, comparison, timeline, or cards", kind: "diagram", diagramType: "flowchart", background: "blue", accentColor: "#55c7ad" },
  { id: "quote-spotlight", name: "Rule / Quote Card", hint: "Spotlight card for formulas & definitions", kind: "caption", background: "dark", accentColor: "#f2bd68" },
  { id: "recap-checklist", name: "Recap Checklist", hint: "Numbered check-badges for lesson summary", kind: "text", background: "navy", accentColor: "#55c7ad" }
];

const VOICE_OPTIONS = [
  { id: "auto", label: "Free Microsoft Edge Neural (Auto)" },
  { id: "gemini:kore", label: "Gemini TTS — Kore (multilingual)" },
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

function formatDuration(total: number) {
  const safe = Math.max(1, Math.round(total));
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}

function formatSrtTimestamp(ms: number) {
  const clamped = Math.max(0, Math.round(ms));
  const h = Math.floor(clamped / 3_600_000);
  const m = Math.floor((clamped % 3_600_000) / 60_000);
  const s = Math.floor((clamped % 60_000) / 1000);
  const msPart = clamped % 1000;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(msPart).padStart(3, "0")}`;
}

function hasArabicText(value: string) {
  return /[\u0600-\u06FF]/.test(value);
}

function sceneBullets(scene?: Scene): string[] {
  if (!scene) return [];
  if (scene.bullets && scene.bullets.length > 0) return scene.bullets;
  return scene.description.split(/[.!?؟؛。\n]+/).map(s => s.trim()).filter(Boolean).slice(0, 4);
}

export default function Home() {
  const { t } = useI18n();
  const [projects, setProjects] = useState<SavedProjectRecord[]>([]);
  const [currentProjectId, setCurrentProjectId] = useState("default");
  const [cloudProjectId, setCloudProjectId] = useState<string | undefined>(undefined);
  const [scenes, setScenes] = useState<Scene[]>(initialScenes);
  const [activeScene, setActiveScene] = useState(1);
  const [activeTool, setActiveTool] = useState("Select");
  const [playing, setPlaying] = useState(false);
  const [sceneElapsedSec, setSceneElapsedSec] = useState(0);
  const [liveAudioMs, setLiveAudioMs] = useState(0);
  const [transitionKey, setTransitionKey] = useState(0);
  const [projectName, setProjectName] = useState("Untitled educational video");
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>("16:9");
  const [exportQuality, setExportQuality] = useState<"1080p" | "720p">("1080p");
  const [showCaptions, setShowCaptions] = useState(true);
  const [musicVolume, setMusicVolume] = useState(0.18);
  const [bgMusicFile, setBgMusicFile] = useState<File | undefined>(undefined);
  const [bgMusicPreviewUrl, setBgMusicPreviewUrl] = useState("");
  const [showBeautifier, setShowBeautifier] = useState(false);
  const [activeWorkspace, setActiveWorkspace] = useState<StudioWorkspace>("edit");
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
  const [showMediaLibrary, setShowMediaLibrary] = useState(false);
  const [batchMediaBusy, setBatchMediaBusy] = useState(false);
  const [batchMediaProgress, setBatchMediaProgress] = useState("");
  const [showTemplatesModal, setShowTemplatesModal] = useState(false);
  const [showDirectorModal, setShowDirectorModal] = useState(false);
  const [showBridgeModal, setShowBridgeModal] = useState(false);
  const [showProjectsModal, setShowProjectsModal] = useState(false);
  const [showAssistantModal, setShowAssistantModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [zoom, setZoom] = useState(68);
  const [timelineZoom, setTimelineZoom] = useState(68);
  const [timelineView, setTimelineView] = useState<"compact" | "multitrack">("compact");
  const [trimPreview, setTrimPreview] = useState<{ sceneId: number; duration: string } | null>(null);
  const [clipContextMenu, setClipContextMenu] = useState<{ sceneId: number; x: number; y: number } | null>(null);
  const trimGestureRef = useRef<{ sceneId: number; pointerId: number; startX: number; originalDuration: string; previewDuration: string } | null>(null);
  const [notice, setNotice] = useState("");
  const [saveStatus, setSaveStatus] = useState<"loading" | "saving" | "saved" | "error">("loading");
  const [hydrated, setHydrated] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [qualityReport, setQualityReport] = useState<{ score: number; sceneCount: number; totalDurationSeconds: number; errorCount: number; warningCount: number; issues: Array<{ code: string; severity: "error" | "warning" | "info"; sceneId?: string; message: string; suggestion: string }> } | null>(null);
  const [qualityBusy, setQualityBusy] = useState(false);
  const [exportJobId, setExportJobId] = useState("");
  const [selectedVoice, setSelectedVoice] = useState("auto");
  const [selectedRate, setSelectedRate] = useState("+0%");
  const [selectedPitch, setSelectedPitch] = useState("+0Hz");
  const [ttsBusy, setTtsBusy] = useState(false);
  const [voicePreviewBusy, setVoicePreviewBusy] = useState(false);
  const [aiImageBusy, setAiImageBusy] = useState(false);
  const [directorPrompt, setDirectorPrompt] = useState("");
  const [directorLectureText, setDirectorLectureText] = useState("");
  const [directorProposal, setDirectorProposal] = useState<DirectorProposalView | null>(null);
  const [directorApplyMode, setDirectorApplyMode] = useState<"replace" | "append">("replace");
  const [directorLanguage, setDirectorLanguage] = useState("auto");
  const [directorAudience, setDirectorAudience] = useState("general learners");
  const [directorScenesCount, setDirectorScenesCount] = useState(7);
  const [directorAutoMedia, setDirectorAutoMedia] = useState(true);
  const [directorUseAiImages, setDirectorUseAiImages] = useState(false);
  const layerDragRef = useRef<{ id: string; pointerId: number; startX: number; startY: number; originX: number; originY: number; width: number; height: number } | null>(null);
  const [directorAutoVoice, setDirectorAutoVoice] = useState(true);
  const [directorBusy, setDirectorBusy] = useState(false);
  const [assistantInstruction, setAssistantInstruction] = useState("");
  const [assistantBusy, setAssistantBusy] = useState(false);
  const [assistantProposal, setAssistantProposal] = useState<{ explanation: string; scope: string; proposedScenes: Scene[]; provider: string } | null>(null);
  const [bridgeInput, setBridgeInput] = useState("");
  const [bridgeBusy, setBridgeBusy] = useState(false);
  const [localOrigin, setLocalOrigin] = useState("");
  const [localMediaFiles, setLocalMediaFiles] = useState<Record<number, File>>({});
  const [localAudioFiles, setLocalAudioFiles] = useState<Record<number, File>>({});
  const projectInputRef = useRef<HTMLInputElement>(null);
  const bgMusicInputRef = useRef<HTMLInputElement>(null);
  const [history, setHistory] = useState<Scene[][]>([]);
  const [future, setFuture] = useState<Scene[][]>([]);
  const mediaRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLInputElement>(null);
  const previewAudioRef = useRef<HTMLAudioElement>(null);
  const musicPreviewAudioRef = useRef<HTMLAudioElement>(null);
  const preloadAudioRef = useRef<HTMLAudioElement>(null);
  const editGroupRef = useRef(false);
  const editTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const selected = scenes.find((scene) => scene.id === activeScene) ?? scenes[0];
  const activeIndex = Math.max(0, scenes.findIndex((scene) => scene.id === activeScene));
  const nextScene = activeIndex < scenes.length - 1 ? scenes[activeIndex + 1] : undefined;
  const totalSeconds = useMemo(() => scenes.reduce((sum, scene) => sum + durationSeconds(scene.duration), 0), [scenes]);
  const elapsedBeforeSelected = useMemo(
    () => scenes.slice(0, activeIndex).reduce((sum, scene) => sum + durationSeconds(scene.duration), 0),
    [scenes, activeIndex]
  );
  const playbackPercent = totalSeconds > 0 ? Math.min(100, ((elapsedBeforeSelected + sceneElapsedSec) / totalSeconds) * 100) : 0;
  const duration = formatDuration(totalSeconds);
  const selectedAudioSrc = selected?.ttsAudioUrl || (selected?.kind === "audio" ? selected.assetUrl : undefined);
  const nextAudioSrc = nextScene?.ttsAudioUrl || (nextScene?.kind === "audio" ? nextScene.assetUrl : undefined);
  const selectedRtl = hasArabicText(`${selected?.visualText ?? ""} ${selected?.description ?? ""} ${selected?.title ?? ""}`);
  const selectedBullets = sceneBullets(selected);
  const displayedTimelineDuration = (scene: Scene) => trimPreview?.sceneId === scene.id ? trimPreview.duration : scene.duration;
  const timelineClipWidth = (scene: Scene) => timelineClipWidthPx(durationSeconds(displayedTimelineDuration(scene)) * 1000, timelineZoom, 130);
  const timelineWidth = Math.max(600, scenes.reduce((total, scene) => total + timelineClipWidth(scene), 0) + scenes.length * 5 + 50);
  const resolvedLayout: SceneLayout =
    selected?.layout ??
    (selected?.kind === "diagram" ? "diagram-visual" : selected?.kind === "title" ? "hero-title" : selected?.assetUrl ? "split-media" : "fullscreen-cinematic");

  const activeCaptionText = useMemo(() => {
    if (!showCaptions || !selected) return "";
    if (selected.captions && selected.captions.length > 0) {
      let currentCue = selected.captions[0];
      for (const cue of selected.captions) {
        if (liveAudioMs >= cue.startMs - 80) {
          currentCue = cue;
        } else {
          break;
        }
      }
      return currentCue?.text ?? "";
    }
    return selected.description || "";
  }, [showCaptions, selected, liveAudioMs]);

  const liveActiveStep = useMemo(() => {
    const count = Math.max(1, selectedBullets.length);
    const baseSec = selected?.audioDurationSec && selected.audioDurationSec > 1
      ? selected.audioDurationSec
      : durationSeconds(selected?.duration || "00:15");
    const durMs = Math.max(1000, baseSec * 1000);
    return Math.min(count - 1, Math.floor((liveAudioMs / durMs) * count));
  }, [selectedBullets.length, selected?.audioDurationSec, selected?.duration, liveAudioMs]);

  useEffect(() => {
    if (!bgMusicFile) {
      setBgMusicPreviewUrl("");
      return;
    }
    const url = URL.createObjectURL(bgMusicFile);
    setBgMusicPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [bgMusicFile]);

  useEffect(() => {
    if (musicPreviewAudioRef.current) {
      musicPreviewAudioRef.current.volume = Math.max(0, Math.min(1, musicVolume));
    }
  }, [musicVolume, bgMusicPreviewUrl]);

  useEffect(() => {
    const player = musicPreviewAudioRef.current;
    if (!player) return;
    if (playing && bgMusicPreviewUrl) {
      void player.play().catch(() => setNotice("Background music could not start; use the music preview controls."));
    } else {
      player.pause();
    }
  }, [playing, bgMusicPreviewUrl]);

  useEffect(() => {
    setTransitionKey((value) => value + 1);
    setSceneElapsedSec(0);
    setLiveAudioMs(0);
  }, [activeScene]);

  useEffect(() => {
    setLocalOrigin(window.location.origin);
  }, []);

  useEffect(() => {
    if (!showSettingsModal) return;
    const handleSettingsKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShowSettingsModal(false);
    };
    window.addEventListener("keydown", handleSettingsKeyDown);
    return () => window.removeEventListener("keydown", handleSettingsKeyDown);
  }, [showSettingsModal]);

  useEffect(() => {
    const handleEditorShortcuts = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest("input, textarea, select, [contenteditable='true']"))) return;
      const modifier = event.ctrlKey || event.metaKey;
      if (modifier && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (modifier && event.key.toLowerCase() === "y") {
        event.preventDefault();
        redo();
        return;
      }
      if (modifier && event.key.toLowerCase() === "d") {
        event.preventDefault();
        duplicateScene();
        return;
      }
      if (event.altKey && event.key === "ArrowUp") {
        event.preventDefault();
        moveScene(-1);
        return;
      }
      if (event.altKey && event.key === "ArrowDown") {
        event.preventDefault();
        moveScene(1);
        return;
      }
      if (event.altKey && event.shiftKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
        event.preventDefault();
        if (!selected) return;
        const delta = event.key === "ArrowRight" ? 1 : -1;
        const nextDuration = Math.min(30 * 60, Math.max(1, durationSeconds(selected.duration) + delta));
        commit(scenes.map((scene) => scene.id === selected.id ? { ...scene, duration: formatDuration(nextDuration) } : scene));
        return;
      }
      if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        deleteScene();
      }
    };
    window.addEventListener("keydown", handleEditorShortcuts);
    return () => window.removeEventListener("keydown", handleEditorShortcuts);
  }, [activeScene, activeIndex, scenes, selected, history, future, undo, redo, duplicateScene, moveScene, commit, deleteScene]);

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
      ttsAudioUrl: s.ttsAudioUrl?.startsWith("blob:") ? undefined : s.ttsAudioUrl
    }));
  }

  async function loadBridgeProject(projectId: string, token: string) {
    setBridgeBusy(true);
    try {
      const url = `/api/bridge/projects/${encodeURIComponent(projectId)}?token=${encodeURIComponent(token)}`;
      const res = await fetch(url, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not load bridge project.");
      if (Array.isArray(data?.project?.scenes) && data.project.scenes.length) {
        const importedScenes = data.project.scenes as Scene[];
        validateImportedEditorScenes(importedScenes);
        const validatedScenes = applyEditorSceneTransaction(scenes, importedScenes, { preserveAudioOnNarrationChange: true });
        const importedName = String(data.project.name || "AI Bridge Video").trim().slice(0, 200) || "AI Bridge Video";
        setCurrentProjectId(`bridge-${projectId}`);
        setScenes(validatedScenes);
        setProjectName(importedName);
        setActiveScene(validatedScenes[0].id);
        setShowCaptions(data.project.showCaptions !== false);
        setAspectRatio(["16:9", "9:16", "1:1"].includes(data.project.aspectRatio) ? data.project.aspectRatio : "16:9");
        setLocalMediaFiles({});
        setLocalAudioFiles({});
        setBgMusicFile(undefined);
        setHistory([]);
        setFuture([]);
        setShowBridgeModal(false);
        setNotice(`Loaded "${importedName}" (${validatedScenes.length} scenes).`);
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Failed to load bridge project.");
    } finally {
      setBridgeBusy(false);
    }
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const bridgeId = params.get("bridgeProject");
    const bridgeToken = params.get("token");
    if (bridgeId && bridgeToken) {
      void loadBridgeProject(bridgeId, bridgeToken);
      setHydrated(true);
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
          setCloudProjectId(chosen.cloudProjectId);
          setProjectName(chosen.name);
          setAspectRatio(chosen.aspectRatio || "16:9");
          setShowCaptions(chosen.showCaptions !== false);
          setMusicVolume(typeof chosen.musicVolume === "number" ? chosen.musicVolume : 0.18);
          setScenes(chosen.scenes.length ? chosen.scenes : initialScenes);
          setActiveScene((chosen.scenes[0] || initialScenes[0]).id);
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
            id: "default", name, aspectRatio: "16:9", showCaptions: true, musicVolume: 0.18,
            scenes: clean, updatedAt: new Date().toISOString()
          };
          setProjects([initialRec]);
          setCurrentProjectId("default");
          setScenes(clean);
          setProjectName(name);
          setActiveScene(clean[0].id);
        }
      }
    } catch { /* Ignore invalid local draft. */ }
    setHydrated(true);
    setSaveStatus("saved");
  }, []);

  useEffect(() => {
    if (!hydrated || currentProjectId.startsWith("bridge-")) return;
    let cancelled = false;
    const objectUrls: string[] = [];
    void listProjectMedia(currentProjectId).then((items) => {
      if (cancelled) return;
      const mediaFiles: Record<number, File> = {};
      const audioFiles: Record<number, File> = {};
      let music: File | undefined;
      const mediaUrls = new Map<number, string>();
      const audioUrls = new Map<number, string>();
      for (const { record, file } of items) {
        if (record.kind === "music") {
          music = file;
        } else if (typeof record.sceneId === "number" && record.kind === "scene-media") {
          mediaFiles[record.sceneId] = file;
          const url = URL.createObjectURL(file);
          objectUrls.push(url);
          mediaUrls.set(record.sceneId, url);
        } else if (typeof record.sceneId === "number" && record.kind === "scene-audio") {
          audioFiles[record.sceneId] = file;
          const url = URL.createObjectURL(file);
          objectUrls.push(url);
          audioUrls.set(record.sceneId, url);
        }
      }
      setLocalMediaFiles(mediaFiles);
      setLocalAudioFiles(audioFiles);
      setBgMusicFile(music);
      if (mediaUrls.size || audioUrls.size) {
        setScenes((current) => current.map((scene) => ({
          ...scene,
          ...(mediaUrls.has(scene.id) && mediaFiles[scene.id]?.name === scene.assetName && (!scene.assetUrl || scene.assetUrl.startsWith("blob:")) ? { assetUrl: mediaUrls.get(scene.id), assetName: mediaFiles[scene.id]?.name } : {}),
          ...(audioUrls.has(scene.id) && audioFiles[scene.id]?.name === scene.ttsAudioFileName ? { ttsAudioUrl: audioUrls.get(scene.id), ttsAudioFileName: audioFiles[scene.id]?.name } : {})
        })));
      }
    }).catch((error) => {
      if (!cancelled) setNotice(error instanceof Error ? error.message : "Could not restore this project's local media.");
    });
    return () => {
      cancelled = true;
      for (const url of objectUrls) URL.revokeObjectURL(url);
    };
  }, [hydrated, currentProjectId]);

  useEffect(() => {
    if (!hydrated) return;
    setSaveStatus("saving");
    try {
      const clean = sanitizeScenesForStorage(scenes);
      const currentRecord: SavedProjectRecord = {
        id: currentProjectId,
        name: projectName,
        aspectRatio,
        showCaptions,
        musicVolume,
        scenes: clean,
        updatedAt: new Date().toISOString(),
        ...(cloudProjectId ? { cloudProjectId } : {})
      };
      setProjects((prev) => {
        const idx = prev.findIndex((p) => p.id === currentProjectId);
        const nextList = idx >= 0 ? prev.map((p, i) => (i === idx ? currentRecord : p)) : [currentRecord, ...prev];
        localStorage.setItem("lecture-studio-projects-v2", JSON.stringify({ activeId: currentProjectId, items: nextList.slice(0, 20) }));
        return nextList;
      });
      setSaveStatus("saved");
    } catch {
      setSaveStatus("error");
      setNotice("Local autosave failed or storage is full. Download a project backup.");
    }
  }, [hydrated, currentProjectId, cloudProjectId, projectName, aspectRatio, showCaptions, musicVolume, scenes]);

  // Gapless, audio-driven live synchronization (captions + step highlights + seamless transitions)
  useEffect(() => {
    if (!playing || scenes.length < 1) return;
    const current = scenes.findIndex((scene) => scene.id === activeScene);
    const activeItem = scenes[Math.max(0, current)];
    const targetSec = durationSeconds(activeItem?.duration || "00:15");
    const player = previewAudioRef.current;
    const hasAudio = Boolean(selectedAudioSrc && player);

    const advanceToNext = () => {
      if (current >= scenes.length - 1) {
        setPlaying(false);
        setSceneElapsedSec(0);
        setLiveAudioMs(0);
      } else {
        setActiveScene(scenes[current + 1].id);
      }
    };

    if (hasAudio && player) {
      let rafId = 0;
      let endTimer: number | undefined;
      const syncFromAudio = () => {
        const ms = (player.currentTime || 0) * 1000;
        setLiveAudioMs(ms);
        setSceneElapsedSec(ms / 1000);
        rafId = window.requestAnimationFrame(syncFromAudio);
      };
      const onEnded = () => {
        window.cancelAnimationFrame(rafId);
        endTimer = window.setTimeout(advanceToNext, 180);
      };

      player.currentTime = 0;
      player.addEventListener("ended", onEnded, { once: true });
      player.addEventListener("error", onEnded, { once: true });
      rafId = window.requestAnimationFrame(syncFromAudio);
      void player.play().catch(() => {
        window.cancelAnimationFrame(rafId);
        setPlaying(false);
        setNotice("Click Play again to start studio audio playback.");
      });

      return () => {
        window.cancelAnimationFrame(rafId);
        if (endTimer !== undefined) window.clearTimeout(endTimer);
        player.removeEventListener("ended", onEnded);
        player.removeEventListener("error", onEnded);
        player.pause();
      };
    }

    const tick = window.setInterval(() => {
      setSceneElapsedSec((prev) => {
        const next = Math.min(targetSec, prev + 0.15);
        setLiveAudioMs(next * 1000);
        return next;
      });
    }, 150);

    const timer = window.setTimeout(advanceToNext, targetSec * 1000);

    return () => {
      window.clearInterval(tick);
      window.clearTimeout(timer);
    };
  }, [playing, activeScene, scenes, selectedAudioSrc]);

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
    setCloudProjectId(undefined);
    setProjectName(preset?.name ?? "New educational video");
    setScenes(newScenes);
    setActiveScene(newScenes[0].id);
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

  function openSavedProject(rec: SavedProjectRecord) {
    setCurrentProjectId(rec.id);
    setCloudProjectId(rec.cloudProjectId);
    setProjectName(rec.name);
    setAspectRatio(rec.aspectRatio || "16:9");
    setShowCaptions(rec.showCaptions !== false);
    setMusicVolume(typeof rec.musicVolume === "number" ? rec.musicVolume : 0.18);
    setScenes(rec.scenes.length ? rec.scenes : initialScenes);
    setActiveScene((rec.scenes[0] || initialScenes[0]).id);
    setLocalMediaFiles({});
    setLocalAudioFiles({});
    setBgMusicFile(undefined);
    setHistory([]);
    setFuture([]);
    setShowProjectsModal(false);
    setNotice(`Switched to "${rec.name}".`);
  }

  function handleCloudProjectRestore(project: {
    localProjectId: string;
    cloudProjectId: string;
    name: string;
    aspectRatio: AspectRatio;
    showCaptions: boolean;
    musicVolume: number;
    scenes: CloudScene[];
    backgroundMusicFile?: File;
    sourceFilesCount: number;
  }) {
    let restoredScenes: Scene[] = initialScenes;
    try {
      if (project.scenes.length) {
        const candidate = project.scenes as unknown as Scene[];
        validateImportedEditorScenes(candidate);
        restoredScenes = candidate;
      }
    } catch (error) {
      setNotice(error instanceof Error
        ? `Cloud project was not opened because its scene data is invalid: ${error.message}`
        : "Cloud project was not opened because its scene data is invalid.");
      return;
    }

    const safeName = typeof project.name === "string" && project.name.trim()
      ? project.name.trim().slice(0, 200)
      : "Restored educational video";
    const safeAspectRatio: AspectRatio = ["16:9", "9:16", "1:1"].includes(project.aspectRatio)
      ? project.aspectRatio
      : "16:9";
    const safeMusicVolume = Number.isFinite(project.musicVolume)
      ? Math.max(0, Math.min(0.8, project.musicVolume))
      : 0.18;

    setCurrentProjectId(project.localProjectId);
    setCloudProjectId(project.cloudProjectId);
    setProjectName(safeName);
    setAspectRatio(safeAspectRatio);
    setShowCaptions(project.showCaptions !== false);
    setMusicVolume(safeMusicVolume);
    setScenes(restoredScenes);
    setActiveScene(restoredScenes[0].id);
    setLocalMediaFiles({});
    setLocalAudioFiles({});
    setBgMusicFile(project.backgroundMusicFile);
    setBgMusicPreviewUrl(project.backgroundMusicFile ? URL.createObjectURL(project.backgroundMusicFile) : "");
    setHistory([]);
    setFuture([]);
    setShowProjectsModal(false);
    const sourceCount = Number.isFinite(project.sourceFilesCount) ? Math.max(0, project.sourceFilesCount) : 0;
    setNotice(`Restored "${safeName}" from your private cloud library. ${sourceCount} source document(s) remain available in the cloud record.`);
  }

  function deleteSavedProject(rec: SavedProjectRecord) {
    if (!window.confirm(`Delete project "${rec.name}"? This cannot be undone.`)) return;
    const remaining = projects.filter(p => p.id !== rec.id);
    void clearProjectMedia(rec.id).catch((error) => setNotice(error instanceof Error ? error.message : "Project media could not be removed from this browser."));
    setProjects(remaining);
    try {
      localStorage.setItem("lecture-studio-projects-v2", JSON.stringify({ activeId: remaining[0]?.id || "default", items: remaining }));
    } catch { /* ignore */ }
    if (rec.id === currentProjectId) {
      if (remaining.length > 0) openSavedProject(remaining[0]);
      else createNewProject();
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
    const needsVoice = scenes.some((s) => s.description.trim() && !s.ttsAudioUrl);
    if (needsVoice) {
      setNotice("Generating natural neural voices for unvoiced scenes before playback…");
      await voiceAllScenes(true);
    }
    if (activeIndex >= scenes.length - 1) setActiveScene(scenes[0].id);
    setPlaying(true);
  }

  function commit(next: Scene[]) {
    if (editTimerRef.current) clearTimeout(editTimerRef.current);
    editTimerRef.current = null;
    editGroupRef.current = false;
    try {
      const validated = applyEditorSceneTransaction(scenes, next, { preserveAudioOnNarrationChange: true });
      if (validated === scenes) return;
      setHistory((items) => [...items.slice(-29), scenes]);
      setFuture([]);
      setScenes(validated);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The editor rejected this change.");
    }
  }

  function addScene(kind: SceneKind = "text") {
    const id = Math.max(Date.now(), ...scenes.map((scene) => scene.id)) + 1;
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
      const id = Math.max(Date.now(), ...scenes.map((s) => s.id)) + 1;
      const newScene: Scene = {
        id,
        title: tpl.name,
        duration: "00:15",
        kind: tpl.kind,
        layout: tpl.id,
        diagramType: tpl.diagramType,
        visualText: tpl.name,
        description: "Replace with your explanation and generate synced voiceover.",
        bullets: ["Key point 1", "Key point 2", "Key point 3"],
        background: tpl.background,
        accentColor: tpl.accentColor,
        transition: "fade"
      };
      commit([...scenes, newScene]);
      setActiveScene(id);
      setShowTemplatesModal(false);
      setNotice(`Added scene with "${tpl.name}" template.`);
      return;
    }
    updateSelected({
      layout: tpl.id,
      kind: selected.assetUrl && tpl.kind === "image" ? selected.kind : tpl.kind,
      ...(tpl.diagramType ? { diagramType: tpl.diagramType } : {}),
      accentColor: tpl.accentColor
    });
    setShowTemplatesModal(false);
    setNotice(`Applied "${tpl.name}" layout to "${selected.title}".`);
  }

  function applyLearningPreset(presetId: EducationalPresetId) {
    if (!selected) return;
    const preset = EDUCATIONAL_PRESETS.find((item) => item.id === presetId);
    if (!preset) return;
    const kindByVisual = { title: "title", concept: "text", process: "diagram", quote: "caption", data: "diagram" } as const;
    const nextKind = kindByVisual[preset.visualKind];
    updateSelected({
      layout: preset.layout as SceneLayout,
      kind: selected.kind === "image" || selected.kind === "video" || selected.kind === "audio" ? selected.kind : nextKind,
      diagramType: preset.diagramType as DiagramStyle | undefined,
      background: preset.background,
      themeId: preset.themeId,
      accentColor: preset.accent,
      duration: formatDuration(Math.max(durationSeconds(selected.duration), preset.suggestedDurationSeconds)),
      bullets: selected.bullets?.length ? selected.bullets : [...preset.suggestedBullets],
      visualText: selected.visualText || preset.label,
      description: selected.description || preset.purpose
    });
    setShowTemplatesModal(false);
    setNotice(`Applied educational preset "${preset.label}" to "${selected.title}".`);
  }

  function beginTimelineTrim(event: React.PointerEvent<HTMLButtonElement>, scene: Scene) {
    if (event.button !== 0) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (bounds.right - event.clientX > 12) return;
    event.preventDefault();
    event.stopPropagation();
    trimGestureRef.current = {
      sceneId: scene.id,
      pointerId: event.pointerId,
      startX: event.clientX,
      originalDuration: scene.duration,
      previewDuration: scene.duration
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setTrimPreview({ sceneId: scene.id, duration: scene.duration });
  }

  function updateTimelineTrim(event: React.PointerEvent<HTMLButtonElement>) {
    const gesture = trimGestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const durationMs = resizeTimelineClipDurationMs(
      durationSeconds(gesture.originalDuration) * 1000,
      event.clientX - gesture.startX,
      timelineZoom,
      1000,
      1000,
      30 * 60 * 1000
    );
    const duration = formatDuration(Math.round(durationMs / 1000));
    gesture.previewDuration = duration;
    setTrimPreview({ sceneId: gesture.sceneId, duration });
  }

  function finishTimelineTrim(event: React.PointerEvent<HTMLButtonElement>, cancelled = false) {
    const gesture = trimGestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    trimGestureRef.current = null;
    setTrimPreview(null);
    if (cancelled || gesture.previewDuration === gesture.originalDuration) return;
    commit(scenes.map((scene) => scene.id === gesture.sceneId ? { ...scene, duration: gesture.previewDuration } : scene));
    setNotice(`Scene duration changed to ${gesture.previewDuration}.`);
  }

 
  function reorderTimelineScenes(draggedId: number, targetId: number) {
    if (draggedId === targetId) return;
    const from = scenes.findIndex((scene) => scene.id === draggedId);
    const to = scenes.findIndex((scene) => scene.id === targetId);
    if (from < 0 || to < 0) return;
    const reordered = [...scenes];
    const moved = reordered.splice(from, 1)[0];
    if (!moved) return;
    reordered.splice(to, 0, moved);
    commit(reordered);
    setActiveScene(draggedId);
    setNotice("Scene order updated.");
  }

  function changeTimelineSceneDuration(sceneId: number, nextDuration: string) {
    commit(scenes.map((scene) => scene.id === sceneId ? { ...scene, duration: nextDuration } : scene));
  }

  function copyLocalSceneMediaToId(source: Scene, newSceneId: number): string | undefined {
    if (!source.assetUrl?.startsWith("blob:")) return source.assetUrl;
    const file = localMediaFiles[source.id];
    if (!file || source.assetName !== file.name) throw new Error("The scene's local media file is unavailable. Reattach it before splitting this scene.");
    const url = URL.createObjectURL(file);
    setLocalMediaFiles((current) => ({ ...current, [newSceneId]: file }));
    void saveProjectMedia(currentProjectId, "scene-media", file, newSceneId).catch((error) => setNotice(error instanceof Error ? error.message : "Split-scene media could not be saved locally."));
    return url;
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
    let secondAssetUrl: string | undefined;
    try {
      secondAssetUrl = copyLocalSceneMediaToId(selected, newId);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The scene media could not be duplicated for splitting.");
      return;
    }

    const firstScene: Scene = { ...selected, title: `${selected.title} (1)`, duration: formatDuration(secA), description: partA, ttsAudioId: undefined, ttsAudioUrl: undefined, ttsVoice: undefined, ttsAudioFileName: undefined, audioDurationSec: undefined, captions: undefined };
    const secondScene: Scene = { ...selected, id: newId, title: `${selected.title} (2)`, duration: formatDuration(secB), description: partB, assetUrl: secondAssetUrl, ttsAudioId: undefined, ttsAudioUrl: undefined, ttsVoice: undefined, ttsAudioFileName: undefined, audioDurationSec: undefined, captions: undefined };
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
    const existingLayerIds = new Set((selected.layers ?? []).map((layer) => layer.id));
    const importedLayers = (nextSceneItem.layers ?? []).map((layer, index) => {
      const baseId = `${nextSceneItem.id}-merged-${layer.id || index}`;
      let id = baseId;
      let suffix = 2;
      while (existingLayerIds.has(id)) id = `${baseId}-${suffix++}`;
      existingLayerIds.add(id);
      return { ...layer, id };
    });
    const visualSource = selected.assetUrl || selected.diagram || selected.kind === "diagram" || selected.kind === "image" || selected.kind === "video"
      ? selected
      : nextSceneItem.assetUrl || nextSceneItem.diagram || nextSceneItem.kind === "diagram" || nextSceneItem.kind === "image" || nextSceneItem.kind === "video"
        ? nextSceneItem
        : selected;
    let mergedAssetUrl = visualSource.assetUrl;
    if (visualSource.id !== selected.id && visualSource.assetUrl) {
      try {
        mergedAssetUrl = copyLocalSceneMediaToId(visualSource, selected.id);
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "The following scene's media could not be retained during merge.");
        return;
      }
    }
    const merged: Scene = {
      ...selected,
      ...(visualSource.id !== selected.id ? {
        kind: visualSource.kind,
        layout: visualSource.layout ?? selected.layout,
        diagramType: visualSource.diagramType,
        diagram: visualSource.diagram,
        background: visualSource.background,
        accentColor: visualSource.accentColor,
        mediaFit: visualSource.mediaFit,
        assetUrl: mergedAssetUrl,
        assetName: visualSource.assetName,
        assetSourceUrl: visualSource.assetSourceUrl,
        assetProvider: visualSource.assetProvider,
        assetLicense: visualSource.assetLicense,
        assetLicenseUrl: visualSource.assetLicenseUrl,
        assetAuthor: visualSource.assetAuthor,
        assetAuthorUrl: visualSource.assetAuthorUrl
      } : { assetUrl: mergedAssetUrl }),
      title: `${selected.title} + ${nextSceneItem.title}`.slice(0, 100),
      duration: formatDuration(combinedSec),
      description: [selected.description, nextSceneItem.description].filter(Boolean).join(" "),
      visualText: [selected.visualText, nextSceneItem.visualText].filter(Boolean).join("\n"),
      bullets: [...(selected.bullets ?? []), ...(nextSceneItem.bullets ?? [])],
      layers: [...(selected.layers ?? []).map((layer) => ({ ...layer })), ...importedLayers],
      ttsAudioId: undefined,
      ttsAudioUrl: undefined,
      ttsVoice: undefined,
      audioDurationSec: undefined,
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
    setScenes((current) => {
      const desired = current.map((scene) => scene.id === activeScene ? { ...scene, ...patch } : scene);
      try {
        return applyEditorSceneTransaction(current, desired);
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "The editor rejected this change.");
        return current;
      }
    });
  }

  function undo() {
    if (editTimerRef.current) clearTimeout(editTimerRef.current);
    editTimerRef.current = null;
    editGroupRef.current = false;
    const previous = history[history.length - 1];
    if (!previous) return;
    try {
      const restored = applyEditorSceneTransaction(scenes, previous, { preserveAudioOnNarrationChange: true });
      setFuture((items) => [scenes, ...items]);
      setScenes(restored);
      setHistory((items) => items.slice(0, -1));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Undo could not be applied safely.");
    }
  }

  function redo() {
    if (editTimerRef.current) clearTimeout(editTimerRef.current);
    editTimerRef.current = null;
    editGroupRef.current = false;
    const next = future[0];
    if (!next) return;
    try {
      const restored = applyEditorSceneTransaction(scenes, next);
      setHistory((items) => [...items, scenes].slice(-30));
      setScenes(restored);
      setFuture((items) => items.slice(1));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Redo could not be applied safely.");
    }
  }

  function duplicateScene() {
    if (!selected) return;
    const id = Math.max(Date.now(), ...scenes.map((scene) => scene.id)) + 1;
    const storedMediaFile = localMediaFiles[selected.id];
    const storedAudioFile = localAudioFiles[selected.id];
    const mediaFile = selected.assetUrl?.startsWith("blob:") && selected.assetName === storedMediaFile?.name ? storedMediaFile : undefined;
    const audioFile = selected.ttsAudioUrl?.startsWith("blob:") && selected.ttsAudioFileName === storedAudioFile?.name ? storedAudioFile : undefined;
    if (selected.assetUrl?.startsWith("blob:") && !mediaFile) { setNotice("The selected scene's local media is unavailable; reattach it before duplicating."); return; }
    if (selected.ttsAudioUrl?.startsWith("blob:") && !audioFile) { setNotice("The selected scene's local narration is unavailable; reattach it before duplicating."); return; }
    const copy = {
      ...selected,
      id,
      title: `${selected.title} copy`,
      assetUrl: mediaFile ? URL.createObjectURL(mediaFile) : selected.assetUrl,
      ttsAudioUrl: audioFile ? URL.createObjectURL(audioFile) : selected.ttsAudioUrl,
    };
    if (mediaFile) {
      setLocalMediaFiles((current) => ({ ...current, [id]: mediaFile }));
      void saveProjectMedia(currentProjectId, "scene-media", mediaFile, id).catch((error) => setNotice(error instanceof Error ? error.message : "Duplicated scene media could not be saved locally."));
    }
    if (audioFile) {
      setLocalAudioFiles((current) => ({ ...current, [id]: audioFile }));
      void saveProjectMedia(currentProjectId, "scene-audio", audioFile, id).catch((error) => setNotice(error instanceof Error ? error.message : "Duplicated scene narration could not be saved locally."));
    }
    const next = [...scenes];
    next.splice(activeIndex + 1, 0, copy);
    commit(next);
    setActiveScene(id);
  }

  function deleteScene() {
    if (scenes.length <= 1) { setNotice("A project must contain at least one scene."); return; }
    // Keep deleted-scene media in the local vault while the scene remains undoable.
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

  function handleClipContextAction(action: SceneClipAction, sceneId: number) {
    const index = scenes.findIndex((scene) => scene.id === sceneId);
    if (index < 0) return;
    const target = scenes[index];

    if (action === "duplicate") {
      const id = Math.max(Date.now(), ...scenes.map((scene) => scene.id)) + 1;
      const storedMediaFile = localMediaFiles[sceneId];
      const storedAudioFile = localAudioFiles[sceneId];
      const mediaFile = target.assetUrl?.startsWith("blob:") && target.assetName === storedMediaFile?.name ? storedMediaFile : undefined;
      const audioFile = target.ttsAudioUrl?.startsWith("blob:") && target.ttsAudioFileName === storedAudioFile?.name ? storedAudioFile : undefined;
      if (target.assetUrl?.startsWith("blob:") && !mediaFile) { setNotice("The scene's local media is unavailable; reattach it before duplicating."); return; }
      if (target.ttsAudioUrl?.startsWith("blob:") && !audioFile) { setNotice("The scene's local narration is unavailable; reattach it before duplicating."); return; }
      const copy = {
        ...target,
        id,
        title: `${target.title} copy`,
        assetUrl: mediaFile ? URL.createObjectURL(mediaFile) : target.assetUrl,
        ttsAudioUrl: audioFile ? URL.createObjectURL(audioFile) : target.ttsAudioUrl,
      };
      if (mediaFile) setLocalMediaFiles((current) => ({ ...current, [id]: mediaFile }));
      if (audioFile) setLocalAudioFiles((current) => ({ ...current, [id]: audioFile }));
      if (mediaFile) void saveProjectMedia(currentProjectId, "scene-media", mediaFile, id).catch((error) => setNotice(error instanceof Error ? error.message : "Duplicated scene media could not be saved locally."));
      if (audioFile) void saveProjectMedia(currentProjectId, "scene-audio", audioFile, id).catch((error) => setNotice(error instanceof Error ? error.message : "Duplicated scene narration could not be saved locally."));
      const next = [...scenes];
      next.splice(index + 1, 0, copy);
      commit(next);
      setActiveScene(id);
      setNotice(`Duplicated "${target.title}".`);
      return;
    }

    if (action === "split") {
      const totalSec = durationSeconds(target.duration);
      if (totalSec < 4) {
        setNotice("Scene is too short to split (minimum 4 seconds).");
        return;
      }
      const sentences = target.description.split(/(?<=[.!?؟؛\n])\s+/).map((part) => part.trim()).filter(Boolean);
      const midpoint = Math.max(1, Math.ceil(sentences.length / 2));
      const firstText = sentences.length > 1 ? sentences.slice(0, midpoint).join(" ") : target.description;
      const secondText = sentences.length > 1 ? sentences.slice(midpoint).join(" ") : target.description;
      const firstSeconds = Math.max(2, Math.floor(totalSec / 2));
      const secondSeconds = Math.max(2, totalSec - firstSeconds);
      const newId = Math.max(Date.now(), ...scenes.map((scene) => scene.id)) + 1;
      let secondAssetUrl: string | undefined;
      try {
        secondAssetUrl = copyLocalSceneMediaToId(target, newId);
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "The scene media could not be duplicated for splitting.");
        return;
      }
      const firstScene: Scene = {
        ...target, title: `${target.title} (1)`, duration: formatDuration(firstSeconds),
        description: firstText, ttsAudioId: undefined, ttsAudioUrl: undefined,
        ttsVoice: undefined, audioDurationSec: undefined, captions: undefined,
      };
      const secondScene: Scene = {
        ...target, id: newId, title: `${target.title} (2)`, duration: formatDuration(secondSeconds),
        description: secondText, assetUrl: secondAssetUrl, ttsAudioId: undefined, ttsAudioUrl: undefined,
        ttsVoice: undefined, audioDurationSec: undefined, captions: undefined,
      };
      const next = [...scenes];
      next.splice(index, 1, firstScene, secondScene);
      commit(next);
      setActiveScene(sceneId);
      setNotice(`Split "${target.title}" into two scenes.`);
      return;
    }

    if (action === "merge-next") {
      const following = scenes[index + 1];
      if (!following) return;
      const existingLayerIds = new Set((target.layers ?? []).map((layer) => layer.id));
      const importedLayers = (following.layers ?? []).map((layer, layerIndex) => {
        const baseId = `${following.id}-merged-${layer.id || layerIndex}`;
        let id = baseId;
        let suffix = 2;
        while (existingLayerIds.has(id)) id = `${baseId}-${suffix++}`;
        existingLayerIds.add(id);
        return { ...layer, id };
      });
      const visualSource = target.assetUrl || target.diagram || target.kind === "diagram" || target.kind === "image" || target.kind === "video"
        ? target
        : following.assetUrl || following.diagram || following.kind === "diagram" || following.kind === "image" || following.kind === "video"
          ? following
          : target;
      let mergedAssetUrl = visualSource.assetUrl;
      if (visualSource.id !== target.id && visualSource.assetUrl) {
        try {
          mergedAssetUrl = copyLocalSceneMediaToId(visualSource, target.id);
        } catch (error) {
          setNotice(error instanceof Error ? error.message : "The following scene's media could not be retained during merge.");
          return;
        }
      }
      const merged: Scene = {
        ...target,
        ...(visualSource.id !== target.id ? {
          kind: visualSource.kind,
          layout: visualSource.layout ?? target.layout,
          diagramType: visualSource.diagramType,
          diagram: visualSource.diagram,
          background: visualSource.background,
          accentColor: visualSource.accentColor,
          mediaFit: visualSource.mediaFit,
          assetUrl: mergedAssetUrl,
          assetName: visualSource.assetName,
          assetSourceUrl: visualSource.assetSourceUrl,
          assetProvider: visualSource.assetProvider,
          assetLicense: visualSource.assetLicense,
          assetLicenseUrl: visualSource.assetLicenseUrl,
          assetAuthor: visualSource.assetAuthor,
          assetAuthorUrl: visualSource.assetAuthorUrl
        } : { assetUrl: mergedAssetUrl }),
        title: `${target.title} + ${following.title}`.slice(0, 100),
        duration: formatDuration(durationSeconds(target.duration) + durationSeconds(following.duration)),
        description: [target.description, following.description].filter(Boolean).join(" "),
        visualText: [target.visualText, following.visualText].filter(Boolean).join("\n"),
        bullets: [...(target.bullets ?? []), ...(following.bullets ?? [])],
        layers: [...(target.layers ?? []).map((layer) => ({ ...layer })), ...importedLayers],
        ttsAudioId: undefined, ttsAudioUrl: undefined, ttsVoice: undefined, ttsAudioFileName: undefined,
        audioDurationSec: undefined, captions: undefined,
      };
      const next = [...scenes];
      next.splice(index, 2, merged);
      commit(next);
      setActiveScene(sceneId);
      setNotice("Merged the selected scene with the next scene.");
      return;
    }

    if (action === "move-earlier" || action === "move-later") {
      const destination = index + (action === "move-earlier" ? -1 : 1);
      if (destination < 0 || destination >= scenes.length) return;
      const next = [...scenes];
      [next[index], next[destination]] = [next[destination], next[index]];
      commit(next);
      setActiveScene(sceneId);
      setNotice("Scene order updated.");
      return;
    }

    if (action === "delete") {
      if (scenes.length <= 1) {
        setNotice("A project must contain at least one scene.");
        return;
      }
      // Keep deleted-scene media while undo can still restore this scene.
      const next = scenes.filter((scene) => scene.id !== sceneId);
      commit(next);
      setActiveScene(next[Math.max(0, index - 1)].id);
      setNotice(`Deleted "${target.title}".`);
    }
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
      void saveProjectMedia(currentProjectId, "scene-audio", file, selected.id).catch((error) => setNotice(error instanceof Error ? error.message : "Audio could not be saved locally."));
      updateSelected({ ttsAudioUrl: previewUrl, ttsAudioId: undefined, ttsVoice: file.name, ttsAudioFileName: file.name });
      setNotice(`Narration audio "${file.name}" attached to "${selected.title}".`);
      return;
    }
    if (selected.assetUrl?.startsWith("blob:")) URL.revokeObjectURL(selected.assetUrl);
    const previewUrl = URL.createObjectURL(file);
    setLocalMediaFiles(current => ({ ...current, [selected.id]: file }));
    void saveProjectMedia(currentProjectId, "scene-media", file, selected.id).catch((error) => setNotice(error instanceof Error ? error.message : "Media could not be saved locally."));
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

  async function cacheGeneratedNarration(sceneId: number, audioUrl: string, audioId: string): Promise<File> {
    const response = await fetch(audioUrl);
    if (!response.ok) throw new Error("Generated narration could not be copied into the local media library.");
    const blob = await response.blob();
    const mimeType = blob.type || "audio/mpeg";
    const extension = mimeType.toLowerCase().includes("wav") ? "wav" : "mp3";
    const file = new File([blob], `narration-${audioId}.${extension}`, { type: mimeType, lastModified: Date.now() });
    await saveProjectMedia(currentProjectId, "scene-audio", file, sceneId);
    setLocalAudioFiles((current) => ({ ...current, [sceneId]: file }));
    return file;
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
      let cachedAudio: File | undefined;
      try { cachedAudio = await cacheGeneratedNarration(target.id, data.audioUrl, data.ttsAudioId); }
      catch (cacheError) { setNotice(cacheError instanceof Error ? cacheError.message : "Narration was generated but could not be saved locally."); }
      const audioDurationMs = Number(data.durationSeconds || 4) * 1000;
      const syncedDuration = formatDuration(Math.ceil(resolveNarratedSceneDurationMs(durationSeconds(target.duration) * 1000, audioDurationMs) / 1000));
      setHistory((items) => [...items.slice(-29), scenes]);
      setFuture([]);
      setScenes(current => {
        const desired = current.map(s => s.id === target.id ? {
          ...s,
          ttsAudioId: data.ttsAudioId,
          ttsAudioUrl: cachedAudio ? URL.createObjectURL(cachedAudio) : data.audioUrl,
          ttsAudioFileName: cachedAudio?.name,
          ttsVoice: data.voice,
          narrationVoice: target.narrationVoice ?? selectedVoice,
          narrationRate: target.narrationRate ?? selectedRate,
          narrationPitch: target.narrationPitch ?? selectedPitch,
          audioDurationSec: data.durationSeconds,
          captions: data.captions,
          duration: syncedDuration
        } : s);
        try { return applyEditorSceneTransaction(current, desired); }
        catch (error) { setNotice(error instanceof Error ? error.message : "The voice result could not be applied."); return current; }
      });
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
    let historyRecorded = false;
    try {
      for (const scene of scenes) {
        if (!scene.description.trim()) continue;
        if (onlyMissing && scene.ttsAudioUrl) continue;
        const res = await fetch("/api/video/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: scene.description, voice: scene.narrationVoice ?? selectedVoice, rate: scene.narrationRate ?? selectedRate, pitch: scene.narrationPitch ?? selectedPitch })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || `Voice failed on "${scene.title}"`);
        let cachedAudio: File | undefined;
        try { cachedAudio = await cacheGeneratedNarration(scene.id, data.audioUrl, data.ttsAudioId); }
        catch (cacheError) { setNotice(cacheError instanceof Error ? cacheError.message : `Narration for "${scene.title}" could not be saved locally.`); }
        const audioDurationMs = Number(data.durationSeconds || 4) * 1000;
        const syncedDuration = formatDuration(Math.ceil(resolveNarratedSceneDurationMs(durationSeconds(scene.duration) * 1000, audioDurationMs) / 1000));
        if (!historyRecorded) {
          setHistory((items) => [...items.slice(-29), scenes]);
          setFuture([]);
          historyRecorded = true;
        }
        setScenes(current => {
          const desired = current.map(s => s.id === scene.id ? {
            ...s,
            ttsAudioId: data.ttsAudioId,
            ttsAudioUrl: cachedAudio ? URL.createObjectURL(cachedAudio) : data.audioUrl,
            ttsAudioFileName: cachedAudio?.name,
            ttsVoice: data.voice,
            narrationVoice: scene.narrationVoice ?? selectedVoice,
            narrationRate: scene.narrationRate ?? selectedRate,
            narrationPitch: scene.narrationPitch ?? selectedPitch,
            audioDurationSec: data.durationSeconds,
            captions: data.captions,
            duration: syncedDuration
          } : s);
          try { return applyEditorSceneTransaction(current, desired); }
          catch (error) { setNotice(error instanceof Error ? error.message : "The voice result could not be applied."); return current; }
        });
        okCount += 1;
      }
      if (okCount > 0) {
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
        body: JSON.stringify({ prompt: `Educational illustration: ${prompt}`, aspectRatio })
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
    if (directorPrompt.trim().length < 6 && directorLectureText.trim().length < 40) {
      setNotice("Enter a video direction or provide at least 40 characters of lecture text.");
      return;
    }
    setDirectorBusy(true);
    setDirectorProposal(null);
    try {
      const res = await fetch("/api/video/auto-produce", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: directorPrompt,
          lectureText: directorLectureText,
          language: directorLanguage,
          teachingAudience: directorAudience,
          voice: selectedVoice,
          sceneCount: directorScenesCount,
          autoMedia: directorAutoMedia,
          useAiImages: directorUseAiImages,
          aspectRatio,
          autoVoice: directorAutoVoice
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "AI Director failed.");
      if (!Array.isArray(data.scenes) || data.scenes.length < 2) throw new Error("The AI Director returned no usable storyboard.");
      const analysis = data.analysis ?? {};
      setDirectorProposal({
        projectName: String(data.projectName || "AI Produced Video"),
        summary: String(data.summary || ""),
        scenes: data.scenes as Scene[],
        provider: String(data.provider || "AI"),
        model: String(data.model || "unknown"),
        analysis: {
          centralIdea: String(analysis.centralIdea || data.summary || ""),
          learnerLevel: String(analysis.learnerLevel || "Not specified"),
          learningObjectives: Array.isArray(analysis.learningObjectives) ? analysis.learningObjectives.map(String) : [],
          prerequisites: Array.isArray(analysis.prerequisites) ? analysis.prerequisites.map(String) : [],
          keyConcepts: Array.isArray(analysis.keyConcepts) ? analysis.keyConcepts.filter((item: any) => item && typeof item.term === "string").map((item: any) => ({ term: item.term, explanation: String(item.explanation || "") })) : [],
          likelyMisconceptions: Array.isArray(analysis.likelyMisconceptions) ? analysis.likelyMisconceptions.map(String) : [],
          sourceGaps: Array.isArray(analysis.sourceGaps) ? analysis.sourceGaps.map(String) : []
        },
        warnings: Array.isArray(data.warnings) ? data.warnings.map(String) : []
      });
      setNotice("The AI Director prepared a storyboard. Review the teaching analysis and proposed scenes before applying it.");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "AI Director could not build the video.");
    } finally {
      setDirectorBusy(false);
    }
  }

  function applyDirectorProposal() {
    if (!directorProposal) return;
    if (directorApplyMode === "replace" && scenes.length > 0 &&
      !window.confirm(`Replace all ${scenes.length} current scenes with this storyboard? You can undo the change afterward.`)) return;
    const firstNewId = Math.max(Date.now(), ...scenes.map((scene) => scene.id)) + 1;
    const proposedScenes = directorApplyMode === "append"
      ? directorProposal.scenes.map((scene, index) => ({ ...scene, id: firstNewId + index }))
      : directorProposal.scenes;
    commit(directorApplyMode === "append" ? [...scenes, ...proposedScenes] : proposedScenes);
    setProjectName(directorProposal.projectName);
    setActiveScene(proposedScenes[0].id);
    setPlaying(false);
    setDirectorProposal(null);
    setShowDirectorModal(false);
    setNotice(`Applied ${proposedScenes.length} AI storyboard scenes from ${directorProposal.provider}. The change is undoable.`);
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
    commit(assistantProposal.proposedScenes);
    if (!assistantProposal.proposedScenes.some(s => s.id === activeScene)) {
      setActiveScene(assistantProposal.proposedScenes[0].id);
    }
    setAssistantProposal(null);
    setAssistantInstruction("");
    setShowAssistantModal(false);
    setNotice("Assistant changes applied. You can undo anytime.");
  }

  function downloadSrt() {
    const blocks: string[] = [];
    let offsetMs = 0;
    let counter = 1;
    for (const scene of scenes) {
      const sceneMs = durationSeconds(scene.duration) * 1000;
      if (scene.captions?.length) {
        for (const cue of scene.captions) {
          const start = offsetMs + Math.max(0, cue.startMs);
          const end = offsetMs + Math.min(sceneMs, Math.max(cue.startMs + 400, cue.endMs));
          blocks.push(`${counter}\n${formatSrtTimestamp(start)} --> ${formatSrtTimestamp(end)}\n${cue.text}\n`);
          counter += 1;
        }
      } else if (scene.description.trim()) {
        blocks.push(`${counter}\n${formatSrtTimestamp(offsetMs)} --> ${formatSrtTimestamp(offsetMs + sceneMs)}\n${scene.description.trim()}\n`);
        counter += 1;
      }
      offsetMs += sceneMs;
    }
    const blob = new Blob([blocks.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${projectName.replace(/[^a-z0-9-_]+/gi, "-") || "lecture"}.srt`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    setNotice("SRT subtitles downloaded.");
  }

  function downloadProjectManifest() {
    let cursorMs = 0;
    const manifestScenes = scenes.map((scene, position) => {
      const durationMs = Math.max(1000, durationSeconds(scene.duration) * 1000);
      const startMs = cursorMs;
      cursorMs += durationMs;
      return {
        id: String(scene.id),
        position,
        startMs,
        endMs: cursorMs,
        durationMs,
        title: scene.title.replace(/\u0000/g, "").trim(),
        narration: scene.description.trim(),
        background: scene.background,
        accent: scene.accentColor ?? null,
        overlayOpacity: scene.overlayOpacity ?? null,
        fontScale: scene.fontScale ?? null,
        textAlign: scene.textAlign ?? null,
        mediaFit: scene.mediaFit ?? null,
        transition: scene.transition,
        caption: scene.visualText.trim(),
        bullets: sceneBullets(scene),
        layout: scene.layout ?? null,
        themeId: scene.themeId ?? null,
        visualKind: scene.kind,
        diagramType: scene.diagramType ?? null,
        diagram: scene.diagram ?? null,
        cues: scene.cues ?? [],
        grammarStage: scene.grammarVisual?.stage ?? null,
        grammarVisual: scene.grammarVisual ?? null,
        captions: (scene.captions ?? []).map(cue => ({ ...cue, text: cue.text.replace(/\u0000/g, "").trim() })),
        layers: (scene.layers ?? []).map(layer => ({ ...layer, text: layer.text.replace(/\u0000/g, "").trim() })),
        narrationVoice: scene.narrationVoice ?? null,
        narrationRate: scene.narrationRate ?? null,
        narrationPitch: scene.narrationPitch ?? null,
        audioDurationSec: scene.audioDurationSec ?? null,
        mediaAttached: Boolean(scene.assetUrl),
        mediaName: scene.assetName || null,
        mediaKind: scene.kind === "image" || scene.kind === "video" ? scene.kind : null,
        narrationAttached: Boolean(scene.ttsAudioUrl || scene.ttsAudioId),
        attribution: scene.assetUrl ? {
          creator: scene.assetAuthor || null,
          provider: scene.assetProvider || null,
          license: scene.assetLicense || null,
          sourceUrl: scene.assetSourceUrl || null,
          licenseUrl: scene.assetLicenseUrl || null,
          authorUrl: scene.assetAuthorUrl || null
        } : null
      };
    });
    const manifest = {
      format: "lecture-video-studio-project",
      formatVersion: 1,
      generatedAt: new Date().toISOString(),
      project: {
        title: projectName.trim(), aspectRatio, sceneCount: manifestScenes.length, durationMs: cursorMs,
        showCaptions, backgroundMusic: { attached: Boolean(bgMusicFile), name: bgMusicFile?.name ?? null, volume: musicVolume }
      },
      scenes: manifestScenes
    };
    const blob = new Blob([JSON.stringify(manifest, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${projectName.replace(/[^a-z0-9-_]+/gi, "-") || "lecture"}.manifest.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    setNotice("Portable project manifest downloaded. Temporary media URLs and local file paths are excluded.");
  }

  function downloadMediaCredits() {
    const unique = new Map<string, { creator: string; provider: string; license: string; sourceUrl: string; licenseUrl: string; authorUrl: string }>();
    for (const scene of scenes) {
      if (!scene.assetUrl && !scene.assetSourceUrl) continue;
      const entry = {
        creator: scene.assetAuthor || "Creator not listed",
        provider: scene.assetProvider || "Not recorded",
        license: scene.assetLicense || "Check source license",
        sourceUrl: scene.assetSourceUrl || "Not recorded",
        licenseUrl: scene.assetLicenseUrl || "",
        authorUrl: scene.assetAuthorUrl || ""
      };
      const key = entry.sourceUrl !== "Not recorded" ? entry.sourceUrl : [entry.provider, entry.creator, entry.license].join("|");
      if (!unique.has(key)) unique.set(key, entry);
    }
    const lines = ["MEDIA CREDITS", projectName.trim(), ""];
    let index = 0;
    for (const item of unique.values()) {
      index += 1;
      lines.push(`${index}. ${item.creator}`, `   Provider: ${item.provider}`, `   License: ${item.license}`, `   Source: ${item.sourceUrl}`);
      if (item.licenseUrl) lines.push(`   License URL: ${item.licenseUrl}`);
      if (item.authorUrl) lines.push(`   Creator URL: ${item.authorUrl}`);
      lines.push("");
    }
    const text = unique.size ? lines.join("\n").trimEnd() + "\n" : "No external media attribution is recorded for this project.\n";
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${projectName.replace(/[^a-z0-9-_]+/gi, "-") || "lecture"}-media-credits.txt`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    setNotice("Media credits downloaded.");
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

  async function downloadProject() {
    try {
      const mediaItems = await listProjectMedia(currentProjectId);
      const totalMediaBytes = mediaItems.reduce((total, item) => total + item.file.size, 0);
      if (totalMediaBytes > 100 * 1024 * 1024) {
        throw new Error("This project contains more than 100 MB of local media. Remove or export some media separately before creating a portable backup.");
      }
      const media = await Promise.all(mediaItems.map(async ({ record, file }) => {
        const bytes = new Uint8Array(await file.arrayBuffer());
        let binary = "";
        const chunkSize = 0x8000;
        for (let offset = 0; offset < bytes.length; offset += chunkSize) {
          binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
        }
        return {
          kind: record.kind,
          sceneId: record.sceneId,
          name: record.name,
          type: record.type,
          lastModified: record.lastModified,
          dataBase64: btoa(binary)
        };
      }));
      const payload = {
        app: "Lecture Video Studio",
        schemaVersion: 2,
        name: projectName,
        aspectRatio,
        quality: exportQuality,
        showCaptions,
        musicVolume,
        mode: "assisted",
        scenes: sanitizeScenesForStorage(scenes),
        media,
        exportedAt: new Date().toISOString()
      };
      const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${projectName.replace(/[^a-z0-9-_]+/gi, "-") || "lecture-project"}.lecture.json`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
      setNotice(`Portable project backup downloaded with ${media.length} media file(s).`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not create a portable project backup.");
    }
  }

  function importProject(file?: File) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      void (async () => {
        let importedProjectId = "";
        try {
          const data = JSON.parse(String(reader.result || ""));
          if (![1, 2].includes(data?.schemaVersion) || !Array.isArray(data?.scenes) || data.scenes.length < 1 || data.scenes.length > 120) {
            throw new Error("Invalid project backup. Expected schema version 1 or 2 and between 1 and 120 scenes.");
          }
          const ids = new Set<number>();
          const importedScenes = data.scenes.map((raw: unknown) => {
            if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("The backup contains an invalid scene.");
            const scene = raw as Scene;
            if (!Number.isSafeInteger(scene.id) || ids.has(scene.id)) throw new Error("The backup contains a missing or duplicate scene ID.");
            ids.add(scene.id);
            if (typeof scene.title !== "string" || !scene.title.trim() ||
                typeof scene.description !== "string" || typeof scene.visualText !== "string" ||
                !/^\\d{1,4}:\\d{2}$/.test(scene.duration) || Number(scene.duration.split(":")[1]) > 59) {
              throw new Error("The backup contains an invalid scene title, narration, visual text, or duration.");
            }
            return scene.assetUrl?.startsWith("blob:") ? { ...scene, assetUrl: undefined } : scene;
          });
          validateImportedEditorScenes(importedScenes);
          const validatedScenes = applyEditorSceneTransaction(scenes, importedScenes, { preserveAudioOnNarrationChange: true });
          const mediaEntries = data.schemaVersion === 2 ? data.media : [];
          if (!Array.isArray(mediaEntries) || mediaEntries.length > 300) throw new Error("The backup contains an invalid media manifest.");
          const decodedMedia: Array<{ kind: "music" | "scene-media" | "scene-audio"; sceneId?: number; file: File }> = [];
          let totalBytes = 0;
          for (const entry of mediaEntries) {
            if (!entry || !["music", "scene-media", "scene-audio"].includes(entry.kind) ||
                typeof entry.name !== "string" || typeof entry.type !== "string" ||
                typeof entry.dataBase64 !== "string" || entry.dataBase64.length > 140 * 1024 * 1024 ||
                (entry.kind !== "music" && (!Number.isSafeInteger(entry.sceneId) || !ids.has(entry.sceneId)))) {
              throw new Error("The backup contains an invalid media entry.");
            }
            const binary = atob(entry.dataBase64);
            totalBytes += binary.length;
            if (totalBytes > 100 * 1024 * 1024) throw new Error("The backup exceeds the 100 MB media import limit.");
            const bytes = new Uint8Array(binary.length);
            for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
            const fileName = entry.name.slice(0, 300) || "restored-media";
            const mediaFile = new File([bytes], fileName, {
              type: entry.type.slice(0, 200) || "application/octet-stream",
              lastModified: Number.isFinite(entry.lastModified) ? entry.lastModified : Date.now()
            });
            decodedMedia.push({ kind: entry.kind, sceneId: entry.sceneId, file: mediaFile });
          }
          importedProjectId = `import-${crypto.randomUUID()}`;
          const importedName = typeof data.name === "string" && data.name.trim()
            ? data.name.trim().slice(0, 200)
            : file.name.replace(/\\.lecture\\.json$/i, "").slice(0, 200);
          for (const item of decodedMedia) {
            await saveProjectMedia(importedProjectId, item.kind, item.file, item.sceneId);
          }
          const restoredMedia: Record<number, File> = {};
          const restoredAudio: Record<number, File> = {};
          let restoredMusic: File | undefined;
          const scenesWithMedia = validatedScenes.map((scene) => {
            const mediaItem = decodedMedia.find((item) => item.kind === "scene-media" && item.sceneId === scene.id);
            const audioItem = decodedMedia.find((item) => item.kind === "scene-audio" && item.sceneId === scene.id);
            if (mediaItem) {
              restoredMedia[scene.id] = mediaItem.file;
            }
            if (audioItem) {
              restoredAudio[scene.id] = audioItem.file;
            }
            return {
              ...scene,
              ...(mediaItem && mediaItem.file.name === scene.assetName ? { assetUrl: URL.createObjectURL(mediaItem.file), assetName: mediaItem.file.name } : {}),
              ...(audioItem && audioItem.file.name === scene.ttsAudioFileName ? { ttsAudioUrl: URL.createObjectURL(audioItem.file), ttsAudioFileName: audioItem.file.name } : {})
            };
          });
          restoredMusic = decodedMedia.find((item) => item.kind === "music")?.file;
          setCurrentProjectId(importedProjectId);
          setScenes(scenesWithMedia);
          setLocalMediaFiles(restoredMedia);
          setLocalAudioFiles(restoredAudio);
          setBgMusicFile(restoredMusic);
          setProjectName(importedName || "Imported educational video");
          if (["16:9", "9:16", "1:1"].includes(data.aspectRatio)) setAspectRatio(data.aspectRatio);
          if (typeof data.showCaptions === "boolean") setShowCaptions(data.showCaptions);
          if (typeof data.musicVolume === "number" && Number.isFinite(data.musicVolume)) setMusicVolume(Math.max(0, Math.min(0.8, data.musicVolume)));
          if (data.quality === "1080p" || data.quality === "720p") setExportQuality(data.quality);
          setActiveScene(scenesWithMedia[0].id);
          setHistory([]);
          setFuture([]);
          setNotice(`Project imported with ${decodedMedia.length} media file(s). The previous project remains intact.`);
        } catch (error) {
          if (importedProjectId) await clearProjectMedia(importedProjectId).catch(() => undefined);
          setNotice(error instanceof Error ? error.message : "Could not import this project file.");
        }
      })();
    };
    reader.readAsText(file);
  }
  async function runQualityReview() {
    if (qualityBusy) return;
    setQualityBusy(true);
    setQualityReport(null);
    try {
      const response = await fetch("/api/video/quality", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scenes: scenes.map((scene) => ({
            id: String(scene.id),
            title: scene.title,
            subtitle: scene.visualText,
            bullets: sceneBullets(scene),
            narration: scene.description,
            durationInFrames: durationSeconds(scene.duration) * 30,
            visualKind: scene.kind === "title" ? "title" : scene.kind === "caption" ? "quote" : scene.kind === "diagram" || scene.kind === "image" || scene.kind === "video" ? "process" : "concept",
            layout: scene.layout,
            diagramType: scene.diagramType,
            diagram: scene.diagram,
            cues: scene.cues,
            grammarVisual: scene.grammarVisual,
            background: scene.background,
            themeId: scene.themeId,
            accent: scene.accentColor,
            layers: normalizeSceneLayers(scene.layers),
            captions: scene.captions,
            mediaSrc: scene.assetUrl
          }))
        })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Quality review failed.");
      setQualityReport(result.report);
      setNotice(`Quality review complete: score ${result.report.score}/100.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Quality review failed.");
    } finally {
      setQualityBusy(false);
    }
  }

  async function exportVideo() {
    if (isExporting) {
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

    // Always validate the exact current scene snapshot before starting a render.
    // A previous manual review may be stale after subsequent edits.
    try {
      const preflightResponse = await fetch("/api/video/quality", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scenes: scenes.map((scene) => ({
            id: String(scene.id),
            title: scene.title,
            subtitle: scene.visualText,
            bullets: sceneBullets(scene),
            narration: scene.description,
            durationInFrames: durationSeconds(scene.duration) * 30,
            visualKind: scene.kind === "title" ? "title" : scene.kind === "caption" ? "quote" : scene.kind === "diagram" || scene.kind === "image" || scene.kind === "video" ? "process" : "concept",
            layout: scene.layout,
            diagramType: scene.diagramType,
            diagram: scene.diagram,
            cues: scene.cues,
            grammarVisual: scene.grammarVisual,
            background: scene.background,
            themeId: scene.themeId,
            accent: scene.accentColor,
            layers: normalizeSceneLayers(scene.layers),
            captions: scene.captions,
            mediaSrc: scene.assetUrl
          }))
        })
      });
      const preflight = await preflightResponse.json();
      if (!preflightResponse.ok) throw new Error(preflight.error || "Educational quality validation failed.");
      setQualityReport(preflight.report);
      if (preflight.report.errorCount > 0) {
        setNotice(`Export blocked: fix the ${preflight.report.errorCount} critical quality error(s) before rendering.`);
        return;
      }
    } catch (error) {
      setNotice(error instanceof Error ? `Export paused: ${error.message}` : "Export paused because the quality check failed.");
      return;
    }

    setShowExportModal(false);
    setIsExporting(true);
    setExportProgress(1);
    setNotice("Uploading project and starting Remotion + FFmpeg render…");
    try {
      const portableScenes = sanitizeScenesForStorage(scenes);
      const form = new FormData();
      form.append("project", JSON.stringify({
        app: "Lecture Studio",
        schemaVersion: 1,
        name: projectName,
        mode: "assisted",
        aspectRatio,
        quality: exportQuality,
        showCaptions,
        musicVolume,
        scenes: portableScenes
      }));
      if (bgMusicFile) {
        form.append("project-music", bgMusicFile, bgMusicFile.name);
      }
      for (const [sceneId, file] of Object.entries(localMediaFiles)) {
        const scene = scenes.find((item) => item.id === Number(sceneId));
        if (scene?.assetUrl?.startsWith("blob:") && scene.assetName === file.name) {
          form.append(`asset-${sceneId}`, file, file.name);
        }
      }
      for (const [sceneId, file] of Object.entries(localAudioFiles)) {
        const scene = scenes.find((item) => item.id === Number(sceneId));
        if (scene?.ttsAudioUrl?.startsWith("blob:") && scene.ttsAudioFileName === file.name) {
          form.append(`asset-audio-${sceneId}`, file, file.name);
        }
      }

      const started = await fetch("/api/video/render", { method: "POST", body: form });
      const initial = await started.json();
      if (!started.ok) throw new Error(initial.error || "The MP4 render could not be started.");
      setExportJobId(initial.id);

      while (true) {
        await new Promise(resolve => window.setTimeout(resolve, 1400));
        const statusResponse = await fetch(`/api/video/render/${initial.id}`, { cache: "no-store" });
        const status = await statusResponse.json();
        if (!statusResponse.ok) throw new Error(status.error || "Could not read render progress.");
        setExportProgress(Number(status.progress) || 0);
        setNotice(status.message || "Rendering MP4…");

        if (status.status === "completed") {
          const videoResponse = await fetch(status.downloadUrl);
          if (!videoResponse.ok) throw new Error("MP4 download failed.");
          const blob = await videoResponse.blob();
          const url = URL.createObjectURL(blob);
          const anchor = document.createElement("a");
          anchor.href = url;
          anchor.download = `${projectName.replace(/[^a-z0-9-_]+/gi, "-") || "lecture-video"}.mp4`;
          document.body.appendChild(anchor);
          anchor.click();
          anchor.remove();
          window.setTimeout(() => URL.revokeObjectURL(url), 30000);
          setNotice("MP4 exported successfully!");
          break;
        }
        if (status.status === "failed" || status.status === "cancelled") {
          throw new Error(status.error || status.message || "The video render did not complete.");
        }
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Video export failed.");
    } finally {
      setIsExporting(false);
      setExportProgress(0);
      setExportJobId("");
    }
  }

  function applyGeneratedStoryboard(generated: GeneratedScene[]) {
    if (!window.confirm("Replace the current scene sequence with the AI-generated storyboard? You can undo afterward.")) return;
    const firstId = Math.max(Date.now(), ...scenes.map(scene => scene.id + 1));
    const next: Scene[] = generated.map((scene, index) => ({ ...scene, id: scene.id ?? firstId + index }));
    commit(next);
    setActiveScene(next[0].id);
    setPlaying(false);
    setNotice(`Generated ${next.length} lecture scenes.`);
  }

  function applyAutoProducedProject(payload: { projectName: string; scenes: GeneratedScene[]; provider?: string; warnings?: string[] }) {
    const firstId = Math.max(Date.now(), ...scenes.map(scene => scene.id + 1));
    const next: Scene[] = payload.scenes.map((scene, index) => ({ ...scene, id: scene.id ?? firstId + index }));
    commit(next);
    setProjectName(payload.projectName);
    setActiveScene(next[0].id);
    setPlaying(false);
    const warn = payload.warnings?.[0] ? ` (${payload.warnings[0]})` : "";
    setNotice(`Full video "${payload.projectName}" produced via ${payload.provider || "AI"} with ${next.length} synced scenes!${warn}`);
  }

  async function fillMissingMedia(kind: "image" | "video") {
    const pending = scenes
      .filter(scene => !scene.assetUrl && [scene.title, scene.description, scene.visualText].some(value => value.trim().length > 3))
      .slice(0, 25);
    if (!pending.length) {
      setNotice("No scenes are missing media or have enough descriptive text for a safe search.");
      return;
    }

    setBatchMediaBusy(true);
    setBatchMediaProgress("0/" + pending.length);
    const nextScenes = [...scenes];
    const usedUrls = new Set(scenes.flatMap(scene => scene.assetUrl ? [scene.assetUrl] : []));
    let attached = 0;
    let skipped = 0;
    let generatedImages = 0;
    let imageFallbackUnavailable = false;
    try {
      for (let index = 0; index < pending.length; index += 1) {
        const scene = pending[index];
        if (!scene) continue;
        const query = buildSceneSearchQuery(scene.title, scene.description, scene.visualText);
        try {
          const response = await fetch(`/api/media/search?q=${encodeURIComponent(query.slice(0, 100))}&ratio=${encodeURIComponent(aspectRatio)}`);
          const payload = await response.json() as { results?: FreeMediaAsset[]; error?: string };
          if (!response.ok) throw new Error(payload.error || "Media search failed.");
          const candidates = (payload.results ?? []).filter(asset => asset.kind === kind && !usedUrls.has(asset.mediaUrl));
          const ranked = rankMediaForQuery(query, candidates, aspectRatio);
          const best = ranked.find(asset => asset.matchScore >= 21 && asset.matchLabel !== "Provider order");
          if (!best) {
            // Generate an educational image when stock search has no suitable match.
            // Respect the image endpoint's per-connection hourly generation limit.
            if (kind === "image" && generatedImages < 12 && !imageFallbackUnavailable) {
              const imageResponse = await fetch("/api/media/generate-image", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ prompt: `Educational illustration: ${query}`.slice(0, 1200), aspectRatio })
              });
              if (!imageResponse.ok) {
                imageFallbackUnavailable = true;
                const errorPayload = await imageResponse.json().catch(() => null);
                throw new Error(errorPayload?.error || "AI image fallback failed.");
              }
              const generatedImageId = imageResponse.headers.get("X-Generated-Image-Id");
              const generatedImageUrl = imageResponse.headers.get("X-Generated-Image-Url");
              if (!generatedImageId || !generatedImageUrl) throw new Error("AI image service returned no reusable image reference.");
              const sceneIndex = nextScenes.findIndex(item => item.id === scene.id);
              if (sceneIndex >= 0) {
                nextScenes[sceneIndex] = {
                  ...nextScenes[sceneIndex],
                  kind: "image",
                  layout: nextScenes[sceneIndex].layout ?? "split-media",
                  generatedImageId,
                  assetName: `${scene.title} (AI)`,
                  assetUrl: generatedImageUrl,
                  assetSourceUrl: "https://developers.cloudflare.com/workers-ai/",
                  assetProvider: "Cloudflare Workers AI",
                  assetLicense: "AI-generated; review Cloudflare terms",
                  assetAuthor: "Cloudflare Workers AI",
                  mediaQuery: query
                };
                generatedImages += 1;
                attached += 1;
              } else {
                skipped += 1;
              }
            } else {
              skipped += 1;
            }
          } else {
            usedUrls.add(best.mediaUrl);
            const sceneIndex = nextScenes.findIndex(item => item.id === scene.id);
            if (sceneIndex >= 0) {
              nextScenes[sceneIndex] = {
                ...nextScenes[sceneIndex],
                kind,
                layout: nextScenes[sceneIndex].layout ?? "split-media",
                generatedImageId: undefined,
                assetName: best.title,
                assetUrl: best.mediaUrl,
                assetSourceUrl: best.sourceUrl,
                assetProvider: best.provider,
                assetLicense: best.license,
                assetLicenseUrl: best.licenseUrl,
                assetAuthor: best.author,
                mediaQuery: query
              };
              attached += 1;
            } else {
              skipped += 1;
            }
          }
        } catch {
          skipped += 1;
        }
        setBatchMediaProgress(`${index + 1}/${pending.length}`);
      }
      if (attached) commit(nextScenes);
      const remaining = scenes.filter(scene => !scene.assetUrl && !nextScenes.some(updated => updated.id === scene.id && updated.assetUrl)).length;
      const limitNote = remaining > 0 && pending.length === 25 ? ` The batch limit is 25 scenes; run it again for the remaining ${remaining}.` : "";
      const generatedNote = generatedImages ? ` Generated ${generatedImages} AI illustration(s) where stock media had no suitable match.` : "";
      const fallbackNote = imageFallbackUnavailable ? " AI image generation was unavailable or rate-limited; later unmatched scenes were skipped." : "";
      setNotice(`Batch media search finished: attached suitable ${kind === "image" ? "images" : "video clips"} to ${attached} scene(s); ${skipped} scene(s) had no sufficiently relevant result.${generatedNote}${fallbackNote}${limitNote} Review source licenses before publishing.`);
    } finally {
      setBatchMediaBusy(false);
      setBatchMediaProgress("");
    }
  }

  function attachStockAsset(asset: FreeMediaAsset) {
    if (!selected) return;
    // Keep the prior local file available to undo; export/restore checks the active asset identity.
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
      assetAuthor: asset.author,
      assetAuthorUrl: asset.authorUrl
    });
    setShowMediaLibrary(false);
    setNotice(`${asset.provider} media attached to "${selected.title}".`);
  }

  function chooseTool(label: string) {
    setActiveTool(label);
    if (label === "Templates") setShowTemplatesModal(true);
    if (label === "Media") mediaRef.current?.click();
    if (label === "Audio") audioRef.current?.click();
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
  const activeTheme = selected?.themeId ? getLessonTheme(selected.themeId) : undefined;
  const accent = selected?.accentColor || activeTheme?.accent || "#82aaff";
  const diagramPalette = activeTheme?.diagramPalette ?? [accent];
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
          <InterfaceLanguageToggle />
          <button className="icon-button" aria-label="Undo" title="Undo" onClick={undo} disabled={!history.length}><Undo2 size={17} /></button>
          <button className="icon-button" aria-label="Redo" title="Redo" onClick={redo} disabled={!future.length}><Redo2 size={17} /></button>
          <button className="icon-button" aria-label="Help" title="Help" onClick={() => setNotice("Upload lectures or paste a script on the left, apply Canva templates, sync voices, and export MP4.")}><CircleHelp size={17} /></button>
          <button className="beautifier-launch" onClick={() => setShowProjectsModal(true)}><FolderKanban size={15}/> {t("projects")}</button>
          <button className="beautifier-launch director-launch" onClick={() => setShowDirectorModal(true)}><Sparkles size={15}/> {t("aiDirector")}</button>
          <button className="beautifier-launch" onClick={() => setShowAssistantModal(true)}><MessageSquarePlus size={15}/> {t("aiAssistant")}</button>
          <button className="beautifier-launch" onClick={() => setShowBridgeModal(true)}><Bot size={15}/> ChatGPT Bridge</button>
          <button className="beautifier-launch" onClick={() => setShowBeautifier(true)}><BookOpenText size={15}/> Lecture Beautifier</button>
          <button className="beautifier-launch settings-launch" onClick={() => setShowSettingsModal(true)} title="Open all studio settings"><Settings2 size={15}/> Settings</button>
           <button className="icon-button" title="Open project backup" onClick={() => projectInputRef.current?.click()}><FolderOpen size={16}/></button>
          <button className="share-button" onClick={() => isExporting ? void exportVideo() : setShowExportModal(true)}>
            <Share2 size={14} /> {isExporting ? `Cancel (${exportProgress}%)` : "Export & Publish"}
          </button>
        </div>
      </header>

      <StudioWorkspaceNav
        activeWorkspace={activeWorkspace}
        menuOpen={workspaceMenuOpen}
        onToggleMenu={() => setWorkspaceMenuOpen(value => !value)}
        onSelect={(workspace) => {
          setActiveWorkspace(workspace);
          if (workspace === "edit") { setShowMediaLibrary(false); setShowTemplatesModal(false); setShowExportModal(false); }
          if (workspace === "media") setShowMediaLibrary(true);
          if (workspace === "motion") setShowTemplatesModal(true);
          if (workspace === "audio") audioRef.current?.click();
          if (workspace === "deliver") setShowExportModal(true);
        }}
        onNewScene={() => { addScene("text"); setActiveWorkspace("edit"); }}
        onOpen={() => setShowProjectsModal(true)}
        onSave={() => setNotice("Your project is saved automatically in this browser.")}
        onSettings={() => setShowSettingsModal(true)}
        onExport={() => setShowExportModal(true)}
        onToggleLibrary={() => setShowMediaLibrary(true)}
        onToggleInspector={() => setShowSettingsModal(true)}
      />

      {showBeautifier ? <LectureBeautifierWorkspace onBack={() => setShowBeautifier(false)} /> : <>
      <div className="workspace">
        <aside className="left-panel">
          <DocumentReader onCreateStoryboard={applyGeneratedStoryboard} onAutoProduceProject={applyAutoProducedProject} />
          <div className="panel-heading"><span>CANVA STUDIO TOOLS</span><MoreHorizontal size={17} /></div>
          <button className="nav-item selected" onClick={() => setShowTemplatesModal(true)}><LayoutTemplate size={17} /> {t("sceneTemplates")}</button>
          <button className="nav-item" onClick={() => mediaRef.current?.click()}><FolderOpen size={17} /> {t("importMedia")}</button>
          <button className="nav-item" onClick={() => setShowMediaLibrary(true)}><Library size={17} /> {t("stockLibrary")}</button>
          <button className="nav-item" onClick={() => void voiceAllScenes(false)} disabled={ttsBusy}><Volume2 size={17} /> {ttsBusy ? t("generatingVoices") : t("voiceAllScenes")}</button>
          <div className="panel-separator" />
          <div className="panel-heading"><span>SCENE SEQUENCE ({scenes.length})</span><button className="tiny-icon" onClick={() => addScene("text")} aria-label="Add scene"><Plus size={16} /></button></div>
          <div className="scene-list">
            {scenes.map((scene, index) => (
              <button key={scene.id} draggable onDragStart={(event) => { event.dataTransfer.setData("text/plain", String(scene.id)); event.dataTransfer.effectAllowed = "move"; }} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); reorderScene(Number(event.dataTransfer.getData("text/plain")), scene.id); }} className={activeScene === scene.id ? "scene-card active" : "scene-card"} onClick={() => setActiveScene(scene.id)}>
                <div className="scene-thumb">
                  <span className="scene-number">{String(index + 1).padStart(2, "0")}</span>
                  {scene.assetUrl && scene.kind !== "video" && scene.kind !== "audio" ? (
                    <img src={scene.assetUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: 6 }} />
                  ) : scene.kind === "diagram" ? <Grid2X2 size={21} /> : scene.kind === "image" ? <FileImage size={21} /> : scene.kind === "audio" ? <FileAudio size={21} /> : scene.kind === "title" || scene.kind === "text" ? <Type size={21} /> : <Captions size={21} />}
                </div>
                <div className="scene-meta"><strong>{scene.title}</strong><span>{scene.duration} · {scene.layout || scene.kind}{scene.ttsAudioId || scene.ttsAudioUrl ? " · voiced" : ""}</span></div>
                <GripVertical size={15} className="scene-more" aria-hidden="true" />
              </button>
            ))}
          </div>
          <button className="add-scene" onClick={() => addScene("text")}><Plus size={16} /> Add scene</button>
          <div className="left-bottom"><div className="storage-label"><span>WORKSPACE</span><span>{aspectRatio}</span></div><div className="storage-track"><i /></div><span className="muted-small">Auto-saved in browser · export MP4 anytime.</span></div>
        </aside>

        <section className="center-panel">
          <div className="canvas-toolbar">
            <div className="breadcrumb"><span>Scenes</span><ChevronRight size={14} /><strong>{selected?.title}</strong></div>
            <div className="canvas-tools">
              <label className="caption-toggle"><input type="checkbox" checked={showCaptions} onChange={(e) => setShowCaptions(e.target.checked)} /> Captions</label>
              <select className="ratio-select" aria-label="Aspect ratio" value={aspectRatio} onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}>
                <option value="16:9">16:9 YouTube</option>
                <option value="9:16">9:16 Reels / Shorts</option>
                <option value="1:1">1:1 Square</option>
              </select>
              <button className="icon-button small" onClick={() => setZoom(Math.max(40, zoom - 5))} aria-label="Zoom out"><ZoomOut size={15} /></button><span className="zoom-value">{zoom}%</span>
              <button className="icon-button small" onClick={() => setZoom(Math.min(100, zoom + 5))} aria-label="Zoom in"><ZoomIn size={15} /></button>
            </div>
          </div>
          <div className="canvas-stage">
            <div key={`${selected?.id}-${transitionKey}`} dir={selectedRtl ? "rtl" : "ltr"} className={`${canvasClass} canvas-${selected?.background ?? "navy"} transition-${selected?.transition ?? "fade"}`} style={{ transform: `scale(${zoom / 68})`, textAlign: selected?.textAlign === "center" ? "center" : undefined, ...(activeTheme ? { background: activeTheme.background, color: activeTheme.foreground } : {}) }}>
              {selected?.assetUrl && selected.kind !== "video" && selected.kind !== "audio" && resolvedLayout !== "split-media" && (
                <img src={selected.assetUrl} alt={selected.assetName || "Scene visual"} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: selected.mediaFit || "cover" }} />
              )}
              {selected?.assetUrl && selected.kind === "video" && resolvedLayout !== "split-media" && (
                <video src={selected.assetUrl} muted loop autoPlay playsInline style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: selected.mediaFit || "cover" }} />
              )}
              {selected?.assetUrl && selected.kind !== "audio" && resolvedLayout !== "split-media" && (
                <div style={{ position: "absolute", inset: 0, background: `linear-gradient(180deg, rgba(10,18,35,${overlayAlpha}) 0%, rgba(10,18,35,${Math.min(0.9, overlayAlpha + 0.2)}) 100%)` }} />
              )}
              <div className="canvas-glow" />

              {resolvedLayout === "split-media" && selected?.assetUrl && selected.kind !== "audio" ? (
                <div className="canvas-split-grid">
                  <div className="canvas-split-copy">
                    <div className="eyebrow" style={{ color: accent }}><span style={{ background: accent }} /> LECTURE STUDIO · {String(activeIndex + 1).padStart(2, "0")}</div>
                    <h1 className={`fs-${selected?.fontScale || "md"}`}>{selected?.visualText || selected?.title}</h1>
                    <ul className="canvas-bullets">
                      {selectedBullets.slice(0, 3).map((b, i) => (
                        <li key={i} className={playing && i === liveActiveStep ? "active-step" : ""} style={playing && i === liveActiveStep ? { borderColor: accent } : undefined}>
                          <b style={{ color: accent }}>●</b> {b}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="canvas-split-media" style={{ borderColor: accent }}>
                    {selected.kind === "video" ? <video src={selected.assetUrl} muted loop autoPlay playsInline /> : <img src={selected.assetUrl} alt={selected.assetName || ""} />}
                  </div>
                </div>
              ) : (
                <div className={`canvas-content ${resolvedLayout === "quote-spotlight" ? "quote-mode" : ""}`}>
                  <div className="eyebrow" style={{ color: accent }}><span style={{ background: accent }} /> LECTURE STUDIO · {String(activeIndex + 1).padStart(2, "0")}{selected?.kind === "diagram" ? ` · ${(selected.diagramType || "flowchart").toUpperCase()}` : ""}</div>
                  <h1 className={`fs-${selected?.fontScale || "md"}`}>{selected?.visualText || selected?.title}</h1>
                  {selected?.grammarVisual ? (
                    <div className="canvas-grammar-preview">
                      <strong>{selected.grammarVisual.stage.replace(/-/g, " ").toUpperCase()}</strong>
                      {selectedBullets.slice(0, 4).map((line, i) => <div key={i}><span>{line}</span>{selected.grammarVisual?.translations[i] ? <small dir="rtl">{selected.grammarVisual.translations[i]}</small> : null}</div>)}
                      {selected.grammarVisual.answer ? <div className="canvas-grammar-answer"><b>Practice answer</b><span>{selected.grammarVisual.answer.english}</span><small dir="rtl">{selected.grammarVisual.answer.arabic}</small></div> : null}
                    </div>
                  ) : resolvedLayout === "diagram-visual" || selected?.kind === "diagram" ? (
                    <div className="canvas-diagram-content">
                    <div className="canvas-diagram-grid">
                      {(selected?.diagram?.nodes?.length ? selected.diagram.nodes.map((node) => node.label) : selectedBullets.slice(0, 3)).slice(0, 6).map((b, i) => (
                        <div key={selected?.diagram?.nodes?.[i]?.id ?? i} className={`canvas-diagram-box ${playing && i === liveActiveStep ? "active-step" : ""}`} style={{ borderColor: diagramPalette[i % diagramPalette.length] }}><b style={{ color: diagramPalette[i % diagramPalette.length] }}>{i + 1}</b><span>{b}</span></div>
                      ))}
                    </div>
                    {selected?.diagram?.edges?.length ? (
                      <div className="canvas-diagram-relations">
                        {selected.diagram.edges.slice(0, 10).map((edge, i) => (
                          <div key={`${edge.from}-${edge.to}-${i}`}>
                            <strong>{selected.diagram?.nodes.find((node) => node.id === edge.from)?.label ?? edge.from}</strong>
                            <span> → </span>
                            <strong>{selected.diagram?.nodes.find((node) => node.id === edge.to)?.label ?? edge.to}</strong>
                            {edge.label ? <small> · {edge.label}</small> : null}
                          </div>
                        ))}
                      </div>
                    ) : null}
                    </div>
                  ) : resolvedLayout === "recap-checklist" ? (
                    <div className="canvas-checklist">
                      {selectedBullets.slice(0, 3).map((b, i) => (
                        <div key={i} className={`canvas-check-item ${playing && i === liveActiveStep ? "active-step" : ""}`} style={playing && i === liveActiveStep ? { borderColor: accent } : undefined}><span style={{ background: accent }}>✓</span>{b}</div>
                      ))}
                    </div>
                  ) : (
                    <p>{selected?.description}</p>
                  )}
                  {activeCaptionText && (
                    <div className="canvas-caption-preview">{activeCaptionText}</div>
                  )}
                  <div className="canvas-bottom"><span>LECTURE VIDEO STUDIO</span><span>{selected?.ttsAudioUrl ? "VOICE SYNCED" : "VISUAL PREVIEW"}</span></div>
                </div>
              )}
              {resolvedLayout === "split-media" && selected?.assetUrl && activeCaptionText && (
                <div className="canvas-caption-split">{activeCaptionText}</div>
              )}
              {normalizeSceneLayers(selected?.layers).sort((a, b) => a.zIndex - b.zIndex).map((layer) => (
                <div
                  key={layer.id}
                  role="group"
                  aria-label={"Editable " + layer.kind + " layer: " + layer.text.slice(0, 80)}
                  tabIndex={0}
                  title="Drag to move. Use arrow keys to nudge; hold Shift for larger steps."
                  onPointerDown={(event) => {
                    if (event.button !== 0) return;
                    const canvas = event.currentTarget.parentElement;
                    if (!canvas) return;
                    const rect = canvas.getBoundingClientRect();
                    layerDragRef.current = { id: layer.id, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, originX: layer.x, originY: layer.y, width: rect.width, height: rect.height };
                    event.currentTarget.setPointerCapture(event.pointerId);
                    event.currentTarget.style.cursor = "grabbing";
                    event.preventDefault();
                  }}
                  onPointerMove={(event) => {
                    const drag = layerDragRef.current;
                    if (!drag || drag.id !== layer.id || drag.pointerId !== event.pointerId || !selected) return;
                    const dx = ((event.clientX - drag.startX) / Math.max(1, drag.width)) * 100;
                    const dy = ((event.clientY - drag.startY) / Math.max(1, drag.height)) * 100;
                    const nextX = Math.max(0, Math.min(100 - layer.width, drag.originX + dx));
                    const nextY = Math.max(0, Math.min(100 - layer.height, drag.originY + dy));
                    const layers = normalizeSceneLayers(selected.layers).map((item) => item.id === layer.id ? { ...item, x: nextX, y: nextY } : item);
                    updateSelected({ layers });
                  }}
                  onPointerUp={(event) => {
                    if (layerDragRef.current?.id === layer.id && layerDragRef.current.pointerId === event.pointerId) layerDragRef.current = null;
                    event.currentTarget.style.cursor = "grab";
                  }}
                  onPointerCancel={() => { layerDragRef.current = null; }}
                  onKeyDown={(event) => {
                    const delta = event.shiftKey ? 5 : 1;
                    const changes: Partial<SceneVisualLayer> = {};
                    if (event.key === "ArrowLeft") changes.x = Math.max(0, layer.x - delta);
                    else if (event.key === "ArrowRight") changes.x = Math.min(100 - layer.width, layer.x + delta);
                    else if (event.key === "ArrowUp") changes.y = Math.max(0, layer.y - delta);
                    else if (event.key === "ArrowDown") changes.y = Math.min(100 - layer.height, layer.y + delta);
                    else return;
                    event.preventDefault();
                    const layers = normalizeSceneLayers(selected?.layers).map((item) => item.id === layer.id ? { ...item, ...changes } : item);
                    updateSelected({ layers });
                  }}
                  style={{ position: "absolute", left: layer.x + "%", top: layer.y + "%", width: layer.width + "%", minHeight: layer.height + "%", boxSizing: "border-box", display: "flex", alignItems: "center", justifyContent: layer.align === "left" ? "flex-start" : layer.align === "right" ? "flex-end" : "center", zIndex: 5 + layer.zIndex, transform: "rotate(" + layer.rotation + "deg)", opacity: layer.opacity, color: layer.color, background: layer.kind === "callout" ? layer.backgroundColor : "transparent", fontSize: layer.fontSize, fontWeight: layer.kind === "callout" ? 800 : 650, textAlign: layer.align, padding: "1.1% 1.4%", borderRadius: layer.kind === "callout" ? 18 : 8, overflowWrap: "anywhere", whiteSpace: "pre-wrap", cursor: "grab", touchAction: "none", outline: "none" }}
                >{layer.text}</div>
              ))}
              <div className="canvas-shape shape-one" /><div className="canvas-shape shape-two" />
            </div>
          </div>
          <div className="playback-bar">
            <div className="playback-left">
              <button className="play-button" onClick={() => void playSyncedFullLesson()} disabled={ttsBusy} aria-label={playing ? "Pause preview" : "Play synced preview"}>
                {ttsBusy ? <LoaderCircle size={13} className="reader-spin" /> : playing ? <Square size={13} fill="currentColor" /> : <Play size={14} fill="currentColor" />}
              </button>
              <span className="timecode">{playing ? "PLAYING SYNCED" : "READY"} <i>·</i> {formatDuration(elapsedBeforeSelected + sceneElapsedSec)} <i>/</i> {duration}</span>
            </div>
            <div className="playback-track"><span style={{ width: `${playbackPercent}%` }} /></div>
            <button className="icon-button small" aria-label="Play or generate scene voice" title="Play or generate scene voice" onClick={() => void playSingleSceneVoice()} disabled={ttsBusy}><Volume2 size={16} /></button>
          </div>
        </section>

        <aside className="right-panel">
          <div className="inspector-title"><div><span>PROPERTIES</span><strong>Canva Scene Editor</strong></div><Settings2 size={17} /></div>
          {selected && <>
            <div className="inspector-section">
              <div className="section-label">LAYOUT & STYLE</div>
              <label className="field-label">Scene title</label><input className="text-field" value={selected.title} onChange={(event) => updateSelected({ title: event.target.value })} />
              <label className="field-label">Canva layout</label>
              <select className="studio-select" value={resolvedLayout} onChange={(e) => updateSelected({ layout: e.target.value as SceneLayout })}>
                {CANVA_TEMPLATES.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <label className="field-label">Educational theme</label>
              <select className="studio-select" value={selected.themeId ?? ""} onChange={(event) => updateSelected({ themeId: event.target.value ? event.target.value as LessonThemeId : undefined })}>
                <option value="">Use template background</option>
                {LESSON_THEME_IDS.map((themeId) => <option key={themeId} value={themeId}>{getLessonTheme(themeId).label}</option>)}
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
                    <option value="comparison">Comparison (A vs B)</option>
                    <option value="timeline">Timeline (Sequential)</option>
                    <option value="cards">Concept Cards</option>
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
                    <option value="fade">Fade</option><option value="slide">Slide</option><option value="zoom">Zoom</option><option value="wipe">Wipe</option><option value="none">None</option>
                  </select>
                </label>
              </div>
              <label className="field-label">Accent color</label>
              <div className="swatch-row">
                {ACCENT_SWATCHES.map(hex => (
                  <button key={hex} type="button" className={accent === hex ? "swatch active" : "swatch"} style={{ background: hex }} onClick={() => updateSelected({ accentColor: hex })} aria-label={`Accent ${hex}`} />
                ))}
              </div>
              <label className="field-label">Duration (mm:ss)</label><div className="duration-field"><Clock3 size={15} /><input inputMode="numeric" placeholder="00:15" aria-label="Scene duration" value={selected.duration} onChange={(event) => { const value = event.target.value; if (/^\d{0,4}(:\d{0,2})?$/.test(value)) updateSelected({ duration: value }); }} onBlur={() => { if (!/^\d{1,4}:\d{2}$/.test(selected.duration) || Number(selected.duration.split(":")[1]) > 59) updateSelected({ duration: "00:15" }); else { const [m, s] = selected.duration.split(":").map(Number); updateSelected({ duration: formatDuration(m * 60 + s) }); } }} /></div>
            </div>

            <div className="inspector-section">
              <div className="section-label">CONTENT, MEDIA & VOICE</div>
              <label className="field-label">Headline / visual text</label><textarea dir={selectedRtl ? "rtl" : "ltr"} className="notes-field" rows={2} value={selected.visualText} onChange={(event) => updateSelected({ visualText: event.target.value })} />
              <label className="field-label">Key bullet points (one per line)</label><textarea dir={selectedRtl ? "rtl" : "ltr"} className="notes-field" rows={3} placeholder="Point 1&#10;Point 2&#10;Point 3" value={(selected.bullets ?? []).join("\n")} onChange={(e) => updateSelected({ bullets: e.target.value.split("\n").map(l => l.trim()).filter(Boolean) })} />
              <label className="field-label">Spoken narration script</label><textarea dir={selectedRtl ? "rtl" : "ltr"} className="notes-field" value={selected.description} onChange={(event) => updateSelected({ description: event.target.value, ttsAudioId: undefined, ttsAudioUrl: undefined, ttsVoice: undefined, ttsAudioFileName: undefined, audioDurationSec: undefined, captions: undefined })} rows={4} />
              <label className="field-label">Natural neural voice</label>
              <select className="studio-select" value={selected.narrationVoice ?? selectedVoice} onChange={(e) => updateSelected({ narrationVoice: e.target.value, ttsAudioId: undefined, ttsAudioUrl: undefined, ttsVoice: undefined, ttsAudioFileName: undefined, captions: undefined, audioDurationSec: undefined })}>
                {VOICE_OPTIONS.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
              </select>
              <div className="director-grid" style={{ gridTemplateColumns: "1fr 1fr", marginTop: 8 }}>
                <label>Speech speed
                  <select className="studio-select" value={selected.narrationRate ?? selectedRate} onChange={(e) => updateSelected({ narrationRate: e.target.value, ttsAudioId: undefined, ttsAudioUrl: undefined, ttsVoice: undefined, ttsAudioFileName: undefined, captions: undefined, audioDurationSec: undefined })}>
                    <option value="-20%">Very slow</option><option value="-10%">Slow</option><option value="+0%">Normal</option><option value="+10%">Fast</option><option value="+20%">Very fast</option>
                  </select>
                </label>
                <label>Voice pitch
                  <select className="studio-select" value={selected.narrationPitch ?? selectedPitch} onChange={(e) => updateSelected({ narrationPitch: e.target.value, ttsAudioId: undefined, ttsAudioUrl: undefined, ttsVoice: undefined, ttsAudioFileName: undefined, captions: undefined, audioDurationSec: undefined })}>
                    <option value="-10Hz">Lower</option><option value="-5Hz">Slightly lower</option><option value="+0Hz">Normal</option><option value="+5Hz">Slightly higher</option><option value="+10Hz">Higher</option>
                  </select>
                </label>
              </div>
              <div className="attached-asset"><AudioLines size={14} /><span>{selected.ttsAudioUrl ? `Generated: ${selected.ttsVoice ?? "voice"} · ${selected.audioDurationSec ?? "?"}s` : `Settings for this scene · ${(selected.narrationVoice ?? selectedVoice) === "auto" ? "Automatic voice" : (VOICE_OPTIONS.find(v => v.id === (selected.narrationVoice ?? selectedVoice))?.label ?? selected.narrationVoice)}`}</span></div>
              <div className="scene-action-grid" style={{ marginTop: 8 }}>
                <button onClick={() => void previewSelectedVoice()} disabled={voicePreviewBusy || ttsBusy}>{voicePreviewBusy ? <LoaderCircle size={14} className="reader-spin" /> : <Play size={14} />}Preview voice</button>
                <button onClick={() => void generateSceneVoice()} disabled={ttsBusy || !selected.description.trim()}>{ttsBusy ? <LoaderCircle size={14} className="reader-spin" /> : <Volume2 size={14} />}{selected.ttsAudioUrl ? "Regenerate voice" : "Generate voice"}</button>
                <button onClick={() => void playSingleSceneVoice()} disabled={ttsBusy || !selected.ttsAudioUrl && !selected.description.trim()}><Play size={14} />Listen</button>
                <button onClick={() => { commit(scenes.map(scene => ({ ...scene, narrationVoice: selected.narrationVoice ?? selectedVoice, narrationRate: selected.narrationRate ?? selectedRate, narrationPitch: selected.narrationPitch ?? selectedPitch }))); setNotice("Voice settings applied to all scenes. Existing recordings are preserved; use Regenerate all to apply the new settings to every scene."); }}><Check size={14} />Apply to all scenes</button>
                <button onClick={() => void voiceAllScenes(false)} disabled={ttsBusy}><AudioLines size={14} />Regenerate all</button>
                <button onClick={() => updateSelected({ ttsAudioId: undefined, ttsAudioUrl: undefined, ttsVoice: undefined, ttsAudioFileName: undefined, audioDurationSec: undefined, captions: undefined })} disabled={!selected.ttsAudioUrl && !selected.ttsAudioId}><X size={14} />Remove voice</button>
                <button onClick={() => setShowMediaLibrary(true)}><Library size={14} />Stock media</button>
                <button onClick={() => void generateAiImageForSelected()} disabled={aiImageBusy}>{aiImageBusy ? <LoaderCircle size={14} className="reader-spin" /> : <WandSparkles size={14} />}AI image</button>
              </div>
              {selected.assetUrl && selected.kind !== "audio" && (
                <label className="field-label">Overlay darkness ({Math.round(overlayAlpha * 100)}%)
                  <input type="range" min={10} max={85} value={Math.round(overlayAlpha * 100)} onChange={(e) => updateSelected({ overlayOpacity: Number(e.target.value) / 100 })} />
                </label>
              )}
              {selected.ttsVoice && <div className="attached-asset"><AudioLines size={14} /><span>Voice: {selected.ttsVoice} ({selected.audioDurationSec ?? "?"}s)</span></div>}
              {selected.assetName && <div className="attached-asset"><FileImage size={14} /><span>{selected.assetName}</span><button onClick={() => { if (selected.assetUrl?.startsWith("blob:")) URL.revokeObjectURL(selected.assetUrl); setLocalMediaFiles(current => { const next = { ...current }; delete next[selected.id]; return next; }); updateSelected({ assetName: undefined, assetUrl: undefined, generatedImageId: undefined, assetSourceUrl: undefined, assetProvider: undefined, assetLicense: undefined, assetLicenseUrl: undefined, assetAuthor: undefined, assetAuthorUrl: undefined }); }} aria-label="Remove attached file"><X size={14} /></button></div>}
            </div>

            <SceneLayerInspector layers={selected.layers} onChange={(layers) => updateSelected({ layers })} />

            <div className="inspector-section">
              <div className="section-label">{t("motionPlayback")}</div>
              <div className="director-grid" style={{ gridTemplateColumns: "1fr 1fr" }}>
                <label>{t("startScale")}
                  <input className="text-field" type="number" min="0.5" max="2" step="0.05" value={selected.motionKeyframes?.[0]?.scale ?? 1} onChange={(e) => {
                    const keys = selected.motionKeyframes ?? [{ at: 0, x: 0, y: 0, scale: 1, opacity: 1 }, { at: 1, x: 0, y: 0, scale: 1.07, opacity: 1 }];
                    updateSelected({ motionKeyframes: [{ ...keys[0], at: 0, scale: Math.max(0.5, Math.min(2, Number(e.target.value) || 1)) }, { ...keys[keys.length - 1], at: 1 }] });
                  }} />
                </label>
                <label>{t("endScale")}
                  <input className="text-field" type="number" min="0.5" max="2" step="0.05" value={selected.motionKeyframes?.at(-1)?.scale ?? 1.07} onChange={(e) => {
                    const keys = selected.motionKeyframes ?? [{ at: 0, x: 0, y: 0, scale: 1, opacity: 1 }, { at: 1, x: 0, y: 0, scale: 1.07, opacity: 1 }];
                    updateSelected({ motionKeyframes: [...keys.slice(0, -1), { ...keys[keys.length - 1], at: 1, scale: Math.max(0.5, Math.min(2, Number(e.target.value) || 1.07)) }] });
                  }} />
                </label>
                <label>{t("endHorizontal")}
                  <input className="text-field" type="number" min="-300" max="300" step="5" value={selected.motionKeyframes?.at(-1)?.x ?? 0} onChange={(e) => {
                    const keys = selected.motionKeyframes ?? [{ at: 0, x: 0, y: 0, scale: 1, opacity: 1 }, { at: 1, x: 0, y: 0, scale: 1.07, opacity: 1 }];
                    updateSelected({ motionKeyframes: [...keys.slice(0, -1), { ...keys[keys.length - 1], at: 1, x: Math.max(-300, Math.min(300, Number(e.target.value) || 0)) }] });
                  }} />
                </label>
                <label>{t("endVertical")}
                  <input className="text-field" type="number" min="-300" max="300" step="5" value={selected.motionKeyframes?.at(-1)?.y ?? 0} onChange={(e) => {
                    const keys = selected.motionKeyframes ?? [{ at: 0, x: 0, y: 0, scale: 1, opacity: 1 }, { at: 1, x: 0, y: 0, scale: 1.07, opacity: 1 }];
                    updateSelected({ motionKeyframes: [...keys.slice(0, -1), { ...keys[keys.length - 1], at: 1, y: Math.max(-300, Math.min(300, Number(e.target.value) || 0)) }] });
                  }} />
                </label>
              </div>
              <label className="field-label">{t("narrationVolume")} ({Math.round((selected.audioVolume ?? 1) * 100)}%)
                <input type="range" min="0" max="150" value={Math.round((selected.audioVolume ?? 1) * 100)} onChange={(e) => updateSelected({ audioVolume: Number(e.target.value) / 100 })} />
              </label>
              <div className="director-grid" style={{ gridTemplateColumns: "1fr 1fr" }}>
                <label>{t("fadeInFrames")}
                  <input className="text-field" type="number" min="0" max="180" value={selected.audioFadeInFrames ?? 0} onChange={(e) => updateSelected({ audioFadeInFrames: Math.max(0, Math.min(180, Number(e.target.value) || 0)) })} />
                </label>
                <label>{t("fadeOutFrames")}
                  <input className="text-field" type="number" min="0" max="180" value={selected.audioFadeOutFrames ?? 0} onChange={(e) => updateSelected({ audioFadeOutFrames: Math.max(0, Math.min(180, Number(e.target.value) || 0)) })} />
                </label>
                <label>{t("transitionFrames")}
                  <input className="text-field" type="number" min="1" max="90" value={selected.transitionDurationFrames ?? 18} onChange={(e) => updateSelected({ transitionDurationFrames: Math.max(1, Math.min(90, Number(e.target.value) || 18)) })} />
                </label>
                <label>{t("captionStyle")}
                  <select className="text-field" value={selected.captionTheme ?? "solid"} onChange={(e) => updateSelected({ captionTheme: e.target.value as Scene["captionTheme"] })}>
                    <option value="solid">{t("captionSolid")}</option><option value="outline">{t("captionOutline")}</option><option value="highlight">{t("captionHighlight")}</option>
                  </select>
                </label>
              </div>
            </div>

            <div className="inspector-section">
              <div className="section-label">BACKGROUND MUSIC</div>
              <div className="scene-action-grid">
                <button onClick={() => bgMusicInputRef.current?.click()}><Music2 size={14} />{bgMusicFile ? "Change music" : "Add music"}</button>
                <button onClick={() => { setBgMusicFile(undefined); void removeProjectMedia(currentProjectId, "music").catch((error) => setNotice(error instanceof Error ? error.message : "Background music could not be removed locally.")); }} disabled={!bgMusicFile}><X size={14} />Clear music</button>
              </div>
              {bgMusicFile && (
                <>
                  <div className="audio-preview-inline">
                    <Music2 size={15} />
                    <audio ref={musicPreviewAudioRef} controls loop preload="metadata" src={bgMusicPreviewUrl} style={{ width: "100%" }} aria-label="Preview background music" />
                  </div>
                  <label className="field-label">Music volume ({Math.round(musicVolume * 100)}%)
                    <input type="range" min={0} max={80} value={Math.round(musicVolume * 100)} onChange={(e) => setMusicVolume(Number(e.target.value) / 100)} />
                  </label>
                </>
              )}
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

      <section className={timelineView === "multitrack" ? "timeline-panel multitrack-mode" : "timeline-panel"}>
        <div className="timeline-header">
          <div className="timeline-title"><Film size={16} /><strong>Timeline</strong><span className="timeline-badge">EDIT</span><span className="timeline-total">{scenes.length} scenes · {duration}</span></div>
          <div className="timeline-actions">
            <button className={timelineView === "compact" ? "icon-button small active" : "icon-button small"} aria-pressed={timelineView === "compact"} title={t("timelineCompact")} onClick={() => setTimelineView("compact")}><Film size={14} /></button>
            <button className={timelineView === "multitrack" ? "icon-button small active" : "icon-button small"} aria-pressed={timelineView === "multitrack"} title={t("timelineMultitrack")} onClick={() => setTimelineView("multitrack")}><Layers3 size={14} /></button>
            <button className="icon-button small" title="Split selected scene" onClick={splitSelectedScene}><Scissors size={15} /></button>
            <button className="icon-button small" title="Merge with next scene" onClick={mergeWithNextScene} disabled={activeIndex >= scenes.length - 1}><Merge size={15} /></button>
            <button className="icon-button small" title="Attach narration audio" onClick={() => audioRef.current?.click()}><Music2 size={15} /></button>
            {timelineView === "compact" && <>
              <button className="icon-button small" title="Zoom out timeline" onClick={() => setTimelineZoom((value) => Math.max(40, value - 5))}><ZoomOut size={15} /></button>
              <span className="zoom-value">{timelineZoom}%</span>
              <button className="icon-button small" title="Zoom in timeline" onClick={() => setTimelineZoom((value) => Math.min(200, value + 5))}><ZoomIn size={15} /></button>
            </>}
          </div>
        </div>
        {timelineView === "multitrack" ? (
          <AdvancedTimeline
            scenes={scenes}
            activeScene={activeScene}
            zoom={timelineZoom}
            elapsedMs={scenes.slice(0, activeIndex).reduce((sum, scene) => sum + durationSeconds(scene.duration) * 1000, 0) + sceneElapsedSec * 1000}
            onZoomChange={setTimelineZoom}
            onSelectScene={setActiveScene}
            onReorder={reorderTimelineScenes}
            onDurationChange={changeTimelineSceneDuration}
          />
        ) : (
        <div className="timeline-body">
          <div className="track-labels"><div><Film size={14} /> Video</div><div><Captions size={14} /> Captions</div><div><FileAudio size={14} /> Audio</div></div>
          <div className="tracks">
            <div className="track-row video-track" style={{ minWidth: timelineWidth }}>{scenes.map((scene, index) => <button key={scene.id} onClick={() => setActiveScene(scene.id)} onPointerDown={(event) => beginTimelineTrim(event, scene)} onPointerMove={updateTimelineTrim} onPointerUp={finishTimelineTrim} onPointerCancel={(event) => finishTimelineTrim(event, true)} title="Drag the right edge to trim this scene" className={activeScene === scene.id ? "clip active" : "clip"} onContextMenu={(event) => { event.preventDefault(); setActiveScene(scene.id); setClipContextMenu({ sceneId: scene.id, x: Math.min(event.clientX, window.innerWidth - 248), y: Math.min(event.clientY, window.innerHeight - 286) }); }} style={{ flex: `0 0 ${timelineClipWidth(scene)}px` }}>
              <span>{String(index + 1).padStart(2, "0")}</span><strong>{scene.title}</strong><small>{displayedTimelineDuration(scene)}</small><i className="clip-trim-handle" aria-hidden="true" /></button>)}<button className="track-add" onClick={() => addScene("text")}><Plus size={16} /></button></div>
            <div className="track-row text-track" style={{ minWidth: timelineWidth }}>{scenes.map((scene) => <button key={scene.id} className="text-clip" style={{ flex: `0 0 ${timelineClipWidth(scene)}px` }} onClick={() => setActiveScene(scene.id)}><Type size={13} />{scene.captions?.length ? `${scene.captions.length} cues` : scene.visualText || scene.title}</button>)}</div>
            <div className="track-row audio-track" style={{ minWidth: timelineWidth }}>{scenes.map((scene) => <button key={scene.id} className="audio-clip" style={{ flex: `0 0 ${timelineClipWidth(scene)}px` }} onClick={() => setActiveScene(scene.id)}><AudioLines size={14} />{scene.ttsVoice || (scene.kind === "audio" ? scene.assetName : "") || "No voice"}<span>{scene.ttsAudioUrl ? "Synced" : "—"}</span></button>)}</div>
          </div>
        </div>
        )}
      </section>

      {clipContextMenu && (() => {
        const menuIndex = scenes.findIndex((scene) => scene.id === clipContextMenu.sceneId);
        const menuScene = scenes[menuIndex];
        if (!menuScene) return null;
        return (
          <SceneClipContextMenu
            sceneId={menuScene.id}
            x={clipContextMenu.x}
            y={clipContextMenu.y}
            canMoveEarlier={menuIndex > 0}
            canMoveLater={menuIndex < scenes.length - 1}
            canMergeNext={menuIndex < scenes.length - 1}
            canDelete={scenes.length > 1}
            canSplit={durationSeconds(menuScene.duration) >= 4}
            onClose={() => setClipContextMenu(null)}
            onAction={handleClipContextAction}
          />
        );
      })()}
      <div className="tool-dock">{toolItems.map(({ label, icon: Icon, hint }) => <button key={label} title={hint} className={activeTool === label ? "dock-tool active" : "dock-tool"} onClick={() => chooseTool(label)}><Icon size={17} /><span>{label}</span></button>)}</div>
      <audio ref={previewAudioRef} src={selectedAudioSrc} preload="auto" hidden />
      <audio ref={preloadAudioRef} src={nextAudioSrc} preload="auto" hidden />
      <input ref={projectInputRef} type="file" accept=".json,.lecture.json,application/json" hidden onChange={event => { importProject(event.target.files?.[0]); event.currentTarget.value = ""; }} />
      <input ref={bgMusicInputRef} type="file" accept="audio/*" hidden onChange={event => { const file = event.target.files?.[0]; if (file) { setBgMusicFile(file); void saveProjectMedia(currentProjectId, "music", file).then(() => setNotice(`Background music "${file.name}" saved in this browser and attached.`)).catch((error) => setNotice(error instanceof Error ? error.message : "Background music could not be saved locally.")); } event.currentTarget.value = ""; }} />
      {isExporting && <div className="upload-toast" role="status"><span>Rendering MP4 · {exportProgress}%</span><div style={{height:4,width:"100%",background:"#dbe4f4",borderRadius:9,overflow:"hidden"}}><i style={{display:"block",height:"100%",width:`${exportProgress}%`,background:"#4169d8"}}/></div><button onClick={exportVideo} aria-label="Cancel export"><X size={15}/></button></div>}
      <input ref={mediaRef} type="file" accept="image/*,video/*" hidden onChange={(event) => { const file = event.target.files?.[0]; handleAsset(file, file?.type.startsWith("video/") ? "video" : "image"); event.currentTarget.value = ""; }} />
      <input ref={audioRef} type="file" accept="audio/*" hidden onChange={(event) => { handleAsset(event.target.files?.[0], "audio"); event.currentTarget.value = ""; }} />
      {showMediaLibrary && <FreeMediaLibrary onClose={() => setShowMediaLibrary(false)} onSelect={attachStockAsset} onFillMissing={fillMissingMedia} batchBusy={batchMediaBusy} batchProgress={batchMediaProgress} initialQuery={selected ? buildSceneSearchQuery(selected.title, selected.description || "", [selected.mediaQuery, selected.visualText].filter(Boolean).join(" ")) : ""} aspectRatio={aspectRatio} />}

      {showTemplatesModal && (
        <div className="media-library-overlay" role="dialog" aria-modal="true">
          <section className="media-library-dialog studio-modal-compact">
            <header className="media-library-header">
              <div><span>CANVA SCENE TEMPLATES</span><h2>Choose a visual scene layout</h2><p>Apply a template to the selected scene or insert a new scene with ready-made educational styling.</p></div>
              <button className="media-library-close" onClick={() => setShowTemplatesModal(false)}><X size={19} /></button>
            </header>
            <div className="templates-grid">
              {CANVA_TEMPLATES.map((tpl) => (
                <div key={tpl.id} className="template-card">
                  <div className="template-swatch" style={{ borderColor: tpl.accentColor }}>
                    <span style={{ color: tpl.accentColor }}>{tpl.id.toUpperCase()}</span>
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
            <div className="inspector-section" style={{ marginTop: 18 }}>
              <div className="section-label">EDUCATIONAL DESIGN PRESETS</div>
              <p className="field-hint">Choose a teaching structure. Existing scene text and attached media are preserved.</p>
              <div className="templates-grid">
                {EDUCATIONAL_PRESETS.map((preset) => (
                  <div className="template-card" key={preset.id}>
                    <div className="template-swatch" style={{ borderColor: preset.accent }}>
                      <span style={{ color: preset.accent }}>{preset.id.toUpperCase()}</span>
                      <strong>{preset.label}</strong>
                      <small>{preset.purpose}</small>
                    </div>
                    <div className="template-actions">
                      <button type="button" className="beautify-button" onClick={() => applyLearningPreset(preset.id)}>Apply to scene</button>
                    </div>
                  </div>
                ))}
              </div>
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
                <label>Voice<select className="studio-select" value={selectedVoice} onChange={(e) => setSelectedVoice(e.target.value)}>{VOICE_OPTIONS.map(v => <option key={v.id} value={v.id}>{v.label}</option>)}</select></label>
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
            <CloudConnectionPanel />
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
        <div className="media-library-overlay" role="dialog" aria-modal="true">
          <section className="media-library-dialog studio-modal-compact">
            <header className="media-library-header">
              <div><span>EXPORT & PUBLISH HUB</span><h2>Render video & share across platforms</h2><p>Export a complete MP4 with synced voiceover & captions, or download standalone subtitles and interactive web lessons.</p></div>
              <button className="media-library-close" onClick={() => setShowExportModal(false)}><X size={19} /></button>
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
            <div className="export-hub-actions">
              <button className="media-library-close" style={{ width: "100%", minHeight: 40, marginBottom: 10 }} onClick={() => void runQualityReview()} disabled={qualityBusy}>
                {qualityBusy ? <LoaderCircle size={15} /> : <Check size={15} />} {qualityBusy ? "Reviewing scenes…" : "Run educational quality review"}
              </button>
              {qualityReport && (
                <div className="inspector-section" role="status" style={{ marginBottom: 12 }}>
                  <div className="section-label">PRE-EXPORT QUALITY · {qualityReport.score}/100</div>
                  <p className="field-hint">{qualityReport.sceneCount} scenes · {Math.floor(qualityReport.totalDurationSeconds / 60)}m {qualityReport.totalDurationSeconds % 60}s · {qualityReport.errorCount} errors · {qualityReport.warningCount} warnings</p>
                  {qualityReport.issues.slice(0, 8).map((issue, index) => (
                    <div key={issue.code + "-" + (issue.sceneId || "") + "-" + index} style={{ padding: "8px 0", borderTop: "1px solid var(--border, #dce3ef)" }}>
                      <strong>{issue.severity.toUpperCase()}: {issue.message}</strong>
                      <p className="field-hint">{issue.suggestion}</p>
                    </div>
                  ))}
                  {qualityReport.issues.length > 8 && <p className="field-hint">And {qualityReport.issues.length - 8} more findings.</p>}
                </div>
              )}
              <button className="beautify-button" style={{ width: "100%", height: 42 }} onClick={() => void exportVideo()}><Film size={16} /> Render & Download MP4 ({aspectRatio} · {exportQuality})</button>
              <div className="scene-action-grid" style={{ marginTop: 10 }}>
                <button onClick={downloadStandaloneHtmlLesson}><Share2 size={14} /> Interactive HTML Lesson</button>
                <button onClick={downloadSrt}><Captions size={14} /> Subtitles (.SRT)</button>
                <button onClick={downloadProject}><Download size={14} /> Backup (.lecture.json)</button>
                <button onClick={downloadProjectManifest}><Download size={14} /> Project manifest (.json)</button>
                <button onClick={downloadMediaCredits}><FileImage size={14} /> Media credits (.txt)</button>
                <button onClick={() => { setShowExportModal(false); setShowBridgeModal(true); }}><Bot size={14} /> ChatGPT Bridge API</button>
              </div>
            </div>
          </section>
        </div>
      )}

      {showProjectsModal && (
        <div className="media-library-overlay" role="dialog" aria-modal="true">
          <section className="media-library-dialog studio-modal-compact">
            <header className="media-library-header">
              <div><span>PROJECT WORKSPACE</span><h2>Manage your projects</h2><p>Switch between saved lessons, create a new project, or load the Present Continuous acceptance test lesson.</p></div>
              <button className="media-library-close" onClick={() => setShowProjectsModal(false)}><X size={19} /></button>
            </header>
            <div className="director-actions" style={{ justifyContent: "flex-start", gap: 8, marginBottom: 14 }}>
              <button className="beautify-button" onClick={() => createNewProject()}><Plus size={14} /> New blank project</button>
              <button className="beautify-button" style={{ background: "#1c7c6b" }} onClick={() => createNewProject({ name: "Present Continuous — English Lesson", scenes: PRESENT_CONTINUOUS_SCENES })}><Sparkles size={14} /> Load Present Continuous lesson</button>
            </div>
            <CloudProjectLibrary
              localProjectId={currentProjectId}
              localProjects={[
                ...projects.filter(local => local.id !== currentProjectId).map(local => ({
                  localProjectId: local.id,
                  cloudProjectId: local.cloudProjectId,
                  snapshot: {
                    name: local.name,
                    language: hasArabicText(local.name + " " + local.scenes.map(scene => scene.title + " " + scene.description).join(" ")) ? "ar" as const : "en" as const,
                    aspectRatio: local.aspectRatio,
                    showCaptions: local.showCaptions,
                    musicVolume: local.musicVolume,
                    scenes: local.scenes as unknown as CloudScene[]
                  }
                })),
                {
                  localProjectId: currentProjectId,
                  cloudProjectId,
                  snapshot: {
                    name: projectName,
                    language: hasArabicText(projectName + " " + scenes.map(scene => scene.title + " " + scene.description).join(" ")) ? "ar" as const : "en" as const,
                    aspectRatio,
                    showCaptions,
                    musicVolume,
                    scenes: scenes as unknown as CloudScene[]
                  }
                }
              ]}
              cloudProjectId={cloudProjectId}
              snapshot={{
                name: projectName,
                language: hasArabicText(projectName + " " + scenes.map(scene => scene.title + " " + scene.description).join(" ")) ? "ar" : "en",
                aspectRatio,
                showCaptions,
                musicVolume,
                scenes: scenes as unknown as CloudScene[]
              }}
              onSaved={(nextId) => setCloudProjectId(nextId || undefined)}
              onBulkSaved={(updates) => {
                const map = new Map(updates.map(item => [item.localProjectId, item.cloudProjectId]));
                const activeCloudId = map.get(currentProjectId);
                if (activeCloudId) setCloudProjectId(activeCloudId);
                setProjects(previous => {
                  let next = previous.map(item => map.has(item.id) ? { ...item, cloudProjectId: map.get(item.id) } : item);
                  if (!next.some(item => item.id === currentProjectId)) {
                    next = [{ id: currentProjectId, cloudProjectId: activeCloudId, name: projectName, aspectRatio, showCaptions, musicVolume, scenes: sanitizeScenesForStorage(scenes), updatedAt: new Date().toISOString() }, ...next];
                  }
                  try { localStorage.setItem("lecture-studio-projects-v2", JSON.stringify({ activeId: currentProjectId, items: next.slice(0, 20) })); } catch { /* autosave will retry */ }
                  return next;
                });
              }}
              onRestore={handleCloudProjectRestore}
            />
            <div className="project-list-box">
              {projects.map((p) => (
                <div key={p.id} className={`project-row ${p.id === currentProjectId ? "active" : ""}`}>
                  <div>
                    <strong>{p.name}</strong>
                    <small>{p.scenes.length} scenes · {p.aspectRatio || "16:9"} · updated {new Date(p.updatedAt).toLocaleString()}</small>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button className="beautify-button" onClick={() => openSavedProject(p)}>Open</button>
                    <button className="media-library-close" onClick={() => deleteSavedProject(p)} title="Delete project"><Trash2 size={14} /></button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {showAssistantModal && (
        <div className="media-library-overlay" role="dialog" aria-modal="true">
          <section className="media-library-dialog studio-modal-compact">
            <header className="media-library-header">
              <div><span>AI CO-PILOT ASSISTANT</span><h2>Refine scene or lecture with review</h2><p>Ask the assistant to improve clarity, shorten screen text, add a diagram, split a scene, or review your lesson flow. Changes require your approval first.</p></div>
              <button className="media-library-close" onClick={() => setShowAssistantModal(false)}><X size={19} /></button>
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
        <div className="media-library-overlay" role="dialog" aria-modal="true">
          <section className="media-library-dialog studio-modal-compact">
            <header className="media-library-header">
              <div><span>AI VIDEO DIRECTOR (GROQ / GEMINI)</span><h2>Create full video from a command</h2><p>Write what you want to explain. Lecture Studio generates the script, matches free stock photos & videos, synthesizes synced voiceover, and aligns timings automatically.</p></div>
              <button className="media-library-close" onClick={() => setShowDirectorModal(false)}><X size={19} /></button>
            </header>
            <label className="field-label">Video prompt / teaching direction</label>
            <textarea className="notes-field" rows={3} placeholder="مثال: اشرح دورة الماء في الطبيعة بالعربية، مع أمثلة ومخطط واضح." value={directorPrompt} onChange={(e) => setDirectorPrompt(e.target.value)} />
            <label className="field-label">Lecture source text (optional)</label>
            <textarea className="notes-field" rows={6} placeholder="Paste the lecture text here. The director will extract its central idea, objectives, key concepts, prerequisites, misconceptions and source gaps before proposing scenes." value={directorLectureText} onChange={(e) => setDirectorLectureText(e.target.value)} />
            <div className="director-grid">
              <label>Language
                <select className="studio-select" value={directorLanguage} onChange={(e) => setDirectorLanguage(e.target.value)}>
                  <option value="auto">Auto-detect</option><option value="ar">Arabic (العربية)</option><option value="en">English</option><option value="fr">Français</option>
                </select>
              </label>
              <label>Voice
                <select className="studio-select" value={selectedVoice} onChange={(e) => setSelectedVoice(e.target.value)}>
                  {VOICE_OPTIONS.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
                </select>
              </label>
              <label>Scenes count
                <input className="text-field" type="number" min={4} max={20} value={directorScenesCount} onChange={(e) => setDirectorScenesCount(Math.max(4, Math.min(20, Number(e.target.value) || 7)))} />
              </label>
            </div>
            <label className="field-label">{t("teachingAudience")}
              <input className="text-field" value={directorAudience} onChange={(e) => setDirectorAudience(e.target.value.slice(0, 80))} maxLength={80} placeholder={t("teachingAudienceHint")} />
            </label>
            <div className="director-checks">
              <label><input type="checkbox" checked={directorAutoMedia} onChange={(e) => setDirectorAutoMedia(e.target.checked)} /> Auto-attach free stock photos & videos</label>
              <label><input type="checkbox" checked={directorAutoVoice} onChange={(e) => setDirectorAutoVoice(e.target.checked)} /> Generate synced neural voiceover + captions</label>
              <label><input type="checkbox" checked={directorUseAiImages} onChange={(e) => setDirectorUseAiImages(e.target.checked)} /> Use Cloudflare AI images (if configured)</label>
            </div>
            <div className="director-actions">
              <button className="beautify-button" onClick={runAiDirector} disabled={directorBusy}>{directorBusy ? <LoaderCircle size={15} className="reader-spin" /> : <Sparkles size={15} />}{directorBusy ? "Analyzing lecture & preparing scenes…" : "Analyze & prepare storyboard"}</button>
            </div>
            {directorProposal && (
              <div className="assistant-proposal director-proposal" role="region" aria-label="AI Director storyboard review">
                <div className="director-result-head"><div><small>ANALYSIS · {directorProposal.provider} / {directorProposal.model}</small><h3>{directorProposal.projectName}</h3></div><span>{directorProposal.scenes.length} scenes</span></div>
                {directorProposal.summary && <p>{directorProposal.summary}</p>}
                <section><strong>Central idea</strong><p>{directorProposal.analysis.centralIdea || "Not identified"}</p><small>Learner level: {directorProposal.analysis.learnerLevel}</small></section>
                {directorProposal.analysis.learningObjectives.length > 0 && <section><strong>Learning objectives</strong><ul>{directorProposal.analysis.learningObjectives.map((item, index) => <li key={index}>{item}</li>)}</ul></section>}
                {directorProposal.analysis.prerequisites.length > 0 && <section><strong>Prerequisite knowledge</strong><ul>{directorProposal.analysis.prerequisites.map((item, index) => <li key={index}>{item}</li>)}</ul></section>}
                {directorProposal.analysis.keyConcepts.length > 0 && <section><strong>Key concepts</strong><ul>{directorProposal.analysis.keyConcepts.map((item, index) => <li key={index}><b>{item.term}:</b> {item.explanation}</li>)}</ul></section>}
                {directorProposal.analysis.likelyMisconceptions.length > 0 && <section><strong>Likely misconceptions</strong><ul>{directorProposal.analysis.likelyMisconceptions.map((item, index) => <li key={index}>{item}</li>)}</ul></section>}
                {directorProposal.analysis.sourceGaps.length > 0 && <section><strong>Source gaps to review</strong><ul>{directorProposal.analysis.sourceGaps.map((item, index) => <li key={index}>{item}</li>)}</ul></section>}
                <section><strong>Proposed teaching scenes</strong><ol>{directorProposal.scenes.map((scene, index) => <li key={scene.id}><b>{scene.title}</b> — {scene.layout || scene.kind}<p>{scene.description}</p></li>)}</ol></section>
                {directorProposal.warnings.length > 0 && <section><strong>Production warnings</strong><ul>{directorProposal.warnings.map((item, index) => <li key={index}>{item}</li>)}</ul></section>}
                <div className="director-apply-options">
                  <label><input type="radio" name="director-apply-mode" checked={directorApplyMode === "replace"} onChange={() => setDirectorApplyMode("replace")} /> Replace current scenes</label>
                  <label><input type="radio" name="director-apply-mode" checked={directorApplyMode === "append"} onChange={() => setDirectorApplyMode("append")} /> Append after current scenes</label>
                </div>
                <div className="director-actions">
                  <button className="beautify-button" onClick={applyDirectorProposal}><Check size={14} /> Approve & apply storyboard</button>
                  <button className="media-library-close" onClick={() => setDirectorProposal(null)}>Discard proposal</button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {showBridgeModal && (
        <div className="media-library-overlay" role="dialog" aria-modal="true">
          <section className="media-library-dialog studio-modal-compact">
            <header className="media-library-header">
              <div><span>SECURE AI BRIDGE · CHATGPT CUSTOM GPT</span><h2>Connect ChatGPT safely to Lecture Studio</h2><p>Let ChatGPT create projects, search stock media, synthesize voiceovers, and trigger MP4 renders inside this workspace using a Bearer token.</p></div>
              <button className="media-library-close" onClick={() => setShowBridgeModal(false)}><X size={19} /></button>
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

      {notice && <div className="upload-toast"><span>{notice}</span><button onClick={() => setNotice("")} aria-label="Dismiss"><X size={15} /></button></div>}
      </>}
    </main>
  );
}
