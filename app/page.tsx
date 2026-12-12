"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import DocumentReader, { type GeneratedScene } from "@/components/DocumentReader";
import FreeMediaLibrary, { type FreeMediaAsset } from "@/components/FreeMediaLibrary";
import SceneClipContextMenu, { type SceneClipAction } from "@/components/SceneClipContextMenu";
import LectureBeautifierWorkspace from "@/components/LectureBeautifierWorkspace";
import { CloudConnectionPanel } from "@/components/CloudConnectionPanel";
import CloudSourceFilesPanel from "@/components/CloudSourceFilesPanel";
import { buildLectureMediaCredits, buildLectureProjectManifest, inspectLecturePlan } from "@/lib/lecturecraft-artifacts";
import { loadCloudStudioProject, loadLatestCloudStudioProject } from "@/lib/cloud/studio-project";
import { saveCloudProjectSnapshot } from "@/lib/cloud/snapshot";
import { deleteCloudProjectMusic, persistSessionMediaToCloud } from "@/lib/cloud/assets";
import { analyzeCloudLectureText, type LectureAnalysisResult } from "@/lib/cloud/lecture-ai";
import { SCENE_PRESETS, getLessonTheme } from "@/lib/lecturecraft-presets";
import { layerPositionFromPointer, nudgeVisualLayer, resizeTimelineClipDurationMs } from "@/lib/lecturecraft-parity";
import { copySceneMedia, deleteProjectMedia, deleteProjectMusic, deleteSceneMedia, listProjectMedia, saveLocalMedia, saveProjectMusic } from "@/lib/local-media-store";
import {
  AudioLines, Captions, ChevronDown, ChevronRight, CircleHelp, Clapperboard, CloudDownload,
  Clock3, Copy, Download, FileAudio, FileImage, Film, FolderOpen, Grid2X2,
  ImagePlus, Layers3, LayoutDashboard, Library, Link2, LoaderCircle, MoreHorizontal, Music2,
  Play, SkipBack, SkipForward, Rewind, FastForward, CircleStop, Plus, Scissors, Settings2, Sparkles, Square, Trash2, Type,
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
type GrammarVisual = { stage: "title" | "usage" | "formula" | "affirmative" | "negative" | "question" | "spelling" | "keywords" | "practice"; translations: string[]; answer?: { english: string; arabic: string; revealAtMs: number } };
type VisualLayer = {
  id: string; kind: "text" | "callout"; text: string; x: number; y: number;
  width: number; height: number; fontSize: number; color: string; backgroundColor: string;
  opacity: number; rotation: number; zIndex: number; align: "start" | "center" | "end";
  visible?: boolean; locked?: boolean;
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
  mediaQuery?: string;
  assetName?: string;
  assetUrl?: string;
  imageStoragePath?: string;
  videoStoragePath?: string;
  narrationAudioStoragePath?: string;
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
  captions?: CaptionCue[];
  grammarVisual?: GrammarVisual;
  layers?: VisualLayer[];
  themeId?: "clear-light" | "calm-blue" | "high-contrast" | "dark-lecture";
  background: string;
  transition: TransitionKind;
};

type SavedProjectRecord = {
  id: string;
  name: string;
  aspectRatio: AspectRatio;
  showCaptions: boolean;
  musicVolume: number;
  scenes: Scene[];
  updatedAt: string;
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
  { id: 101, title: "Introduction", duration: "00:10", kind: "title", layout: "hero-title", description: "Welcome to our English grammar lesson on the Present Continuous tense. Today we will learn when to use it, how to form sentences, negatives, and questions.", visualText: "Present Continuous Tense", grammarVisual: { stage: "title", translations: ["نتحدث عن حدث يجري الآن أو خلال هذه الفترة."] }, background: "navy", transition: "fade", accentColor: "#82aaff" },
  { id: 102, title: "When Do We Use It?", duration: "00:12", kind: "diagram", layout: "diagram-visual", diagramType: "cards", description: "Use the Present Continuous for actions happening right now at the moment of speaking, temporary situations around now, and planned near-future arrangements.", visualText: "Actions happening right now", bullets: ["Actions right now", "Temporary situations", "Near-future plans"], grammarVisual: { stage: "usage", translations: ["حدث يقع في لحظة الكلام.", "حالة مؤقتة في الفترة الحالية.", "ترتيبات مستقبلية قريبة."] }, background: "blue", transition: "slide", accentColor: "#55c7ad" },
  { id: 103, title: "Sentence Structure", duration: "00:12", kind: "diagram", layout: "diagram-visual", diagramType: "flowchart", description: "Form the affirmative with the subject, followed by am, is, or are, plus the base verb ending in i-n-g. Use am with I, is with he, she, or it, and are with you, we, or they.", visualText: "Subject + am / is / are + Verb-ing", bullets: ["Subject (I / He / They)", "am / is / are", "Base Verb + ing"], grammarVisual: { stage: "formula", translations: ["الفاعل", "فعل be المناسب", "الفعل مضافاً إليه ing"] }, background: "navy", transition: "zoom", accentColor: "#82aaff" },
  { id: 104, title: "Everyday Examples", duration: "00:11", kind: "text", layout: "recap-checklist", description: "For example: I am studying English right now. She is reading a book in the library. They are playing football in the park.", visualText: "I am studying · She is reading · They are playing", bullets: ["I am studying English now", "She is reading a book", "They are playing football"], grammarVisual: { stage: "affirmative", translations: ["أنا أدرس الإنجليزية الآن.", "هي تقرأ كتاباً.", "هم يلعبون كرة القدم."] }, background: "light", transition: "fade", accentColor: "#38bdf8" },
  { id: 105, title: "Negative Form", duration: "00:10", kind: "diagram", layout: "diagram-visual", diagramType: "comparison", description: "To make a negative sentence, simply add not after am, is, or are. For example: I am not sleeping. He is not watching television.", visualText: "Subject + am / is / are + NOT + Verb-ing", bullets: ["Affirmative: She is working", "Negative: She is not working"], grammarVisual: { stage: "negative", translations: ["الإثبات: هي تعمل.", "النفي: هي لا تعمل."] }, background: "dark", transition: "wipe", accentColor: "#f2bd68" },
  { id: 106, title: "Question Form", duration: "00:11", kind: "diagram", layout: "diagram-visual", diagramType: "timeline", description: "To ask a question, move am, is, or are before the subject. Are you listening carefully? Is she working on the project today?", visualText: "Am / Is / Are + Subject + Verb-ing?", bullets: ["Start with Am / Is / Are", "Add the Subject", "Finish with Verb-ing?"], grammarVisual: { stage: "question", translations: ["ابدأ بـ am أو is أو are.", "أضف الفاعل.", "اختم بالفعل المنتهي بـ ing."] }, background: "blue", transition: "slide", accentColor: "#55c7ad" },
  { id: 107, title: "Time Expressions", duration: "00:08", kind: "text", layout: "recap-checklist", description: "Common time expressions are now, right now, and at the moment. They help us recognize the present continuous.", visualText: "Words that signal the present continuous", bullets: ["now", "right now", "at the moment"], grammarVisual: { stage: "keywords", translations: ["الآن", "الآن تماماً", "في هذه اللحظة"] }, background: "navy", transition: "fade", accentColor: "#f2bd68" },
  { id: 108, title: "Spelling with -ing", duration: "00:10", kind: "text", layout: "recap-checklist", description: "When adding ing, make becomes making, run becomes running with a doubled n, and write becomes writing without the final e.", visualText: "How verbs change before -ing", bullets: ["make → making", "run → running", "write → writing"], grammarVisual: { stage: "spelling", translations: ["نحذف e النهائية ثم نضيف ing.", "نضاعف الحرف الأخير n ثم نضيف ing.", "نحذف e النهائية ثم نضيف ing."] }, background: "light", transition: "slide", accentColor: "#38bdf8" },
  { id: 109, title: "Your Turn", duration: "00:10", kind: "text", layout: "quote-spotlight", description: "Complete the sentence: They blank play football now. Pause and think before the answer appears.", visualText: "Complete the sentence", bullets: ["They ___ (play) football now."], grammarVisual: { stage: "practice", translations: ["هم يلعبون كرة القدم الآن."], answer: { english: "They are playing football now.", arabic: "هم يلعبون كرة القدم الآن.", revealAtMs: 4000 } }, background: "blue", transition: "fade", accentColor: "#55c7ad" }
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
  const [projects, setProjects] = useState<SavedProjectRecord[]>([]);
  const [currentProjectId, setCurrentProjectId] = useState("default");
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
  const [showBeautifier, setShowBeautifier] = useState(false);
  const [showMediaLibrary, setShowMediaLibrary] = useState(false);
  const [showTemplatesModal, setShowTemplatesModal] = useState(false);
  const [showDirectorModal, setShowDirectorModal] = useState(false);
  const [showBridgeModal, setShowBridgeModal] = useState(false);
  const [showProjectsModal, setShowProjectsModal] = useState(false);
  const [cloudProjectIdInput, setCloudProjectIdInput] = useState("");
  const [cloudProjectId, setCloudProjectId] = useState("");
  const [showCloudSourcesModal, setShowCloudSourcesModal] = useState(false);
  const [cloudRestoreBusy, setCloudRestoreBusy] = useState(false);
  const [cloudSaveBusy, setCloudSaveBusy] = useState(false);
  const [cloudMusicSynced, setCloudMusicSynced] = useState(false);
  const [showAssistantModal, setShowAssistantModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [zoom, setZoom] = useState(68);
  const [timelineTrimPreview, setTimelineTrimPreview] = useState<{ sceneId: number; duration: string } | null>(null);
  const [sceneContextMenu, setSceneContextMenu] = useState<{ sceneId: number; x: number; y: number } | null>(null);
  const [notice, setNotice] = useState("");
  const [saveStatus, setSaveStatus] = useState<"loading" | "saving" | "saved" | "error">("loading");
  const [hydrated, setHydrated] = useState(false);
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
  const [directorScenesCount, setDirectorScenesCount] = useState(7);
  const [directorAutoMedia, setDirectorAutoMedia] = useState(true);
  const [directorUseAiImages, setDirectorUseAiImages] = useState(false);
  const [directorAutoVoice, setDirectorAutoVoice] = useState(true);
  const [directorBusy, setDirectorBusy] = useState(false);
  const [cloudAnalysisBusy, setCloudAnalysisBusy] = useState(false);
  const [cloudAnalysis, setCloudAnalysis] = useState<LectureAnalysisResult | null>(null);
  const [cloudAnalysisProvider, setCloudAnalysisProvider] = useState<"grok" | "gemini">("grok");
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
  const preloadAudioRef = useRef<HTMLAudioElement>(null);
  const editGroupRef = useRef(false);
  const canvasRef = useRef<HTMLDivElement>(null);
  const timelineTrimRef = useRef<{ sceneId: number; pointerId: number; startX: number; initialMs: number; nextMs: number } | null>(null);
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
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName ?? "";
      if (target?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(tag)) return;
      const modifier = event.ctrlKey || event.metaKey;
      const commitShortcut = (next: Scene[]) => {
        if (editTimerRef.current) clearTimeout(editTimerRef.current);
        editTimerRef.current = null;
        editGroupRef.current = false;
        setHistory(items => [...items.slice(-29), scenes]);
        setFuture([]);
        setScenes(next);
      };
      const redoShortcut = () => {
        if (!future.length) return;
        event.preventDefault();
        setHistory(items => [...items, scenes]);
        setScenes(future[0]);
        setFuture(items => items.slice(1));
      };

      // Media-player keyboard controls adapted from Studio Craft's playback commands.
      if (!modifier && !event.altKey) {
        const key = event.key.toLowerCase();
        if (key === "k" || event.code === "Space") {
          event.preventDefault();
          if (!ttsBusy) void playSyncedFullLesson();
          return;
        }
        if (key === "j" || key === "l") {
          event.preventDefault();
          seekCurrentScene(key === "j" ? -10 : 10);
          return;
        }
        if (key === "[") {
          event.preventDefault();
          movePlaybackScene(-1);
          return;
        }
        if (key === "]") {
          event.preventDefault();
          movePlaybackScene(1);
          return;
        }
        if (key === "x") {
          event.preventDefault();
          stopLessonPreview();
          return;
        }
      }

      if (modifier && event.key.toLowerCase() === "z") {
        if (event.shiftKey) { redoShortcut(); return; }
        if (!history.length) return;
        event.preventDefault();
        if (editTimerRef.current) clearTimeout(editTimerRef.current);
        editTimerRef.current = null;
        editGroupRef.current = false;
        setFuture(items => [scenes, ...items]);
        setScenes(history[history.length - 1]);
        setHistory(items => items.slice(0, -1));
        return;
      }
      if (modifier && event.key.toLowerCase() === "y") { redoShortcut(); return; }
      if (modifier && event.key.toLowerCase() === "d" && selected) {
        event.preventDefault();
        const id = Math.max(0, ...scenes.map(scene => scene.id)) + 1;
        const copy = { ...selected, id, title: `${selected.title} copy` };
        const next = [...scenes]; next.splice(activeIndex + 1, 0, copy);
        commitShortcut(next); setActiveScene(id); return;
      }
      if (event.altKey && !event.shiftKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
        const to = activeIndex + (event.key === "ArrowUp" ? -1 : 1);
        if (to < 0 || to >= scenes.length) return;
        event.preventDefault();
        const next = [...scenes]; [next[activeIndex], next[to]] = [next[to], next[activeIndex]];
        commitShortcut(next); return;
      }
      if (event.altKey && event.shiftKey && selected && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
        event.preventDefault();
        const current = durationSeconds(selected.duration);
        const minSeconds = selected.audioDurationSec ? Math.ceil(selected.audioDurationSec + 0.35) : 1;
        const delta = event.key === "ArrowRight" ? 1 : -1;
        const nextSeconds = Math.min(1800, Math.max(minSeconds, current + delta));
        if (nextSeconds !== current) commitShortcut(scenes.map(scene => scene.id === selected.id ? { ...scene, duration: formatDuration(nextSeconds) } : scene));
        return;
      }
      if ((event.key === "Delete" || event.key === "Backspace") && selected) {
        if (scenes.length <= 1) { setNotice("A project must contain at least one scene."); return; }
        event.preventDefault();
        if (selected.assetUrl?.startsWith("blob:")) URL.revokeObjectURL(selected.assetUrl);
        void deleteSceneMedia(currentProjectId, activeScene).catch(() => setNotice("Scene deleted, but its saved media could not be cleared from this browser."));
        setLocalMediaFiles(current => { const next = { ...current }; delete next[activeScene]; return next; });
        setLocalAudioFiles(current => { const next = { ...current }; delete next[activeScene]; return next; });
        const next = scenes.filter(scene => scene.id !== activeScene);
        commitShortcut(next); setActiveScene(next[Math.max(0, activeIndex - 1)].id);
      }
    };
    window.addEventListener("keydown", handleEditorShortcuts);
    return () => window.removeEventListener("keydown", handleEditorShortcuts);
  }, [scenes, history, future, selected, activeIndex, activeScene, playing, ttsBusy, selectedAudioSrc]);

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
        setCurrentProjectId(`bridge-${projectId}`);
        setScenes(data.project.scenes);
        setProjectName(String(data.project.name || "AI Bridge Video"));
        setActiveScene(data.project.scenes[0].id);
        setShowCaptions(data.project.showCaptions !== false);
        setAspectRatio(data.project.aspectRatio || "16:9");
        setHistory([]);
        setFuture([]);
        setShowBridgeModal(false);
        setNotice(`Loaded "${data.project.name || "Bridge Video"}" (${data.project.scenes.length} scenes).`);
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
    const createdUrls: string[] = [];
    void listProjectMedia(currentProjectId).then(records => {
      if (cancelled) return;
      const mediaFiles: Record<number, File> = {};
      const audioFiles: Record<number, File> = {};
      const sceneUpdates = new Map<number, Partial<Scene>>();
      for (const record of records) {
        const file = new File([record.blob], record.fileName, { type: record.mimeType });
        if (record.kind === "music") {
          setBgMusicFile(file);
          continue;
        }
        const url = URL.createObjectURL(file);
        createdUrls.push(url);
        if (record.kind === "audio") {
          audioFiles[record.sceneId] = file;
          sceneUpdates.set(record.sceneId, { ...(sceneUpdates.get(record.sceneId) ?? {}), ttsAudioUrl: url, ttsAudioId: undefined, ttsVoice: file.name });
        } else {
          mediaFiles[record.sceneId] = file;
          sceneUpdates.set(record.sceneId, { ...(sceneUpdates.get(record.sceneId) ?? {}), assetUrl: url, assetName: file.name, kind: record.kind });
        }
      }
      setLocalMediaFiles(mediaFiles);
      setLocalAudioFiles(audioFiles);
      if (sceneUpdates.size) {
        setScenes(current => current.map(scene => {
          const update = sceneUpdates.get(scene.id);
          return update ? { ...scene, ...update } : scene;
        }));
      }
    }).catch(() => {
      if (!cancelled) setNotice("Saved project media could not be restored from this browser. Reattach the missing files if needed.");
    });
    return () => {
      cancelled = true;
      createdUrls.forEach(url => URL.revokeObjectURL(url));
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
        updatedAt: new Date().toISOString()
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
  }, [hydrated, currentProjectId, projectName, aspectRatio, showCaptions, musicVolume, scenes]);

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

  async function restoreCloudProject(projectId?: string) {
    setCloudRestoreBusy(true);
    try {
      const cloud = projectId?.trim()
        ? await loadCloudStudioProject(projectId.trim())
        : await loadLatestCloudStudioProject();
      if (!cloud) {
        setNotice("No cloud project was found for this account.");
        return;
      }

      const restoredScenes: Scene[] = (cloud.scenes as Array<Record<string, unknown>>).map((raw, index) => {
        const title = typeof raw.title === "string" ? raw.title : `Scene ${index + 1}`;
        const imageUrl = typeof raw.imageUrl === "string" ? raw.imageUrl : undefined;
        const videoUrl = typeof raw.videoUrl === "string" ? raw.videoUrl : undefined;
        const narrationUrl = typeof raw.narrationAudioUrl === "string" ? raw.narrationAudioUrl : undefined;
        const sourceKind = raw.kind;
        const kind: SceneKind = ["title", "text", "diagram", "image", "video", "audio", "caption"].includes(String(sourceKind))
          ? sourceKind as SceneKind
          : videoUrl ? "video" : imageUrl ? "image" : narrationUrl ? "audio" : "text";
        const allowedLayouts: SceneLayout[] = ["hero-title", "split-media", "fullscreen-cinematic", "diagram-visual", "quote-spotlight", "recap-checklist"];
        const layout = allowedLayouts.includes(raw.layout as SceneLayout) ? raw.layout as SceneLayout
          : kind === "title" ? "hero-title" : kind === "diagram" ? "diagram-visual"
          : kind === "image" || kind === "video" ? "split-media"
          : kind === "caption" ? "quote-spotlight" : "recap-checklist";
        const allowedTransitions: TransitionKind[] = ["fade", "slide", "zoom", "wipe", "none"];
        const transition = allowedTransitions.includes(raw.transition as TransitionKind) ? raw.transition as TransitionKind : "fade";
        const theme = ["clear-light", "calm-blue", "high-contrast", "dark-lecture"].includes(String(raw.themeId))
          ? raw.themeId as Scene["themeId"] : undefined;
        const durationMs = Number(raw.durationMs);
        const duration = typeof raw.duration === "string" ? raw.duration
          : formatDuration(Number.isFinite(durationMs) ? durationMs / 1000 : 15);
        const bullets = Array.isArray(raw.bullets) ? raw.bullets.filter((item): item is string => typeof item === "string") : [];
        const captions = Array.isArray(raw.captions) ? raw.captions as CaptionCue[] : undefined;
        return {
          ...(raw as unknown as Partial<Scene>),
          id: index + 1,
          title,
          duration,
          kind,
          layout,
          description: typeof raw.description === "string" ? raw.description : typeof raw.script === "string" ? raw.script : "",
          visualText: typeof raw.visualText === "string" ? raw.visualText : typeof raw.caption === "string" ? raw.caption : title,
          bullets,
          assetUrl: videoUrl ?? imageUrl ?? (typeof raw.assetUrl === "string" ? raw.assetUrl : undefined),
          assetName: typeof raw.assetName === "string" ? raw.assetName : imageUrl || videoUrl ? title + " media" : undefined,
          imageStoragePath: typeof raw.imageStoragePath === "string" ? raw.imageStoragePath : undefined,
          videoStoragePath: typeof raw.videoStoragePath === "string" ? raw.videoStoragePath : undefined,
          narrationAudioStoragePath: typeof raw.narrationAudioStoragePath === "string" ? raw.narrationAudioStoragePath : undefined,
          ttsAudioUrl: narrationUrl ?? (typeof raw.ttsAudioUrl === "string" ? raw.ttsAudioUrl : undefined),
          ttsVoice: typeof raw.ttsVoice === "string" ? raw.ttsVoice : typeof raw.voice === "string" ? raw.voice : undefined,
          themeId: theme,
          captions,
          background: typeof raw.background === "string" ? raw.background : theme === "calm-blue" ? "blue" : theme === "clear-light" ? "light" : "navy",
          transition,
          accentColor: typeof raw.accentColor === "string" ? raw.accentColor : "#82aaff",
        };
      });

      if (!restoredScenes.length) throw new Error("The selected cloud project contains no scenes.");
      setCurrentProjectId(`cloud-${cloud.id}`);
      setCloudProjectId(cloud.id);
      setProjectName(cloud.name || "Cloud educational video");
      setAspectRatio(cloud.aspectRatio === "9:16" || cloud.aspectRatio === "1:1" ? cloud.aspectRatio : "16:9");
      setMusicVolume(typeof cloud.musicVolume === "number" ? Math.min(0.8, Math.max(0, cloud.musicVolume)) : 0.18);
      let restoredMusicFile: File | undefined;
      let musicRestoreWarning = false;
      if (cloud.backgroundMusicUrl) {
        try {
          const response = await fetch(cloud.backgroundMusicUrl);
          if (!response.ok) throw new Error("Cloud music download failed.");
          const blob = await response.blob();
          const extension = blob.type.split("/")[1]?.split(";")[0] || "mp3";
          restoredMusicFile = new File([blob], "background-music." + extension, {
            type: blob.type || "audio/mpeg",
          });
        } catch {
          musicRestoreWarning = true;
        }
      }
      setBgMusicFile(restoredMusicFile);
      setCloudMusicSynced(Boolean(restoredMusicFile && cloud.backgroundMusicStoragePath));
      setScenes(restoredScenes);
      setActiveScene(restoredScenes[0].id);
      setLocalMediaFiles({});
      setLocalAudioFiles({});
      setHistory([]);
      setFuture([]);
      setPlaying(false);
      setShowProjectsModal(false);
      setNotice(`Restored "${cloud.name}" from cloud: ${restoredScenes.length} scenes, ${cloud.sourceFiles.length} source files and ${cloud.assets.length} media assets. Cloud originals remain unchanged.${musicRestoreWarning ? " Background music could not be downloaded; add it again from the music control." : ""}`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not restore the cloud project.");
    } finally {
      setCloudRestoreBusy(false);
    }
  }

  async function saveProjectToCloud() {
    setCloudSaveBusy(true);
    let temporaryMusicUrl: string | undefined;
    try {
      const cloudScenes = scenes.map(scene => ({
        ...scene,
        id: String(scene.id),
        script: scene.description,
        durationMs: durationSeconds(scene.duration) * 1000,
        imageUrl: scene.kind === "image" ? scene.assetUrl : undefined,
        imageStoragePath: scene.imageStoragePath,
        videoUrl: scene.kind === "video" ? scene.assetUrl : undefined,
        videoStoragePath: scene.videoStoragePath,
        narrationAudioUrl: scene.ttsAudioUrl,
        narrationAudioStoragePath: scene.narrationAudioStoragePath,
      }));
      const saved = await saveCloudProjectSnapshot({
        id: cloudProjectId || undefined,
        name: projectName,
        aspectRatio,
        scenes: cloudScenes,
        settings: { showCaptions, musicVolume },
      });
      setCloudProjectId(saved.projectId);
      setCurrentProjectId(`cloud-${saved.projectId}`);
      if (bgMusicFile && !cloudMusicSynced) temporaryMusicUrl = URL.createObjectURL(bgMusicFile);
      const synced = await persistSessionMediaToCloud({
        scenes: cloudScenes,
        assets: [],
        ...(temporaryMusicUrl ? { backgroundMusicUrl: temporaryMusicUrl } : {}),
        musicVolume,
      }, saved.projectId, saved.sceneIdMap);
      const syncedById = new Map(synced.scenes.map(scene => [scene.id, scene] as const));
      setScenes(current => current.map(scene => {
        const media = syncedById.get(String(scene.id));
        if (!media) return scene;
        const next = { ...scene };
        if (media.imageUrl) next.assetUrl = media.imageUrl;
        if (media.videoUrl) next.assetUrl = media.videoUrl;
        if (media.narrationAudioUrl) next.ttsAudioUrl = media.narrationAudioUrl;
        next.imageStoragePath = media.imageStoragePath;
        next.videoStoragePath = media.videoStoragePath;
        next.narrationAudioStoragePath = media.narrationAudioStoragePath;
        if (media.videoUrl) next.kind = "video";
        return next;
      }));
      if (temporaryMusicUrl) setCloudMusicSynced(true);
      setNotice(`Saved "${projectName}" to the private cloud. ${scenes.length} scenes synchronized; temporary media was uploaded where applicable.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not save the project to cloud.");
    } finally {
      if (temporaryMusicUrl) URL.revokeObjectURL(temporaryMusicUrl);
      setCloudSaveBusy(false);
    }
  }

  function createNewProject(preset?: { name: string; scenes: Scene[] }) {
    const id = `proj-${Date.now()}`;
    setCloudProjectId("");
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
    setCloudProjectId("");
    setCurrentProjectId(rec.id);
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

  function deleteSavedProject(rec: SavedProjectRecord) {
    if (!window.confirm(`Delete project "${rec.name}"? This cannot be undone.`)) return;
    const remaining = projects.filter(p => p.id !== rec.id);
    void deleteProjectMedia(rec.id).catch(() => setNotice("The project was deleted, but its locally stored media could not be cleared."));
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

  function seekCurrentScene(seconds: number) {
    const player = previewAudioRef.current;
    const limit = durationSeconds(selected?.duration || "00:15");
    if (player && selectedAudioSrc) {
      const mediaLimit = Number.isFinite(player.duration) ? player.duration : limit;
      const nextTime = Math.max(0, Math.min(mediaLimit, (player.currentTime || 0) + seconds));
      player.currentTime = nextTime;
      setLiveAudioMs(nextTime * 1000);
      setSceneElapsedSec(nextTime);
      return;
    }
    setSceneElapsedSec((current) => Math.max(0, Math.min(limit, current + seconds)));
  }

  function movePlaybackScene(direction: -1 | 1) {
    const nextIndex = Math.max(0, Math.min(scenes.length - 1, activeIndex + direction));
    if (nextIndex === activeIndex) return;
    setSceneElapsedSec(0);
    setLiveAudioMs(0);
    setActiveScene(scenes[nextIndex].id);
  }

  function stopLessonPreview() {
    setPlaying(false);
    setSceneElapsedSec(0);
    setLiveAudioMs(0);
    setActiveScene(scenes[0].id);
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.currentTime = 0;
    }
  }

  function commit(next: Scene[]) {
    if (editTimerRef.current) clearTimeout(editTimerRef.current);
    editTimerRef.current = null;
    editGroupRef.current = false;
    setHistory((items) => [...items.slice(-29), scenes]);
    setFuture([]);
    setScenes(next);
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

  function applyLessonPreset(preset: typeof SCENE_PRESETS[number], createNew = true) {
    const theme = getLessonTheme(preset.themeId);
    const layout = preset.layout as SceneLayout;
    const kind = preset.kind as SceneKind;
    const background = preset.themeId === "dark-lecture" ? "navy" : preset.themeId === "calm-blue" ? "blue" : "light";
    if (createNew || !selected) {
      const id = Math.max(0, ...scenes.map(scene => scene.id)) + 1;
      const next: Scene = {
        id, title: preset.title, duration: preset.duration, kind, layout,
        diagramType: preset.diagramType as DiagramStyle | undefined,
        description: "", visualText: preset.visualText, bullets: [...preset.bullets],
        background, accentColor: theme.accent, themeId: preset.themeId, transition: preset.transition as TransitionKind
      };
      commit([...scenes, next]);
      setActiveScene(id);
      setShowTemplatesModal(false);
      setNotice(`${preset.name} scene added.`);
    } else {
      updateSelected({
        title: preset.title, duration: preset.duration, kind, layout,
        diagramType: preset.diagramType as DiagramStyle | undefined,
        visualText: preset.visualText, bullets: [...preset.bullets],
        background, accentColor: theme.accent, themeId: preset.themeId,
        transition: preset.transition as TransitionKind
      });
      setShowTemplatesModal(false);
      setNotice(`${preset.name} applied to the selected scene.`);
    }
  }

  function applyTemplateToSelected(tpl: typeof CANVA_TEMPLATES[number], createNew = false) {
    if (createNew || !selected) {
      const id = Math.max(0, ...scenes.map((s) => s.id)) + 1;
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

    const firstScene: Scene = { ...selected, title: `${selected.title} (1)`, duration: formatDuration(secA), description: partA, ttsAudioId: undefined, ttsAudioUrl: undefined, captions: undefined };
    const secondScene: Scene = { ...selected, id: newId, title: `${selected.title} (2)`, duration: formatDuration(secB), description: partB, ttsAudioId: undefined, ttsAudioUrl: undefined, captions: undefined };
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

  function handleSceneContextAction(action: SceneClipAction, sceneId: number) {
    const index = scenes.findIndex(scene => scene.id === sceneId);
    if (index < 0) { setSceneContextMenu(null); return; }
    const scene = scenes[index];
    const next = [...scenes];
    if (action === "duplicate") {
      const id = Math.max(0, ...scenes.map(item => item.id)) + 1;
      next.splice(index + 1, 0, { ...scene, id, title: scene.title + " copy" });
      commit(next); setActiveScene(id); setNotice("Scene duplicated.");
    } else if (action === "split") {
      const totalSec = durationSeconds(scene.duration);
      if (totalSec < 4) { setNotice("Scene is too short to split (minimum 4 seconds)."); setSceneContextMenu(null); return; }
      const sentences = scene.description.split(/(?<=[.!?؟؛\n])\s+/).map(s => s.trim()).filter(Boolean);
      const mid = Math.max(1, Math.ceil(sentences.length / 2));
      const partA = sentences.length > 1 ? sentences.slice(0, mid).join(" ") : scene.description;
      const partB = sentences.length > 1 ? sentences.slice(mid).join(" ") : scene.description;
      const secA = Math.max(2, Math.floor(totalSec / 2)), secB = Math.max(2, totalSec - secA);
      const id = Math.max(Date.now(), ...scenes.map(item => item.id)) + 1;
      const first: Scene = { ...scene, title: scene.title + " (1)", duration: formatDuration(secA), description: partA, ttsAudioId: undefined, ttsAudioUrl: undefined, captions: undefined };
      const second: Scene = { ...scene, id, title: scene.title + " (2)", duration: formatDuration(secB), description: partB, ttsAudioId: undefined, ttsAudioUrl: undefined, captions: undefined };
      next.splice(index, 1, first, second); commit(next); setActiveScene(id); setNotice("Scene split into two parts.");
    } else if (action === "merge-next") {
      if (index >= scenes.length - 1) { setSceneContextMenu(null); return; }
      const following = scenes[index + 1];
      const merged: Scene = { ...scene, title: (scene.title + " + " + following.title).slice(0, 100),
        duration: formatDuration(durationSeconds(scene.duration) + durationSeconds(following.duration)),
        description: [scene.description, following.description].filter(Boolean).join(" "),
        ttsAudioId: undefined, ttsAudioUrl: undefined, captions: undefined };
      next.splice(index, 2, merged); commit(next); setActiveScene(merged.id); setNotice("Adjacent scenes merged.");
    } else if (action === "move-earlier" || action === "move-later") {
      const target = index + (action === "move-earlier" ? -1 : 1);
      if (target < 0 || target >= scenes.length) { setSceneContextMenu(null); return; }
      [next[index], next[target]] = [next[target], next[index]];
      commit(next); setActiveScene(sceneId); setNotice("Scene order updated.");
    } else if (action === "delete") {
      if (scenes.length <= 1) { setNotice("A project must contain at least one scene."); setSceneContextMenu(null); return; }
      if (scene.assetUrl?.startsWith("blob:")) URL.revokeObjectURL(scene.assetUrl);
      void deleteSceneMedia(currentProjectId, sceneId).catch(() => setNotice("Scene deleted, but its saved media could not be cleared from this browser."));
      setLocalMediaFiles(current => { const copy = { ...current }; delete copy[sceneId]; return copy; });
      setLocalAudioFiles(current => { const copy = { ...current }; delete copy[sceneId]; return copy; });
      next.splice(index, 1); commit(next); setActiveScene(next[Math.max(0, index - 1)].id); setNotice("Scene deleted.");
    }
    setSceneContextMenu(null);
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
    setScenes((current) => current.map((scene) => scene.id === activeScene ? { ...scene, ...patch } : scene));
  }

  function undo() {
    if (editTimerRef.current) clearTimeout(editTimerRef.current);
    editTimerRef.current = null;
    editGroupRef.current = false;
    if (!history.length) return;
    setFuture((items) => [scenes, ...items]);
    setScenes(history[history.length - 1]);
    setHistory((items) => items.slice(0, -1));
  }

  function redo() {
    if (editTimerRef.current) clearTimeout(editTimerRef.current);
    editTimerRef.current = null;
    editGroupRef.current = false;
    if (!future.length) return;
    setHistory((items) => [...items, scenes]);
    setScenes(future[0]);
    setFuture((items) => items.slice(1));
  }

  async function duplicateScene() {
    if (!selected) return;
    const id = Math.max(...scenes.map((scene) => scene.id)) + 1;
    let copiedMedia: Awaited<ReturnType<typeof copySceneMedia>> = [];
    try {
      copiedMedia = await copySceneMedia(currentProjectId, selected.id, id);
    } catch (error) {
      setNotice(error instanceof Error ? `Could not duplicate attached media: ${error.message}` : "Could not duplicate attached media. Try again.");
      return;
    }

    const files = copiedMedia.map(record => ({
      kind: record.kind,
      file: new File([record.blob], record.fileName, { type: record.mimeType })
    }));
    const visualFile = files.find(item => item.kind === "image" || item.kind === "video")?.file;
    const audioFile = files.find(item => item.kind === "audio")?.file;
    const mediaPatch: Partial<Scene> = {};
    if (visualFile) {
      setLocalMediaFiles(current => ({ ...current, [id]: visualFile }));
      mediaPatch.assetUrl = URL.createObjectURL(visualFile);
      mediaPatch.assetName = visualFile.name;
    }
    if (audioFile) {
      setLocalAudioFiles(current => ({ ...current, [id]: audioFile }));
      mediaPatch.ttsAudioUrl = URL.createObjectURL(audioFile);
      mediaPatch.ttsAudioId = undefined;
      mediaPatch.ttsVoice = audioFile.name;
    }

    const copy = { ...selected, ...mediaPatch, id, title: `${selected.title} copy` };
    const next = [...scenes];
    next.splice(activeIndex + 1, 0, copy);
    commit(next);
    setActiveScene(id);
    setNotice(copiedMedia.length ? "Scene duplicated with its saved media." : "Scene duplicated.");
  }

  function deleteScene() {
    if (scenes.length <= 1) { setNotice("A project must contain at least one scene."); return; }
    if (selected?.assetUrl?.startsWith("blob:")) URL.revokeObjectURL(selected.assetUrl);
    void deleteSceneMedia(currentProjectId, activeScene).catch(() => setNotice("Scene deleted, but its saved media could not be cleared from this browser."));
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

  async function handleBackgroundMusic(file?: File) {
    if (!file) return;
    const projectId = currentProjectId;
    try {
      await saveProjectMusic(projectId, file);
      if (currentProjectId === projectId) {
        setBgMusicFile(file);
        setCloudMusicSynced(false);
        setNotice(`Background music "${file.name}" attached and saved for this project.`);
      }
    } catch (error) {
      if (currentProjectId === projectId) {
        setNotice(error instanceof Error ? error.message : "Could not save background music in this browser.");
      }
    }
  }

  async function clearBackgroundMusic() {
    const projectId = currentProjectId;
    try {
      if (cloudProjectId) await deleteCloudProjectMusic(cloudProjectId);
      await deleteProjectMusic(projectId);
      if (currentProjectId === projectId) {
        setBgMusicFile(undefined);
        setCloudMusicSynced(false);
        setNotice("Background music removed from this project.");
      }
    } catch (error) {
      if (currentProjectId === projectId) {
        setNotice(error instanceof Error ? error.message : "Could not remove saved background music.");
      }
    }
  }

  async function handleAsset(file?: File, kind: "image" | "video" | "audio" = "image") {
    if (!file || !selected) return;
    const projectId = currentProjectId;
    const sceneId = selected.id;
    try {
      await saveLocalMedia(projectId, sceneId, kind, file);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not save this file in this browser. Check available storage and try again.");
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    if (kind === "audio") {
      setLocalAudioFiles(current => ({ ...current, [sceneId]: file }));
      updateSelected({ ttsAudioUrl: previewUrl, ttsAudioId: undefined, ttsVoice: file.name });
      setNotice(`Narration audio "${file.name}" attached and saved for this project.`);
      return;
    }
    if (selected.assetUrl?.startsWith("blob:")) URL.revokeObjectURL(selected.assetUrl);
    setLocalMediaFiles(current => ({ ...current, [sceneId]: file }));
    updateSelected({ assetName: file.name, assetUrl: previewUrl, generatedImageId: undefined, kind, layout: selected.layout ?? "split-media" });
    setNotice(`${file.name} attached and saved for this project.`);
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
        ttsAudioUrl: data.audioUrl,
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
        const syncedDuration = formatDuration(Math.max(3, Math.ceil(Number(data.durationSeconds || 4))));
        setScenes(current => current.map(s => s.id === scene.id ? {
          ...s,
          ttsAudioId: data.ttsAudioId,
          ttsAudioUrl: data.audioUrl,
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
      if (okCount > 0) setNotice(`Generated & synced neural voiceover for ${okCount} scenes.`);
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

  async function runCloudLectureAnalysis() {
    if (directorPrompt.trim().length < 80) {
      setNotice("Paste at least 80 characters of lecture text for structured analysis.");
      return;
    }
    setCloudAnalysisBusy(true);
    setCloudAnalysis(null);
    try {
      const result = await analyzeCloudLectureText({
        text: directorPrompt,
        language: directorLanguage === "ar" ? "ar" : "en",
        maxScenes: directorScenesCount,
        teachingLevel: "general learners",
        provider: cloudAnalysisProvider,
      });
      setCloudAnalysis(result);
      setNotice(`Lecture analysis completed with ${result.provider || cloudAnalysisProvider}. Review the storyboard before applying it.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Cloud lecture analysis failed.");
    } finally {
      setCloudAnalysisBusy(false);
    }
  }

  function applyCloudAnalysisStoryboard() {
    if (!cloudAnalysis) return;
    const baseId = Math.max(0, ...scenes.map(scene => scene.id));
    const proposed: Scene[] = cloudAnalysis.scenes.map((item, index) => {
      const visualType = item.layout;
      const kind: SceneKind = visualType === "image" ? "image"
        : visualType === "diagram" ? "diagram"
        : visualType === "title" ? "title"
        : visualType === "quote" ? "caption" : "text";
      const layout: SceneLayout = visualType === "title" ? "hero-title"
        : visualType === "diagram" ? "diagram-visual"
        : visualType === "image" ? "split-media"
        : visualType === "quote" ? "quote-spotlight" : "recap-checklist";
      return {
        id: baseId + index + 1,
        title: item.title,
        duration: formatDuration(item.durationMs / 1000),
        kind,
        layout,
        description: item.script,
        visualText: item.caption || item.title,
        bullets: item.bullets,
        mediaQuery: item.visualBrief,
        background: "navy",
        transition: "fade",
        accentColor: "#82aaff",
      };
    });
    if (!proposed.length) return;
    commit(proposed);
    setActiveScene(proposed[0].id);
    setCloudAnalysis(null);
    setShowDirectorModal(false);
    setNotice(`Applied ${proposed.length} analyzed teaching scenes. Review the visual briefs before adding media.`);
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
          voice: selectedVoice,
          sceneCount: directorScenesCount,
          autoMedia: directorAutoMedia,
          aspectRatio,
          useAiImages: directorUseAiImages,
          autoVoice: directorAutoVoice
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "AI Director failed.");
      commit(data.scenes);
      setProjectName(data.projectName || "AI Produced Video");
      setActiveScene(data.scenes[0].id);
      setPlaying(false);
      setShowDirectorModal(false);
      const warnSuffix = data.warnings?.length ? ` (${data.warnings[0]})` : "";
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

  function downloadLectureArtifact(fileName: string, content: string, mimeType: string) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    anchor.rel = "noopener";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  function downloadProjectManifest() {
    const manifest = buildLectureProjectManifest({ name: projectName, aspectRatio, quality: exportQuality, showCaptions, scenes });
    downloadLectureArtifact(`${projectName.replace(/[^a-z0-9-_]+/gi, "-") || "lecture"}-manifest.json`, JSON.stringify(manifest, null, 2), "application/json");
    setNotice("Portable project manifest downloaded. Temporary and local media URLs are not included.");
  }

  function downloadMediaCredits() {
    const credits = buildLectureMediaCredits(scenes, projectName);
    downloadLectureArtifact(`${projectName.replace(/[^a-z0-9-_]+/gi, "-") || "lecture"}-media-credits.txt`, credits, "text/plain;charset=utf-8");
    setNotice("Media credits downloaded.");
  }

  function downloadProject() {
    const portableScenes = sanitizeScenesForStorage(scenes);
    const payload = { app: "Lecture Studio", schemaVersion: 1, name: projectName, aspectRatio, quality: exportQuality, showCaptions, musicVolume, mode: "assisted", scenes: portableScenes, exportedAt: new Date().toISOString() };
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
        setScenes(data.scenes.map((scene: Scene) => scene.assetUrl?.startsWith("blob:") ? { ...scene, assetUrl: undefined } : scene));
        setLocalMediaFiles({});
        setLocalAudioFiles({});
        setProjectName(typeof data.name === "string" ? data.name : file.name.replace(/\.lecture\.json$/i, ""));
        if (["16:9", "9:16", "1:1"].includes(data.aspectRatio)) setAspectRatio(data.aspectRatio);
        setActiveScene(data.scenes[0].id);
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
    const qualityIssues = inspectLecturePlan(scenes);
    const blockingIssues = qualityIssues.filter(issue => issue.severity === "error");
    if (blockingIssues.length) {
      setNotice(`Export blocked: ${blockingIssues[0].message}`);
      setShowExportModal(true);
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
        if (scenes.some(scene => scene.id === Number(sceneId))) {
          form.append(`asset-${sceneId}`, file, file.name);
        }
      }
      for (const [sceneId, file] of Object.entries(localAudioFiles)) {
        if (scenes.some(scene => scene.id === Number(sceneId))) {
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
  const selectedTheme = selected?.themeId ? getLessonTheme(selected.themeId) : undefined;
  const accent = selectedTheme?.accent ?? selected?.accentColor ?? "#82aaff";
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
          <button className="icon-button" aria-label="Help" title="Help" onClick={() => setNotice("Upload lectures or paste a script on the left, apply Canva templates, sync voices, and export MP4.")}><CircleHelp size={17} /></button>
          <button className="beautifier-launch" disabled={cloudSaveBusy} onClick={() => void saveProjectToCloud()}><CloudDownload size={15}/>{cloudSaveBusy ? " Syncing…" : " Save to cloud"}</button>
          <button className="beautifier-launch" onClick={() => setShowProjectsModal(true)}><FolderKanban size={15}/> Projects</button>
          <button className="beautifier-launch director-launch" onClick={() => setShowDirectorModal(true)}><Sparkles size={15}/> AI Director</button>
          <button className="beautifier-launch" onClick={() => setShowAssistantModal(true)}><MessageSquarePlus size={15}/> AI Assistant</button>
          <button className="beautifier-launch" onClick={() => setShowBridgeModal(true)}><Bot size={15}/> ChatGPT Bridge</button>
          <button className="beautifier-launch" onClick={() => setShowBeautifier(true)}><BookOpenText size={15}/> Lecture Beautifier</button>
          <button className="beautifier-launch settings-launch" onClick={() => setShowSettingsModal(true)} title="Open all studio settings"><Settings2 size={15}/> Settings</button>
           <button className="icon-button" title="Open project backup" onClick={() => projectInputRef.current?.click()}><FolderOpen size={16}/></button>
          <button className="share-button" onClick={() => isExporting ? void exportVideo() : setShowExportModal(true)}>
            <Share2 size={14} /> {isExporting ? `Cancel (${exportProgress}%)` : "Export & Publish"}
          </button>
        </div>
      </header>

      {showBeautifier ? <LectureBeautifierWorkspace onBack={() => setShowBeautifier(false)} /> : <>
      <div className="workspace">
        <aside className="left-panel">
          <DocumentReader onCreateStoryboard={applyGeneratedStoryboard} onAutoProduceProject={applyAutoProducedProject} />
          <div className="panel-heading"><span>CANVA STUDIO TOOLS</span><MoreHorizontal size={17} /></div>
          <button className="nav-item selected" onClick={() => setShowTemplatesModal(true)}><LayoutTemplate size={17} /> Scene templates</button>
          <button className="nav-item" onClick={() => mediaRef.current?.click()}><FolderOpen size={17} /> Import photo / video</button>
          <button className="nav-item" onClick={() => setShowMediaLibrary(true)}><Library size={17} /> Free stock library</button>
          <button className="nav-item" onClick={() => void voiceAllScenes(false)} disabled={ttsBusy}><Volume2 size={17} /> {ttsBusy ? "Generating voices…" : "Voice all scenes (Natural TTS)"}</button>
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
            <div ref={canvasRef} key={`${selected?.id}-${transitionKey}`} dir={selectedRtl ? "rtl" : "ltr"} className={`${canvasClass} canvas-${selected?.background ?? "navy"} transition-${selected?.transition ?? "fade"}`} style={{ transform: `scale(${zoom / 68})`, textAlign: selected?.textAlign === "center" ? "center" : undefined, ...(selectedTheme ? { background: selectedTheme.background, color: selectedTheme.foreground, borderColor: selectedTheme.rule } : {}) }}>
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
                  {resolvedLayout === "diagram-visual" || selected?.kind === "diagram" ? (
                    <div className="canvas-diagram-grid">
                      {selectedBullets.slice(0, 3).map((b, i) => (
                        <div key={i} className={`canvas-diagram-box ${playing && i === liveActiveStep ? "active-step" : ""}`} style={{ borderColor: selectedTheme?.diagramPalette[i % selectedTheme.diagramPalette.length] ?? accent }}><b style={{ color: selectedTheme?.diagramPalette[i % selectedTheme.diagramPalette.length] ?? accent }}>{i + 1}</b><span>{b}</span></div>
                      ))}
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
              {selected?.layers?.filter(layer => layer.visible !== false).sort((a, b) => a.zIndex - b.zIndex).map(layer => (
                <div key={layer.id}
                  onPointerDown={event => {
                    if (layer.locked) return;
                    event.preventDefault();
                    event.stopPropagation();
                    event.currentTarget.setPointerCapture(event.pointerId);
                  }}
                  onPointerMove={event => {
                    if (layer.locked || !event.currentTarget.hasPointerCapture(event.pointerId) || !canvasRef.current) return;
                    const point = layerPositionFromPointer(event.clientX, event.clientY, canvasRef.current.getBoundingClientRect());
                    updateSelected({ layers: (selected.layers ?? []).map(item => item.id === layer.id ? { ...item, ...point } : item) });
                  }}
                  onPointerUp={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }}
                  onPointerCancel={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }}
                  tabIndex={layer.locked ? -1 : 0}
                  onKeyDown={event => {
                    if (layer.locked || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
                    event.preventDefault();
                    const point = nudgeVisualLayer(layer, event.key as "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown", event.shiftKey ? 5 : 1);
                    updateSelected({ layers: (selected.layers ?? []).map(item => item.id === layer.id ? { ...item, ...point } : item) });
                  }}
                  title={layer.locked ? "Layer locked" : "Drag to reposition or focus and use arrow keys"}
                  style={{
                    position: "absolute", left: `${layer.x}%`, top: `${layer.y}%`,
                    width: `${layer.width}%`, minHeight: `${layer.height}%`,
                    transform: `translate(-50%, -50%) rotate(${layer.rotation}deg)`,
                    display: "flex", alignItems: "center", justifyContent: layer.align === "start" ? "flex-start" : layer.align === "end" ? "flex-end" : "center",
                    boxSizing: "border-box", padding: "0.35em 0.55em", borderRadius: layer.kind === "callout" ? 12 : 4,
                    color: layer.color, backgroundColor: layer.backgroundColor, opacity: layer.opacity,
                    fontSize: `clamp(10px, ${layer.fontSize / 12}cqw, 42px)`, fontWeight: layer.kind === "callout" ? 800 : 600,
                    textAlign: layer.align === "start" ? "left" : layer.align === "end" ? "right" : "center",
                    whiteSpace: "pre-wrap", overflowWrap: "anywhere", zIndex: 20 + layer.zIndex,
                    cursor: layer.locked ? "default" : "grab", touchAction: "none", pointerEvents: "auto", userSelect: "none"
                  }}>{layer.text}</div>
              ))}
              <div className="canvas-shape shape-one" /><div className="canvas-shape shape-two" />
            </div>
          </div>
          <div className="playback-bar">
            <div className="playback-left">
              <button className="icon-button small" onClick={() => movePlaybackScene(-1)} disabled={activeIndex === 0} aria-label="Previous scene" title="Previous scene"><SkipBack size={14} /></button>
              <button className="icon-button small" onClick={() => seekCurrentScene(-10)} aria-label="Back 10 seconds" title="Back 10 seconds"><Rewind size={14} /></button>
              <button className="play-button" onClick={() => void playSyncedFullLesson()} disabled={ttsBusy} aria-label={playing ? "Pause preview" : "Play synced preview"}>
                {ttsBusy ? <LoaderCircle size={13} className="reader-spin" /> : playing ? <Square size={13} fill="currentColor" /> : <Play size={14} fill="currentColor" />}
              </button>
              <button className="icon-button small" onClick={() => seekCurrentScene(10)} aria-label="Forward 10 seconds" title="Forward 10 seconds"><FastForward size={14} /></button>
              <button className="icon-button small" onClick={() => movePlaybackScene(1)} disabled={activeIndex >= scenes.length - 1} aria-label="Next scene" title="Next scene"><SkipForward size={14} /></button>
              <button className="icon-button small" onClick={stopLessonPreview} aria-label="Stop preview and return to first scene" title="Stop preview"><CircleStop size={14} /></button>
              <span className="timecode">{playing ? "PLAYING SYNCED" : "READY"} <i>·</i> {formatDuration(elapsedBeforeSelected + sceneElapsedSec)} <i>/</i> {duration}</span>
            </div>
            <div className="playback-track"><span style={{ width: `${playbackPercent}%` }} /></div>
            <span className="timecode" title={nextScene?.title || "End of queue"}>{activeIndex + 1}/{scenes.length} <i>·</i> {nextScene ? `NEXT: ${nextScene.title}` : "END OF QUEUE"}</span>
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
              <label className="field-label">Spoken narration script</label><textarea dir={selectedRtl ? "rtl" : "ltr"} className="notes-field" value={selected.description} onChange={(event) => updateSelected({ description: event.target.value, ttsAudioId: undefined, ttsAudioUrl: undefined, ttsVoice: undefined, audioDurationSec: undefined, captions: undefined })} rows={4} />
              <label className="field-label">Natural neural voice</label>
              <select className="studio-select" value={selected.narrationVoice ?? selectedVoice} onChange={(e) => updateSelected({ narrationVoice: e.target.value, ttsAudioId: undefined, ttsAudioUrl: undefined, captions: undefined, audioDurationSec: undefined })}>
                {VOICE_OPTIONS.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
              </select>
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
              <div className="scene-action-grid" style={{ marginTop: 8 }}>
                <button onClick={() => void previewSelectedVoice()} disabled={voicePreviewBusy || ttsBusy}>{voicePreviewBusy ? <LoaderCircle size={14} className="reader-spin" /> : <Play size={14} />}Preview voice</button>
                <button onClick={() => void generateSceneVoice()} disabled={ttsBusy || !selected.description.trim()}>{ttsBusy ? <LoaderCircle size={14} className="reader-spin" /> : <Volume2 size={14} />}{selected.ttsAudioUrl ? "Regenerate voice" : "Generate voice"}</button>
                <button onClick={() => void playSingleSceneVoice()} disabled={ttsBusy || !selected.ttsAudioUrl && !selected.description.trim()}><Play size={14} />Listen</button>
                <button onClick={() => { commit(scenes.map(scene => ({ ...scene, narrationVoice: selected.narrationVoice ?? selectedVoice, narrationRate: selected.narrationRate ?? selectedRate, narrationPitch: selected.narrationPitch ?? selectedPitch }))); setNotice("Voice settings applied to all scenes. Existing recordings are preserved; use Regenerate all to apply the new settings to every scene."); }}><Check size={14} />Apply to all scenes</button>
                <button onClick={() => void voiceAllScenes(false)} disabled={ttsBusy}><AudioLines size={14} />Regenerate all</button>
                <button onClick={() => updateSelected({ ttsAudioId: undefined, ttsAudioUrl: undefined, ttsVoice: undefined, audioDurationSec: undefined, captions: undefined })} disabled={!selected.ttsAudioUrl && !selected.ttsAudioId}><X size={14} />Remove voice</button>
                <button onClick={() => setShowMediaLibrary(true)}><Library size={14} />Stock media</button>
                <button onClick={() => void generateAiImageForSelected()} disabled={aiImageBusy}>{aiImageBusy ? <LoaderCircle size={14} className="reader-spin" /> : <WandSparkles size={14} />}AI image</button>
              </div>
              {selected.assetUrl && selected.kind !== "audio" && (
                <label className="field-label">Overlay darkness ({Math.round(overlayAlpha * 100)}%)
                  <input type="range" min={10} max={85} value={Math.round(overlayAlpha * 100)} onChange={(e) => updateSelected({ overlayOpacity: Number(e.target.value) / 100 })} />
                </label>
              )}
              {selected.ttsVoice && <div className="attached-asset"><AudioLines size={14} /><span>Voice: {selected.ttsVoice} ({selected.audioDurationSec ?? "?"}s)</span></div>}
              {selected.assetName && <div className="attached-asset"><FileImage size={14} /><span>{selected.assetName}</span><button onClick={() => { if (selected.assetUrl?.startsWith("blob:")) URL.revokeObjectURL(selected.assetUrl); setLocalMediaFiles(current => { const next = { ...current }; delete next[selected.id]; return next; }); updateSelected({ assetName: undefined, assetUrl: undefined, generatedImageId: undefined, assetSourceUrl: undefined, assetProvider: undefined, assetLicense: undefined, assetLicenseUrl: undefined, assetAuthor: undefined }); }} aria-label="Remove attached file"><X size={14} /></button></div>}
            </div>

            <div className="inspector-section">
              <div className="section-label">VISUAL LAYERS</div>
              <div className="scene-action-grid">
                <button onClick={() => updateSelected({ layers: [...(selected.layers ?? []), { id: `layer-${Date.now()}`, kind: "text", text: "Add your text", x: 50, y: 82, width: 58, height: 10, fontSize: 28, color: "#ffffff", backgroundColor: "transparent", opacity: 1, rotation: 0, zIndex: selected.layers?.length ?? 0, align: "center", visible: true, locked: false }] })}><Plus size={14} />Add text</button>
                <button onClick={() => updateSelected({ layers: [...(selected.layers ?? []), { id: `callout-${Date.now()}`, kind: "callout", text: "Key idea", x: 50, y: 72, width: 42, height: 12, fontSize: 25, color: "#ffffff", backgroundColor: "#3159c9", opacity: 1, rotation: 0, zIndex: selected.layers?.length ?? 0, align: "center", visible: true, locked: false }] })}><Plus size={14} />Add callout</button>
              </div>
              {(selected.layers ?? []).slice().sort((a,b) => a.zIndex-b.zIndex).map((layer, index, ordered) => (
                <div key={layer.id} className="assistant-proposal" style={{ marginTop: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <strong>{layer.kind === "callout" ? "Callout" : "Text layer"} {index + 1}</strong>
                    <div style={{ display: "flex", gap: 4 }}>
                      <button className="media-library-close" disabled={index === 0} onClick={() => { const next = [...ordered]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; updateSelected({ layers: next.map((item, i) => ({ ...item, zIndex: i })) }); }} aria-label="Move layer backward"><ArrowDown size={13}/></button>
                      <button className="media-library-close" disabled={index === ordered.length - 1} onClick={() => { const next = [...ordered]; [next[index + 1], next[index]] = [next[index], next[index + 1]]; updateSelected({ layers: next.map((item, i) => ({ ...item, zIndex: i })) }); }} aria-label="Move layer forward"><ArrowUp size={13}/></button>
                      <button className="media-library-close" onClick={() => updateSelected({ layers: (selected.layers ?? []).filter(item => item.id !== layer.id) })} aria-label="Delete layer"><Trash2 size={13}/></button>
                    </div>
                  </div>
                  <label className="field-label">Text</label>
                  <textarea className="notes-field" rows={2} value={layer.text} onChange={e => updateSelected({ layers: (selected.layers ?? []).map(item => item.id === layer.id ? { ...item, text: e.target.value } : item) })}/>
                  <div className="director-grid" style={{ gridTemplateColumns: "1fr 1fr", marginTop: 8 }}>
                    <label>Horizontal position ({Math.round(layer.x)}%)
                      <input type="range" min="0" max="100" value={layer.x} onChange={e => updateSelected({ layers: (selected.layers ?? []).map(item => item.id === layer.id ? { ...item, x: Number(e.target.value) } : item) })}/>
                    </label>
                    <label>Vertical position ({Math.round(layer.y)}%)
                      <input type="range" min="0" max="100" value={layer.y} onChange={e => updateSelected({ layers: (selected.layers ?? []).map(item => item.id === layer.id ? { ...item, y: Number(e.target.value) } : item) })}/>
                    </label>
                    <label>Font size
                      <input type="range" min="12" max="64" value={layer.fontSize} onChange={e => updateSelected({ layers: (selected.layers ?? []).map(item => item.id === layer.id ? { ...item, fontSize: Number(e.target.value) } : item) })}/>
                    </label>
                    <label>Opacity
                      <input type="range" min="0" max="100" value={Math.round(layer.opacity * 100)} onChange={e => updateSelected({ layers: (selected.layers ?? []).map(item => item.id === layer.id ? { ...item, opacity: Number(e.target.value) / 100 } : item) })}/>
                    </label>
                  </div>
                  <div className="director-grid" style={{ gridTemplateColumns: "1fr 1fr", marginTop: 8 }}>
                    <label>Text color<input type="color" value={/^#[0-9a-f]{6}$/i.test(layer.color) ? layer.color : "#ffffff"} onChange={e => updateSelected({ layers: (selected.layers ?? []).map(item => item.id === layer.id ? { ...item, color: e.target.value } : item) })}/></label>
                    <label>Background<input type="color" value={/^#[0-9a-f]{6}$/i.test(layer.backgroundColor) ? layer.backgroundColor : "#3159c9"} onChange={e => updateSelected({ layers: (selected.layers ?? []).map(item => item.id === layer.id ? { ...item, backgroundColor: e.target.value } : item) })}/></label>
                  </div>
                </div>
              ))}
              <p className="muted-small">Layers are saved with the scene and included in Remotion MP4 export.</p>
            </div>

            <div className="inspector-section">
              <div className="section-label">BACKGROUND MUSIC</div>
              <div className="scene-action-grid">
                <button onClick={() => bgMusicInputRef.current?.click()}><Music2 size={14} />{bgMusicFile ? "Change music" : "Add music"}</button>
                <button onClick={() => void clearBackgroundMusic()} disabled={!bgMusicFile}><X size={14} />Clear music</button>
              </div>
              {bgMusicFile && (
                <label className="field-label">Music volume ({Math.round(musicVolume * 100)}%)
                  <input type="range" min={5} max={80} value={Math.round(musicVolume * 100)} onChange={(e) => setMusicVolume(Number(e.target.value) / 100)} />
                </label>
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

      <section className="timeline-panel">
        <div className="timeline-header">
          <div className="timeline-title"><Film size={16} /><strong>Timeline</strong><span className="timeline-badge">EDIT</span><span className="timeline-total">{scenes.length} scenes · {duration}</span></div>
          <div className="timeline-actions">
            <button className="icon-button small" title="Split selected scene" onClick={splitSelectedScene}><Scissors size={15} /></button>
            <button className="icon-button small" title="Merge with next scene" onClick={mergeWithNextScene} disabled={activeIndex >= scenes.length - 1}><Merge size={15} /></button>
            <button className="icon-button small" title="Attach narration audio" onClick={() => audioRef.current?.click()}><Music2 size={15} /></button>
            <button className="icon-button small" title="Zoom out" onClick={() => setZoom(Math.max(40, zoom - 5))}><ZoomOut size={15} /></button>
            <button className="icon-button small" title="Zoom in" onClick={() => setZoom(Math.min(100, zoom + 5))}><ZoomIn size={15} /></button>
          </div>
        </div>
        <div className="timeline-body">
          <div className="track-labels"><div><Film size={14} /> Video</div><div><Captions size={14} /> Captions</div><div><FileAudio size={14} /> Audio</div></div>
          <div className="tracks">
                        <div className="track-row video-track">
              {scenes.map((scene, index) => {
                const displayDuration = timelineTrimPreview?.sceneId === scene.id ? timelineTrimPreview.duration : scene.duration;
                return (
                  <button key={scene.id} onClick={() => setActiveScene(scene.id)} onContextMenu={event => { event.preventDefault(); setActiveScene(scene.id); setSceneContextMenu({ sceneId: scene.id, x: event.clientX, y: event.clientY }); }} className={activeScene === scene.id ? "clip active" : "clip"} style={{ flex: durationSeconds(displayDuration), position: "relative" }}>
                    <span>{String(index + 1).padStart(2, "0")}</span><strong>{scene.title}</strong><small>{displayDuration}</small>
                    <span
                      aria-hidden="true"
                      title="Drag the right edge to adjust scene duration"
                      className="clip-trim-handle"
                      style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: 12, cursor: "ew-resize", touchAction: "none", zIndex: 5, background: "linear-gradient(90deg, transparent, rgba(30,55,95,.28))" }}
                      onPointerDown={event => {
                        event.preventDefault(); event.stopPropagation();
                        const initialMs = durationSeconds(scene.duration) * 1000;
                        timelineTrimRef.current = { sceneId: scene.id, pointerId: event.pointerId, startX: event.clientX, initialMs, nextMs: initialMs };
                        event.currentTarget.setPointerCapture(event.pointerId);
                      }}
                      onPointerMove={event => {
                        const drag = timelineTrimRef.current;
                        if (!drag || drag.sceneId !== scene.id || drag.pointerId !== event.pointerId) return;
                        const minimumMs = scene.audioDurationSec && scene.audioDurationSec > 0 ? Math.ceil(scene.audioDurationSec * 1000 + 350) : 1000;
                        const nextMs = resizeTimelineClipDurationMs(drag.initialMs, event.clientX - drag.startX, zoom, 1000, minimumMs, 1800000);
                        drag.nextMs = nextMs;
                        setTimelineTrimPreview({ sceneId: scene.id, duration: formatDuration(Math.round(nextMs / 1000)) });
                      }}
                      onPointerUp={event => {
                        const drag = timelineTrimRef.current;
                        if (!drag || drag.sceneId !== scene.id || drag.pointerId !== event.pointerId) return;
                        timelineTrimRef.current = null;
                        setTimelineTrimPreview(null);
                        const nextDuration = formatDuration(Math.round(drag.nextMs / 1000));
                        if (nextDuration !== scene.duration) commit(scenes.map(item => item.id === scene.id ? { ...item, duration: nextDuration } : item));
                        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
                      }}
                      onPointerCancel={event => {
                        const drag = timelineTrimRef.current;
                        if (drag?.sceneId === scene.id && drag.pointerId === event.pointerId) { timelineTrimRef.current = null; setTimelineTrimPreview(null); }
                        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
                      }}
                      onClick={event => event.stopPropagation()}
                    />
                  </button>
                );
              })}
              <button className="track-add" onClick={() => addScene("text")}><Plus size={16} /></button>
            </div>
            <div className="track-row text-track">{scenes.map((scene) => <button key={scene.id} className="text-clip" onClick={() => setActiveScene(scene.id)}><Type size={13} />{scene.captions?.length ? `${scene.captions.length} cues` : scene.visualText || scene.title}</button>)}</div>
            <div className="track-row audio-track">{scenes.map((scene) => <button key={scene.id} className="audio-clip" onClick={() => setActiveScene(scene.id)}><AudioLines size={14} />{scene.ttsVoice || (scene.kind === "audio" ? scene.assetName : "") || "No voice"}<span>{scene.ttsAudioUrl ? "Synced" : "—"}</span></button>)}</div>
          </div>
        </div>
      </section>
      {sceneContextMenu && (() => {
        const index = scenes.findIndex(scene => scene.id === sceneContextMenu.sceneId);
        const scene = scenes[index];
        return scene ? <SceneClipContextMenu sceneId={scene.id} x={sceneContextMenu.x} y={sceneContextMenu.y}
          canMoveEarlier={index > 0} canMoveLater={index < scenes.length - 1}
          canMergeNext={index >= 0 && index < scenes.length - 1} canDelete={scenes.length > 1}
          canSplit={durationSeconds(scene.duration) >= 4}
          onClose={() => setSceneContextMenu(null)} onAction={handleSceneContextAction} /> : null;
      })()}

      <div className="tool-dock">{toolItems.map(({ label, icon: Icon, hint }) => <button key={label} title={hint} className={activeTool === label ? "dock-tool active" : "dock-tool"} onClick={() => chooseTool(label)}><Icon size={17} /><span>{label}</span></button>)}</div>
      <audio ref={previewAudioRef} src={selectedAudioSrc} preload="auto" hidden />
      <audio ref={preloadAudioRef} src={nextAudioSrc} preload="auto" hidden />
      <input ref={projectInputRef} type="file" accept=".json,.lecture.json,application/json" hidden onChange={event => { importProject(event.target.files?.[0]); event.currentTarget.value = ""; }} />
      <input ref={bgMusicInputRef} type="file" accept="audio/*" hidden onChange={event => { const file = event.target.files?.[0]; void handleBackgroundMusic(file); event.currentTarget.value = ""; }} />
      {isExporting && <div className="upload-toast" role="status"><span>Rendering MP4 · {exportProgress}%</span><div style={{height:4,width:"100%",background:"#dbe4f4",borderRadius:9,overflow:"hidden"}}><i style={{display:"block",height:"100%",width:`${exportProgress}%`,background:"#4169d8"}}/></div><button onClick={exportVideo} aria-label="Cancel export"><X size={15}/></button></div>}
      <input ref={mediaRef} type="file" accept="image/*,video/*" hidden onChange={(event) => { const file = event.target.files?.[0]; handleAsset(file, file?.type.startsWith("video/") ? "video" : "image"); event.currentTarget.value = ""; }} />
      <input ref={audioRef} type="file" accept="audio/*" hidden onChange={(event) => { handleAsset(event.target.files?.[0], "audio"); event.currentTarget.value = ""; }} />
      {showMediaLibrary && <FreeMediaLibrary onClose={() => setShowMediaLibrary(false)} onSelect={attachStockAsset} initialQuery={[selected?.mediaQuery, selected?.title].filter(Boolean).join(" ").slice(0, 100)} />}
      {showCloudSourcesModal && cloudProjectId && <CloudSourceFilesPanel projectId={cloudProjectId} onClose={() => setShowCloudSourcesModal(false)} />}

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
            <div style={{ marginTop: 22 }}>
              <div className="media-library-header" style={{ padding: "8px 0" }}>
                <div><span>LECTURECRAFT EDUCATIONAL PRESETS</span><h3>Lesson structure presets</h3><p>Ready-made teaching patterns for definitions, processes, comparisons and recaps.</p></div>
              </div>
              <div className="templates-grid">
                {SCENE_PRESETS.map(preset => {
                  const theme = getLessonTheme(preset.themeId);
                  return (
                    <div key={preset.id} className="template-card">
                      <div className="template-swatch" style={{ borderColor: theme.accent, background: theme.background, color: theme.foreground }}>
                        <span style={{ color: theme.accent }}>{preset.themeId.replace("-", " ").toUpperCase()}</span>
                        <strong>{preset.name}</strong>
                        <small style={{ color: theme.muted }}>{preset.description}</small>
                      </div>
                      <div className="template-actions">
                        <button type="button" className="beautify-button" onClick={() => applyLessonPreset(preset, false)}>Apply to scene</button>
                        <button type="button" className="media-library-close" onClick={() => applyLessonPreset(preset, true)}>+ Add new</button>
                      </div>
                    </div>
                  );
                })}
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
              <h3>Private cloud connection</h3>
              <CloudConnectionPanel />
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
            {(() => {
              const issues = inspectLecturePlan(scenes);
              const errors = issues.filter(issue => issue.severity === "error");
              const warnings = issues.filter(issue => issue.severity === "warning");
              return (
                <div className="assistant-proposal" style={{ marginTop: 14, marginBottom: 12 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <strong>Pre-export quality review</strong>
                    <span className="muted-small">{errors.length ? `${errors.length} blocking` : warnings.length ? `${warnings.length} suggestions` : "Ready"}</span>
                  </div>
                  {!issues.length ? <p className="muted-small">No automatic storyboard issues were detected.</p> :
                    <div style={{ maxHeight: 180, overflowY: "auto", marginTop: 8 }}>
                      {issues.slice(0, 12).map((issue, index) => (
                        <button key={`${issue.sceneId ?? "project"}-${index}`} onClick={() => {
                          if (issue.sceneId !== undefined) setActiveScene(issue.sceneId);
                          setShowExportModal(false);
                        }} style={{ display: "flex", width: "100%", textAlign: "left", gap: 8, padding: "7px 0", background: "transparent", color: "inherit", border: 0, borderBottom: "1px solid rgba(128,150,180,.18)" }}>
                          <span style={{ color: issue.severity === "error" ? "#dc6464" : "#c18b35" }}>{issue.severity === "error" ? "Blocking" : "Review"}</span>
                          <span>{issue.sceneTitle ? `${issue.sceneTitle}: ` : ""}{issue.message}</span>
                        </button>
                      ))}
                    </div>}
                  <p className="muted-small">Automatic checks only; they do not replace watching the rendered video.</p>
                </div>
              );
            })()}
            <div className="export-hub-actions">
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
            <div className="director-actions" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, marginBottom: 14 }}>
              <button className="beautify-button" disabled={cloudRestoreBusy} onClick={() => void restoreCloudProject()}><CloudDownload size={14} /> {cloudRestoreBusy ? "Restoring cloud project…" : "Restore latest cloud project"}</button>
              <input className="text-field" aria-label="Cloud project ID" placeholder="Or paste a cloud project ID" value={cloudProjectIdInput} onChange={event => setCloudProjectIdInput(event.target.value)} style={{ flex: "1 1 220px", minWidth: 180 }} />
              <button className="media-library-close" disabled={cloudRestoreBusy || !cloudProjectIdInput.trim()} onClick={() => void restoreCloudProject(cloudProjectIdInput)}>Open cloud ID</button>
              {cloudProjectId && <button className="media-library-close" onClick={() => setShowCloudSourcesModal(true)}><FolderOpen size={14} /> Source files</button>}
            </div>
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
            <label className="field-label">Video prompt / command</label>
            <textarea className="notes-field" rows={4} placeholder="مثال: اصنع فيديو تعليمي يشرح دورة الماء في الطبيعة بالعربية في 6 مشاهد مع صور مناسبة وتعليق صوتي واضح" value={directorPrompt} onChange={(e) => setDirectorPrompt(e.target.value)} />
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
            <div className="director-checks">
              <label><input type="checkbox" checked={directorAutoMedia} onChange={(e) => setDirectorAutoMedia(e.target.checked)} /> Auto-attach free stock photos & videos</label>
              <label><input type="checkbox" checked={directorAutoVoice} onChange={(e) => setDirectorAutoVoice(e.target.checked)} /> Generate synced neural voiceover + captions</label>
              <label><input type="checkbox" checked={directorUseAiImages} onChange={(e) => setDirectorUseAiImages(e.target.checked)} /> Use Cloudflare AI images (if configured)</label>
            </div>
            <div className="director-grid" style={{ marginTop: 12 }}>
              <label>Structured analysis provider
                <select className="studio-select" value={cloudAnalysisProvider} onChange={event => setCloudAnalysisProvider(event.target.value as "grok" | "gemini")}>
                  <option value="grok">Grok · instructional analysis</option>
                  <option value="gemini">Gemini · lecture analysis</option>
                </select>
              </label>
              <div style={{ display: "flex", alignItems: "end" }}>
                <button className="media-library-close" style={{ width: "100%" }} onClick={() => void runCloudLectureAnalysis()} disabled={cloudAnalysisBusy}>
                  {cloudAnalysisBusy ? <LoaderCircle size={15} className="reader-spin" /> : <BookOpenText size={15} />}
                  {cloudAnalysisBusy ? "Analyzing lecture…" : "Analyze source & build storyboard"}
                </button>
              </div>
            </div>
            {cloudAnalysis && (
              <div className="assistant-proposal" style={{ marginTop: 12 }}>
                <strong>Lecture analysis · {cloudAnalysis.model}</strong>
                <p><b>Central idea:</b> {cloudAnalysis.analysis.centralIdea}</p>
                <p><b>Learning objectives:</b> {cloudAnalysis.analysis.learningObjectives.slice(0, 5).join(" · ") || "None returned"}</p>
                <p><b>Key concepts:</b> {cloudAnalysis.analysis.keyConcepts.slice(0, 6).map(item => item.term).join(" · ") || "None returned"}</p>
                {cloudAnalysis.analysis.sourceGaps.length > 0 && <p><b>Source gaps to review:</b> {cloudAnalysis.analysis.sourceGaps.slice(0, 4).join(" · ")}</p>}
                <small>{cloudAnalysis.scenes.length} scenes · {cloudAnalysis.diagrams.length} diagrams · AI output requires review</small>
                <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                  <button className="beautify-button" onClick={applyCloudAnalysisStoryboard}><Check size={14} /> Apply storyboard</button>
                  <button className="media-library-close" onClick={() => setCloudAnalysis(null)}>Discard</button>
                </div>
              </div>
            )}
            <div className="director-actions">
              <button className="beautify-button" onClick={runAiDirector} disabled={directorBusy}>{directorBusy ? <LoaderCircle size={15} className="reader-spin" /> : <Sparkles size={15} />}{directorBusy ? "Producing complete video…" : "Generate complete video"}</button>
            </div>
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
