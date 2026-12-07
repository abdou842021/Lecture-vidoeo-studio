"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import DocumentReader, { type GeneratedScene } from "@/components/DocumentReader";
import FreeMediaLibrary, { type FreeMediaAsset } from "@/components/FreeMediaLibrary";
import LectureBeautifierWorkspace from "@/components/LectureBeautifierWorkspace";
import {
  AudioLines, Captions, ChevronDown, ChevronRight, CircleHelp, Clapperboard,
  Clock3, Copy, Download, FileAudio, FileImage, Film, FolderOpen, Grid2X2,
  ImagePlus, Layers3, LayoutDashboard, Library, Link2, LoaderCircle, MoreHorizontal, Music2,
  Play, Plus, Scissors, Settings2, Sparkles, Square, Trash2, Type,
  Volume2, WandSparkles, ZoomIn, ZoomOut, ArrowDown, ArrowUp, Undo2, Redo2,
  X, BookOpenText, Bot, FolderKanban, MessageSquarePlus, Check, Merge
} from "lucide-react";

type SceneKind = "title" | "text" | "diagram" | "image" | "video" | "audio" | "caption";
type DiagramStyle = "flowchart" | "comparison" | "timeline" | "cards";
type AspectRatio = "16:9" | "9:16" | "1:1";
type TransitionKind = "fade" | "slide" | "zoom" | "wipe" | "none";
type CaptionCue = { startMs: number; endMs: number; text: string };

type Scene = {
  id: number;
  title: string;
  duration: string;
  kind: SceneKind;
  diagramType?: DiagramStyle;
  description: string;
  visualText: string;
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
  audioDurationSec?: number;
  captions?: CaptionCue[];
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

const VOICE_OPTIONS = [
  { id: "auto", label: "Auto-detect (Arabic / English)" },
  { id: "ar-SA-ZariyahNeural", label: "العربية — زارية (أنثى)" },
  { id: "ar-SA-HamedNeural", label: "العربية — حامد (ذكر)" },
  { id: "ar-EG-SalmaNeural", label: "العربية المصرية — سلمى" },
  { id: "ar-DZ-AminaNeural", label: "العربية الجزائرية — أمينة" },
  { id: "en-US-AriaNeural", label: "English (US) — Aria" },
  { id: "en-US-GuyNeural", label: "English (US) — Guy" },
  { id: "fr-FR-DeniseNeural", label: "Français — Denise" }
];

const initialScenes: Scene[] = [
  { id: 1, title: "Introduction", duration: "00:12", kind: "title", description: "Introduce the central question and learning objective.", visualText: "Ideas made understandable.", background: "navy", transition: "fade" },
  { id: 2, title: "Core concept", duration: "00:28", kind: "diagram", diagramType: "flowchart", description: "Explain the main idea with a clear visual model.", visualText: "Main concept → supporting ideas", background: "blue", transition: "slide" },
  { id: 3, title: "How it works", duration: "00:34", kind: "image", description: "Break the process into a sequence of simple steps.", visualText: "Step 1  →  Step 2  →  Step 3", background: "light", transition: "zoom" },
  { id: 4, title: "Key takeaways", duration: "00:18", kind: "text", description: "Review the most important points.", visualText: "Remember the essential ideas.", background: "navy", transition: "fade" }
];

const PRESENT_CONTINUOUS_SCENES: Scene[] = [
  { id: 101, title: "Introduction", duration: "00:10", kind: "title", description: "Welcome to our English grammar lesson on the Present Continuous tense. Today we will learn when to use it, how to form sentences, negatives, and questions.", visualText: "Present Continuous Tense", background: "navy", transition: "fade" },
  { id: 102, title: "When Do We Use It?", duration: "00:12", kind: "diagram", diagramType: "cards", description: "Use the Present Continuous for actions happening right now at the moment of speaking, temporary situations around now, and planned near-future arrangements.", visualText: "Actions happening right now", background: "blue", transition: "slide" },
  { id: 103, title: "Sentence Structure", duration: "00:12", kind: "diagram", diagramType: "flowchart", description: "Form the affirmative with the subject, followed by am, is, or are, plus the base verb ending in i-n-g. Use am with I, is with he, she, or it, and are with you, we, or they.", visualText: "Subject + am / is / are + Verb-ing", background: "navy", transition: "zoom" },
  { id: 104, title: "Everyday Examples", duration: "00:11", kind: "text", description: "For example: I am studying English right now. She is reading a book in the library. They are playing football in the park.", visualText: "I am studying · She is reading · They are playing", background: "light", transition: "fade" },
  { id: 105, title: "Negative Form", duration: "00:10", kind: "diagram", diagramType: "comparison", description: "To make a negative sentence, simply add not after am, is, or are. For example: I am not sleeping. He is not watching television.", visualText: "Subject + am / is / are + NOT + Verb-ing", background: "dark", transition: "wipe" },
  { id: 106, title: "Question Form", duration: "00:11", kind: "diagram", diagramType: "timeline", description: "To ask a question, move am, is, or are before the subject. Are you listening carefully? Is she working on the project today?", visualText: "Am / Is / Are + Subject + Verb-ing?", background: "blue", transition: "slide" },
  { id: 107, title: "Conclusion & Review", duration: "00:10", kind: "text", description: "Remember the formula: am, is, or are plus verb-ing. Try writing three sentences describing what is happening around you right now.", visualText: "Practice: What are you doing right now?", background: "navy", transition: "fade" }
];

const toolItems = [
  { label: "Select", icon: LayoutDashboard, hint: "Select and edit an existing scene." },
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

export default function Home() {
  const [projects, setProjects] = useState<SavedProjectRecord[]>([]);
  const [currentProjectId, setCurrentProjectId] = useState("default");
  const [scenes, setScenes] = useState<Scene[]>(initialScenes);
  const [activeScene, setActiveScene] = useState(1);
  const [activeTool, setActiveTool] = useState("Select");
  const [playing, setPlaying] = useState(false);
  const [transitionKey, setTransitionKey] = useState(0);
  const [projectName, setProjectName] = useState("Untitled educational video");
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>("16:9");
  const [showCaptions, setShowCaptions] = useState(true);
  const [musicVolume, setMusicVolume] = useState(0.18);
  const [bgMusicFile, setBgMusicFile] = useState<File | undefined>(undefined);
  const [showBeautifier, setShowBeautifier] = useState(false);
  const [showMediaLibrary, setShowMediaLibrary] = useState(false);
  const [showDirectorModal, setShowDirectorModal] = useState(false);
  const [showBridgeModal, setShowBridgeModal] = useState(false);
  const [showProjectsModal, setShowProjectsModal] = useState(false);
  const [showAssistantModal, setShowAssistantModal] = useState(false);
  const [zoom, setZoom] = useState(68);
  const [notice, setNotice] = useState("");
  const [saveStatus, setSaveStatus] = useState<"loading" | "saving" | "saved" | "error">("loading");
  const [hydrated, setHydrated] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportJobId, setExportJobId] = useState("");
  const [isNarrationSpeaking, setIsNarrationSpeaking] = useState(false);
  const [selectedVoice, setSelectedVoice] = useState("auto");
  const [ttsBusy, setTtsBusy] = useState(false);
  const [aiImageBusy, setAiImageBusy] = useState(false);
  const [directorPrompt, setDirectorPrompt] = useState("");
  const [directorLanguage, setDirectorLanguage] = useState("auto");
  const [directorScenesCount, setDirectorScenesCount] = useState(7);
  const [directorAutoMedia, setDirectorAutoMedia] = useState(true);
  const [directorUseAiImages, setDirectorUseAiImages] = useState(false);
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
  const editGroupRef = useRef(false);
  const editTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const selected = scenes.find((scene) => scene.id === activeScene) ?? scenes[0];
  const totalSeconds = useMemo(() => scenes.reduce((sum, scene) => sum + durationSeconds(scene.duration), 0), [scenes]);
  const duration = formatDuration(totalSeconds);
  const activeIndex = Math.max(0, scenes.findIndex((scene) => scene.id === activeScene));
  const selectedAudioSrc = selected?.ttsAudioUrl || (selected?.kind === "audio" ? selected.assetUrl : undefined);
  const selectedRtl = hasArabicText(`${selected?.visualText ?? ""} ${selected?.description ?? ""} ${selected?.title ?? ""}`);

  useEffect(() => { setTransitionKey((value) => value + 1); }, [activeScene]);

  useEffect(() => {
    setLocalOrigin(window.location.origin);
    return () => { if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel(); };
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    setIsNarrationSpeaking(false);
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
        const newId = `bridge-${projectId}`;
        setCurrentProjectId(newId);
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

  useEffect(() => {
    if (!playing || scenes.length < 1) return;
    const current = scenes.findIndex((scene) => scene.id === activeScene);
    const activeItem = scenes[Math.max(0, current)];
    if (activeItem?.ttsAudioUrl && previewAudioRef.current) {
      previewAudioRef.current.currentTime = 0;
      void previewAudioRef.current.play().catch(() => undefined);
    }
    const wait = Math.max(1, durationSeconds(activeItem?.duration || "00:15")) * 1000;
    const timer = window.setTimeout(() => {
      if (current >= scenes.length - 1) setPlaying(false);
      else setActiveScene(scenes[current + 1].id);
    }, wait);
    return () => window.clearTimeout(timer);
  }, [playing, activeScene, scenes]);

  function createNewProject(preset?: { name: string; scenes: Scene[] }) {
    const id = `proj-${Date.now()}`;
    const newScenes = preset?.scenes ?? [{
      id: Date.now(),
      title: "Introduction",
      duration: "00:15",
      kind: "title",
      description: "Introduce your lesson topic and learning goal clearly.",
      visualText: "New Educational Lesson",
      background: "navy",
      transition: "fade"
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
    setCurrentProjectId(rec.id);
    setProjectName(rec.name);
    setAspectRatio(rec.aspectRatio || "16:9");
    setShowCaptions(rec.showCaptions !== false);
    setMusicVolume(typeof rec.musicVolume === "number" ? rec.musicVolume : 0.18);
    setScenes(rec.scenes.length ? rec.scenes : initialScenes);
    setActiveScene((rec.scenes[0] || initialScenes[0]).id);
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
    setProjects(remaining);
    try {
      localStorage.setItem("lecture-studio-projects-v2", JSON.stringify({ activeId: remaining[0]?.id || "default", items: remaining }));
    } catch { /* ignore */ }
    if (rec.id === currentProjectId) {
      if (remaining.length > 0) openSavedProject(remaining[0]);
      else createNewProject();
    }
  }

  function previewNarration() {
    if (!selected?.description?.trim()) { setNotice("Add narration text to this scene first."); return; }
    if (selected.ttsAudioUrl && previewAudioRef.current) {
      previewAudioRef.current.currentTime = 0;
      void previewAudioRef.current.play().catch(() => setNotice("Could not play generated voice audio."));
      return;
    }
    if (!("speechSynthesis" in window)) { setNotice("This browser does not provide built-in speech synthesis."); return; }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(selected.description);
    utterance.lang = /[\u0600-\u06FF]/.test(selected.description) ? "ar" : "en-US";
    utterance.rate = 0.95;
    utterance.onend = () => setIsNarrationSpeaking(false);
    utterance.onerror = () => { setIsNarrationSpeaking(false); setNotice("The browser could not play this narration preview."); };
    window.speechSynthesis.speak(utterance);
    setIsNarrationSpeaking(true);
  }

  function stopNarrationPreview() {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setIsNarrationSpeaking(false);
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
    const defaults: Record<SceneKind, { title: string; visualText: string; description: string; diagramType?: DiagramStyle }> = {
      title: { title: "Section title", visualText: "Key Question or Concept", description: "Introduce this section and what learners will discover." },
      text: { title: "Concept explanation", visualText: "Core takeaway in one clear line", description: "Explain the concept step-by-step with a concrete example." },
      diagram: { title: "Visual diagram", visualText: "Step 1 · Step 2 · Step 3", description: "First stage leads to transformation, producing the final outcome.", diagramType: "flowchart" },
      image: { title: "Visual scene", visualText: "Illustrated example", description: "Describe what the viewer should focus on in this visual." },
      video: { title: "Video clip", visualText: "Demonstrated in action", description: "Narrate what is happening in the video clip." },
      audio: { title: "Voiceover segment", visualText: "Spoken explanation", description: "Write the full narration script for this segment." },
      caption: { title: "Key quote / caption", visualText: "Important rule to remember", description: "Highlight the key takeaway for students to remember." }
    };
    const d = defaults[kind];
    const scene: Scene = { id, ...d, duration: "00:15", kind, background: "navy", transition: "fade" };
    commit([...scenes, scene]);
    setActiveScene(id);
    setActiveTool("Select");
    setNotice(`${scene.title} added (00:15). Edit its text, media, or voice in the inspector.`);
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
    const nextScene = scenes[activeIndex + 1];
    const combinedSec = durationSeconds(selected.duration) + durationSeconds(nextScene.duration);
    const merged: Scene = {
      ...selected,
      title: `${selected.title} + ${nextScene.title}`.slice(0, 100),
      duration: formatDuration(combinedSec),
      description: [selected.description, nextScene.description].filter(Boolean).join(" "),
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

  function duplicateScene() {
    if (!selected) return;
    const id = Math.max(...scenes.map((scene) => scene.id)) + 1;
    const copy = { ...selected, id, title: `${selected.title} copy` };
    const next = [...scenes];
    next.splice(activeIndex + 1, 0, copy);
    commit(next);
    setActiveScene(id);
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
    updateSelected({ assetName: file.name, assetUrl: previewUrl, generatedImageId: undefined, kind });
    setNotice(`${file.name} attached to "${selected.title}".`);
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
        body: JSON.stringify({ text: target.description, voice: selectedVoice })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Voice generation failed.");
      const syncedDuration = formatDuration(Math.ceil(Number(data.durationSeconds || 5)) + 1);
      setScenes(current => current.map(s => s.id === target.id ? {
        ...s,
        ttsAudioId: data.ttsAudioId,
        ttsAudioUrl: data.audioUrl,
        ttsVoice: data.voice,
        audioDurationSec: data.durationSeconds,
        captions: data.captions,
        duration: syncedDuration
      } : s));
      setNotice(`Synced voiceover (${data.voice}, ${data.durationSeconds}s) generated for "${target.title}".`);
      return data;
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Voice synthesis failed.");
      return null;
    } finally {
      setTtsBusy(false);
    }
  }

  async function voiceAllScenes() {
    setTtsBusy(true);
    let okCount = 0;
    try {
      for (const scene of scenes) {
        if (!scene.description.trim()) continue;
        const res = await fetch("/api/video/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: scene.description, voice: selectedVoice })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || `Voice failed on "${scene.title}"`);
        const syncedDuration = formatDuration(Math.ceil(Number(data.durationSeconds || 5)) + 1);
        setScenes(current => current.map(s => s.id === scene.id ? {
          ...s,
          ttsAudioId: data.ttsAudioId,
          ttsAudioUrl: data.audioUrl,
          ttsVoice: data.voice,
          audioDurationSec: data.durationSeconds,
          captions: data.captions,
          duration: syncedDuration
        } : s));
        okCount += 1;
      }
      setNotice(`Generated & synced neural voiceover for ${okCount} scenes.`);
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
          voice: selectedVoice,
          sceneCount: directorScenesCount,
          autoMedia: directorAutoMedia,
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

  function downloadProject() {
    const portableScenes = sanitizeScenesForStorage(scenes);
    const payload = { app: "Lecture Studio", schemaVersion: 1, name: projectName, aspectRatio, showCaptions, musicVolume, mode: "assisted", scenes: portableScenes, exportedAt: new Date().toISOString() };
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
          <button className="icon-button" aria-label="Help" title="Help" onClick={() => setNotice("Upload lectures or type a script on the left, use AI Director or AI Assistant, and export MP4.")}><CircleHelp size={17} /></button>
          <button className="beautifier-launch" onClick={() => setShowProjectsModal(true)}><FolderKanban size={15}/> Projects ({projects.length || 1})</button>
          <button className="beautifier-launch director-launch" onClick={() => setShowDirectorModal(true)}><Sparkles size={15}/> AI Director</button>
          <button className="beautifier-launch" onClick={() => setShowAssistantModal(true)}><MessageSquarePlus size={15}/> AI Assistant</button>
          <button className="beautifier-launch" onClick={() => setShowBridgeModal(true)}><Bot size={15}/> ChatGPT Bridge</button>
          <button className="beautifier-launch" onClick={() => setShowBeautifier(true)}><BookOpenText size={15}/> Lecture Beautifier</button>
          <button className="icon-button" title="Download SRT subtitles" onClick={downloadSrt}><Captions size={16}/></button>
          <button className="icon-button" title="Open project backup" onClick={() => projectInputRef.current?.click()}><FolderOpen size={16}/></button>
          <button className="icon-button" title="Download project backup" onClick={downloadProject}><Download size={16}/></button>
          <button className="share-button" onClick={exportVideo}>{isExporting ? "Cancel export" : "Export Video"} <ChevronDown size={14} /></button>
        </div>
      </header>

      {showBeautifier ? <LectureBeautifierWorkspace onBack={() => setShowBeautifier(false)} /> : <>
      <div className="workspace">
        <aside className="left-panel">
          <DocumentReader onCreateStoryboard={applyGeneratedStoryboard} onAutoProduceProject={applyAutoProducedProject} />
          <div className="panel-heading"><span>PROJECT</span><MoreHorizontal size={17} /></div>
          <button className="nav-item selected"><Layers3 size={17} /> Scenes <span className="nav-count">{scenes.length}</span></button>
          <button className="nav-item" onClick={() => mediaRef.current?.click()}><FolderOpen size={17} /> Import media</button>
          <button className="nav-item" onClick={() => setShowMediaLibrary(true)}><Library size={17} /> Free media library</button>
          <button className="nav-item" onClick={voiceAllScenes} disabled={ttsBusy}><Volume2 size={17} /> {ttsBusy ? "Generating voices…" : "Voice all scenes (Free TTS)"}</button>
          <div className="panel-separator" />
          <div className="panel-heading"><span>SCENE SEQUENCE</span><button className="tiny-icon" onClick={() => addScene("text")} aria-label="Add scene"><Plus size={16} /></button></div>
          <div className="scene-list">
            {scenes.map((scene, index) => (
              <button key={scene.id} draggable onDragStart={(event) => { event.dataTransfer.setData("text/plain", String(scene.id)); event.dataTransfer.effectAllowed = "move"; }} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); reorderScene(Number(event.dataTransfer.getData("text/plain")), scene.id); }} className={activeScene === scene.id ? "scene-card active" : "scene-card"} onClick={() => setActiveScene(scene.id)}>
                <div className="scene-thumb"><span className="scene-number">{String(index + 1).padStart(2, "0")}</span>
                  {scene.kind === "diagram" ? <Grid2X2 size={21} /> : scene.kind === "image" ? <FileImage size={21} /> : scene.kind === "audio" ? <FileAudio size={21} /> : scene.kind === "title" || scene.kind === "text" ? <Type size={21} /> : <Captions size={21} />}
                </div>
                <div className="scene-meta"><strong>{scene.title}</strong><span>{scene.duration} · {scene.kind}{scene.ttsAudioId || scene.ttsAudioUrl ? " · voiced" : ""}</span></div>
                <MoreHorizontal size={15} className="scene-more" />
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
                <option value="16:9">16:9 (1920×1080)</option>
                <option value="9:16">9:16 (1080×1920)</option>
                <option value="1:1">1:1 (1080×1080)</option>
              </select>
              <button className="icon-button small" onClick={() => setZoom(Math.max(40, zoom - 5))} aria-label="Zoom out"><ZoomOut size={15} /></button><span className="zoom-value">{zoom}%</span>
              <button className="icon-button small" onClick={() => setZoom(Math.min(100, zoom + 5))} aria-label="Zoom in"><ZoomIn size={15} /></button>
            </div>
          </div>
          <div className="canvas-stage">
            <div key={`${selected?.id}-${transitionKey}`} dir={selectedRtl ? "rtl" : "ltr"} className={`${canvasClass} canvas-${selected?.background ?? "navy"} transition-${selected?.transition ?? "fade"}`} style={{ transform: `scale(${zoom / 68})` }}>
              {selected?.assetUrl && selected.kind !== "video" && selected.kind !== "audio" && <img src={selected.assetUrl} alt={selected.assetName || "Scene visual"} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", opacity: 0.72 }} />}
              {selected?.assetUrl && selected.kind === "video" && <video src={selected.assetUrl} muted loop autoPlay playsInline style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", opacity: 0.72 }} />}
              {selected?.assetUrl && selected.kind !== "audio" && <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(10,18,35,0.58) 0%, rgba(10,18,35,0.45) 55%, rgba(10,18,35,0.8) 100%)" }} />}
              <div className="canvas-glow" />
              <div className="canvas-content">
                <div className="eyebrow"><span /> LECTURE STUDIO · {String(activeIndex + 1).padStart(2, "0")}{selected?.kind === "diagram" ? ` · ${(selected.diagramType || "flowchart").toUpperCase()}` : ""}</div>
                <h1>{selected?.visualText || selected?.title}</h1>
                <p>{selected?.description}</p>
                {selected?.assetName && <div className="canvas-asset"><FileImage size={15} />{selected.assetName}</div>}
                {showCaptions && (selected?.captions?.[0]?.text || selected?.description) && (
                  <div className="canvas-caption-preview">{selected?.captions?.[0]?.text || selected?.description}</div>
                )}
                <div className="canvas-bottom"><span>LECTURE VIDEO STUDIO</span><span>{selected?.ttsAudioUrl ? "VOICE SYNCED" : "VISUAL PREVIEW"}</span></div>
              </div>
              <div className="canvas-shape shape-one" /><div className="canvas-shape shape-two" />
            </div>
          </div>
          <div className="playback-bar">
            <div className="playback-left"><button className="play-button" onClick={() => { if (activeIndex >= scenes.length - 1 && !playing) setActiveScene(scenes[0].id); setPlaying(!playing); }} aria-label={playing ? "Pause preview" : "Play preview"}>{playing ? <Square size={13} fill="currentColor" /> : <Play size={14} fill="currentColor" />}</button><span className="timecode">{playing ? "PREVIEW" : "READY"} <i>·</i> {selected?.duration || "00:00"} <i>/</i> {duration}</span></div>
            <div className="playback-track"><span /></div><button className="icon-button small" aria-label="Play or pause scene audio" title="Play or pause scene audio" onClick={() => { const player = previewAudioRef.current; if (!player || !selectedAudioSrc) { previewNarration(); return; } if (player.paused) void player.play().catch(() => setNotice("This audio format could not be played.")); else player.pause(); }}><Volume2 size={16} /></button>
          </div>
        </section>

        <aside className="right-panel">
          <div className="inspector-title"><div><span>PROPERTIES</span><strong>Scene settings</strong></div><Settings2 size={17} /></div>
          {selected && <>
            <div className="inspector-section">
              <div className="section-label">SCENE DETAILS</div>
              <label className="field-label">Scene title</label><input className="text-field" value={selected.title} onChange={(event) => updateSelected({ title: event.target.value })} />
              <label className="field-label">Scene type</label>
              <select className="studio-select" value={selected.kind} onChange={(event) => updateSelected({ kind: event.target.value as SceneKind })}>
                {(["title", "text", "diagram", "image", "video", "audio", "caption"] as SceneKind[]).map((kind) => <option key={kind} value={kind}>{kind[0].toUpperCase() + kind.slice(1)}</option>)}
              </select>
              {selected.kind === "diagram" && (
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
              <label className="field-label">Duration (mm:ss)</label><div className="duration-field"><Clock3 size={15} /><input inputMode="numeric" placeholder="00:15" aria-label="Scene duration in minutes and seconds" value={selected.duration} onChange={(event) => { const value = event.target.value; if (/^\d{0,4}(:\d{0,2})?$/.test(value)) updateSelected({ duration: value }); }} onBlur={() => { if (!/^\d{1,4}:\d{2}$/.test(selected.duration) || Number(selected.duration.split(":")[1]) > 59) updateSelected({ duration: "00:15" }); else { const [m, s] = selected.duration.split(":").map(Number); updateSelected({ duration: formatDuration(m * 60 + s) }); } }} /></div>
              <label className="field-label">Scene transition</label>
              <select className="studio-select" value={selected.transition} onChange={(event) => updateSelected({ transition: event.target.value as TransitionKind })}>
                <option value="fade">Fade / Dissolve</option><option value="slide">Slide</option><option value="zoom">Zoom</option><option value="wipe">Wipe</option><option value="none">No transition</option>
              </select>
              <label className="field-label">Canvas theme</label>
              <select className="studio-select" value={selected.background} onChange={(event) => updateSelected({ background: event.target.value })}>
                <option value="navy">Deep navy</option><option value="blue">Blue gradient</option><option value="light">Light paper</option><option value="dark">Charcoal</option>
              </select>
            </div>
            <div className="inspector-section">
              <div className="section-label">VOICEOVER & VISUALS</div>
              <label className="field-label">Title / visual text</label><textarea dir={selectedRtl ? "rtl" : "ltr"} className="notes-field" rows={2} value={selected.visualText} onChange={(event) => updateSelected({ visualText: event.target.value })} />
              <label className="field-label">Spoken narration script</label><textarea dir={selectedRtl ? "rtl" : "ltr"} className="notes-field" value={selected.description} onChange={(event) => updateSelected({ description: event.target.value })} rows={4} />
              <label className="field-label">Neural voice</label>
              <select className="studio-select" value={selectedVoice} onChange={(e) => setSelectedVoice(e.target.value)}>
                {VOICE_OPTIONS.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
              </select>
              <div className="scene-action-grid" style={{ marginTop: 8 }}>
                <button onClick={() => void generateSceneVoice()} disabled={ttsBusy}>{ttsBusy ? <LoaderCircle size={14} className="reader-spin" /> : <Volume2 size={14} />}Generate voice</button>
                <button onClick={isNarrationSpeaking ? stopNarrationPreview : previewNarration}><Play size={14} />{isNarrationSpeaking ? "Stop" : "Preview voice"}</button>
                <button onClick={() => setShowMediaLibrary(true)}><Library size={14} />Stock media</button>
                <button onClick={() => void generateAiImageForSelected()} disabled={aiImageBusy}>{aiImageBusy ? <LoaderCircle size={14} className="reader-spin" /> : <WandSparkles size={14} />}AI image</button>
              </div>
              {selected.ttsVoice && <div className="attached-asset"><AudioLines size={14} /><span>Voice: {selected.ttsVoice} ({selected.audioDurationSec ?? "?"}s)</span></div>}
              {selected.assetName && <div className="attached-asset"><FileImage size={14} /><span>{selected.assetName}</span><button onClick={() => { if (selected.assetUrl?.startsWith("blob:")) URL.revokeObjectURL(selected.assetUrl); setLocalMediaFiles(current => { const next = { ...current }; delete next[selected.id]; return next; }); updateSelected({ assetName: undefined, assetUrl: undefined, generatedImageId: undefined, assetSourceUrl: undefined, assetProvider: undefined, assetLicense: undefined, assetLicenseUrl: undefined, assetAuthor: undefined }); }} aria-label="Remove attached file"><X size={14} /></button></div>}
            </div>
            <div className="inspector-section">
              <div className="section-label">BACKGROUND MUSIC</div>
              <div className="scene-action-grid">
                <button onClick={() => bgMusicInputRef.current?.click()}><Music2 size={14} />{bgMusicFile ? "Change music" : "Add music"}</button>
                <button onClick={() => setBgMusicFile(undefined)} disabled={!bgMusicFile}><X size={14} />Clear music</button>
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
          <div className="inspector-foot"><WandSparkles size={15} /><span>Free Groq AI + Stock Media + Synced Neural TTS + Remotion MP4 Export.</span></div>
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
            <div className="track-row video-track">{scenes.map((scene, index) => <button key={scene.id} onClick={() => setActiveScene(scene.id)} className={activeScene === scene.id ? "clip active" : "clip"} style={{ flex: durationSeconds(scene.duration) }}>
              <span>{String(index + 1).padStart(2, "0")}</span><strong>{scene.title}</strong><small>{scene.duration}</small></button>)}<button className="track-add" onClick={() => addScene("text")}><Plus size={16} /></button></div>
            <div className="track-row text-track">{scenes.map((scene) => <button key={scene.id} className="text-clip" onClick={() => setActiveScene(scene.id)}><Type size={13} />{scene.captions?.length ? `${scene.captions.length} cues` : scene.visualText || scene.title}</button>)}</div>
            <div className="track-row audio-track">{scenes.map((scene) => <button key={scene.id} className="audio-clip" onClick={() => setActiveScene(scene.id)}><AudioLines size={14} />{scene.ttsVoice || (scene.kind === "audio" ? scene.assetName : "") || "No voice"}<span>{scene.ttsAudioUrl ? "Synced" : "—"}</span></button>)}</div>
          </div>
        </div>
      </section>

      <div className="tool-dock">{toolItems.map(({ label, icon: Icon, hint }) => <button key={label} title={hint} className={activeTool === label ? "dock-tool active" : "dock-tool"} onClick={() => chooseTool(label)}><Icon size={17} /><span>{label}</span></button>)}</div>
      <audio ref={previewAudioRef} src={selectedAudioSrc} preload="metadata" hidden />
      <input ref={projectInputRef} type="file" accept=".json,.lecture.json,application/json" hidden onChange={event => { importProject(event.target.files?.[0]); event.currentTarget.value = ""; }} />
      <input ref={bgMusicInputRef} type="file" accept="audio/*" hidden onChange={event => { const file = event.target.files?.[0]; if (file) { setBgMusicFile(file); setNotice(`Background music "${file.name}" attached.`); } event.currentTarget.value = ""; }} />
      {isExporting && <div className="upload-toast" role="status"><span>Rendering MP4 · {exportProgress}%</span><div style={{height:4,width:"100%",background:"#dbe4f4",borderRadius:9,overflow:"hidden"}}><i style={{display:"block",height:"100%",width:`${exportProgress}%`,background:"#4169d8"}}/></div><button onClick={exportVideo} aria-label="Cancel export"><X size={15}/></button></div>}
      <input ref={mediaRef} type="file" accept="image/*,video/*" hidden onChange={(event) => { const file = event.target.files?.[0]; handleAsset(file, file?.type.startsWith("video/") ? "video" : "image"); event.currentTarget.value = ""; }} />
      <input ref={audioRef} type="file" accept="audio/*" hidden onChange={(event) => { handleAsset(event.target.files?.[0], "audio"); event.currentTarget.value = ""; }} />
      {showMediaLibrary && <FreeMediaLibrary onClose={() => setShowMediaLibrary(false)} onSelect={attachStockAsset} initialQuery={[selected?.mediaQuery, selected?.title].filter(Boolean).join(" ").slice(0, 100)} />}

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
