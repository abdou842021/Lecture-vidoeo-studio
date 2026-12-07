"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import DocumentReader, { type GeneratedScene } from "@/components/DocumentReader";
import FreeMediaLibrary, { type FreeMediaAsset } from "@/components/FreeMediaLibrary";
import LectureBeautifierWorkspace from "@/components/LectureBeautifierWorkspace";
import {
  AudioLines, Captions, ChevronDown, ChevronRight, CircleHelp, Clapperboard,
  Clock3, Copy, Download, FileAudio, FileImage, FileText, Film, FolderOpen, Grid2X2,
  ImagePlus, Layers3, LayoutDashboard, Library, Mic2, MoreHorizontal, Music2,
  Play, Plus, Scissors, Settings2, Sparkles, Square, Trash2, Type, Upload,
  Volume2, WandSparkles, ZoomIn, ZoomOut, ArrowDown, ArrowUp, Undo2, Redo2,
  Move, MonitorPlay, SlidersHorizontal, Check, X, BookOpenText
} from "lucide-react";

type SceneKind = "title" | "text" | "diagram" | "image" | "video" | "audio" | "caption";
type TransitionKind = "fade" | "slide" | "zoom" | "wipe" | "none";
type Scene = {
  id: number;
  title: string;
  duration: string;
  kind: SceneKind;
  description: string;
  visualText: string;
  assetName?: string;
  assetUrl?: string;
  assetSourceUrl?: string;
  assetProvider?: string;
  assetLicense?: string;
  assetLicenseUrl?: string;
  assetAuthor?: string;
  background: string;
  transition: TransitionKind;
};
const initialScenes: Scene[] = [
  { id: 1, title: "Introduction", duration: "00:12", kind: "title", description: "Introduce the central question and learning objective.", visualText: "Ideas made understandable.", background: "navy", transition: "fade" },
  { id: 2, title: "Core concept", duration: "00:28", kind: "diagram", description: "Explain the main idea with a clear visual model.", visualText: "Main concept → supporting ideas", background: "blue", transition: "slide" },
  { id: 3, title: "How it works", duration: "00:34", kind: "image", description: "Break the process into a sequence of simple steps.", visualText: "Step 1  →  Step 2  →  Step 3", background: "light", transition: "zoom" },
  { id: 4, title: "Key takeaways", duration: "00:18", kind: "text", description: "Review the most important points.", visualText: "Remember the essential ideas.", background: "navy", transition: "fade" }
];
const toolItems = [
  { label: "Select", icon: LayoutDashboard, hint: "Select and edit an existing scene." },
  { label: "Text", icon: Type, hint: "Add a title or explanatory text scene." },
  { label: "Media", icon: ImagePlus, hint: "Attach an image or video file to the selected scene." },
  { label: "Diagram", icon: Grid2X2, hint: "Create a diagram scene with editable explanatory content." },
  { label: "Audio", icon: AudioLines, hint: "Attach an audio file or write narration notes." },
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
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export default function Home() {
  const [scenes, setScenes] = useState<Scene[]>(initialScenes);
  const [activeScene, setActiveScene] = useState(1);
  const [activeTool, setActiveTool] = useState("Select");
  const [playing, setPlaying] = useState(false);
  const [transitionKey, setTransitionKey] = useState(0);
  const [projectName, setProjectName] = useState("Untitled educational video");
  const [showBeautifier, setShowBeautifier] = useState(false);
  const [showMediaLibrary, setShowMediaLibrary] = useState(false);
  const [zoom, setZoom] = useState(68);
  const [assetName, setAssetName] = useState("");
  const [notice, setNotice] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportJobId, setExportJobId] = useState("");
  const [isNarrationSpeaking, setIsNarrationSpeaking] = useState(false);
  const [localMediaFiles, setLocalMediaFiles] = useState<Record<number, File>>({});
  const projectInputRef = useRef<HTMLInputElement>(null);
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

  useEffect(() => { setTransitionKey((value) => value + 1); }, [activeScene]);

  useEffect(() => {
    return () => { if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel(); };
  }, []);

  useEffect(() => {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setIsNarrationSpeaking(false);
  }, [activeScene]);

  function previewNarration() {
    if (!selected?.description?.trim()) { setNotice("Add narration text to this scene first."); return; }
    if (!("speechSynthesis" in window)) { setNotice("This browser does not provide built-in speech synthesis."); return; }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(selected.description);
    utterance.lang = /[\\u0600-\\u06FF]/.test(selected.description) ? "ar" : "en-US";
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

  // Restore the last local draft once, then persist every meaningful edit.
  useEffect(() => {
    try {
      const saved = localStorage.getItem("lecture-studio-project-v1");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && Array.isArray(parsed.scenes) && parsed.scenes.length) {
          setScenes(parsed.scenes.map((scene: Scene) => scene.assetUrl?.startsWith("blob:") ? { ...scene, assetUrl: undefined } : scene));
          setProjectName(typeof parsed.projectName === "string" ? parsed.projectName : "Untitled educational video");
          setActiveScene(parsed.scenes[0].id);
        }
      }
    } catch { /* Ignore an invalid or unavailable local draft. */ }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem("lecture-studio-project-v1", JSON.stringify({
        version: 1, projectName, scenes, updatedAt: new Date().toISOString()
      }));
    } catch {
      setNotice("Local autosave is unavailable or storage is full. Export a project backup.");
    }
  }, [hydrated, projectName, scenes]);

  useEffect(() => {
    if (!playing || scenes.length < 1) return;
    const current = scenes.findIndex((scene) => scene.id === activeScene);
    const wait = Math.max(1, durationSeconds(scenes[Math.max(0, current)]?.duration || "00:15")) * 1000;
    const timer = window.setTimeout(() => {
      if (current >= scenes.length - 1) setPlaying(false);
      else setActiveScene(scenes[current + 1].id);
    }, wait);
    return () => window.clearTimeout(timer);
  }, [playing, activeScene, scenes]);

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
    const defaults: Record<SceneKind, { title: string; visualText: string; description: string }> = {
      title: { title: "New title", visualText: "Your title goes here", description: "Introduce this section." },
      text: { title: "Explanation", visualText: "Add the key explanation here.", description: "Explain the idea in clear, concise language." },
      diagram: { title: "New diagram", visualText: "Cause  →  Process  →  Result", description: "Describe the relationships shown in this diagram." },
      image: { title: "Image scene", visualText: "Image / visual asset", description: "Explain what the viewer should notice in this visual." },
      video: { title: "Video scene", visualText: "Video asset", description: "Describe the video clip and its purpose." },
      audio: { title: "Narration", visualText: "Narration audio", description: "Write the narration for this scene." },
      caption: { title: "Caption", visualText: "Add your subtitle here.", description: "Caption text displayed on screen." }
    };
    const d = defaults[kind];
    const scene: Scene = { id, ...d, duration: "00:15", kind, background: "navy", transition: "fade" };
    commit([...scenes, scene]);
    setActiveScene(id);
    setActiveTool("Select");
    setNotice(`${kind[0].toUpperCase() + kind.slice(1)} scene added.`);
  }
  function updateSelected(patch: Partial<Scene>) {
    // Treat a burst of keystrokes in one property field as a single undo step.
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
    if (selected.assetUrl?.startsWith("blob:")) URL.revokeObjectURL(selected.assetUrl);
    const previewUrl = URL.createObjectURL(file);
    setLocalMediaFiles(current => ({ ...current, [selected.id]: file }));
    updateSelected({ assetName: file.name, assetUrl: previewUrl, kind, visualText: file.name });
    setAssetName(file.name);
    setNotice(`${file.name} attached to the selected scene. The file remains local to this browser session.`);
  }

  function downloadProject() {
    const portableScenes = scenes.map(scene => scene.assetUrl?.startsWith("blob:") ? { ...scene, assetUrl: undefined } : scene);
    const payload = { app: "Lecture Studio", schemaVersion: 1, name: projectName, mode: "assisted", scenes: portableScenes, exportedAt: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${projectName.replace(/[^a-z0-9-_]+/gi, "-") || "lecture-project"}.lecture.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    setNotice("Project backup downloaded. Scene text and timing are included; separately attached media files are not embedded yet.");
  }

  function importProject(file?: File) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result || ""));
        if (!Array.isArray(data?.scenes) || !data.scenes.length) throw new Error("Invalid project: no scenes found.");
        const valid = data.scenes.every((scene: Scene) =>
          Number.isFinite(scene.id) && typeof scene.title === "string" &&
          typeof scene.duration === "string" && typeof scene.visualText === "string" &&
          typeof scene.description === "string" && typeof scene.background === "string" &&
          typeof scene.transition === "string"
        );
        if (!valid) throw new Error("The project file contains invalid scene data.");
        setScenes(data.scenes.map((scene: Scene) => scene.assetUrl?.startsWith("blob:") ? { ...scene, assetUrl: undefined } : scene));
        setLocalMediaFiles({});
        setProjectName(typeof data.name === "string" ? data.name : typeof data.projectName === "string" ? data.projectName : file.name.replace(/\.lecture\.json$/i, ""));
        setActiveScene(data.scenes[0].id);
        setHistory([]);
        setFuture([]);
        setNotice("Project imported. Review the scene list and replace any missing media assets.");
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
          setNotice("Cancellation requested. The render worker is stopping safely…");
        } catch {
          setNotice("Could not send the cancellation request. The render may still be running.");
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
    setNotice("Uploading the project and preparing an MP4 render…");
    try {
      const portableScenes = scenes.map(scene => ({
        ...scene,
        assetUrl: scene.assetUrl?.startsWith("blob:") ? undefined : scene.assetUrl
      }));
      const form = new FormData();
      form.append("project", JSON.stringify({
        app: "Lecture Studio",
        schemaVersion: 1,
        name: projectName,
        mode: "assisted",
        scenes: portableScenes
      }));
      for (const [sceneId, file] of Object.entries(localMediaFiles)) {
        if (scenes.some(scene => scene.id === Number(sceneId))) {
          form.append(`asset-${sceneId}`, file, file.name);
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
          if (!videoResponse.ok) {
            const failure = await videoResponse.json().catch(() => ({}));
            throw new Error(failure.error || "The MP4 is ready, but its download failed.");
          }
          const blob = await videoResponse.blob();
          const url = URL.createObjectURL(blob);
          const anchor = document.createElement("a");
          anchor.href = url;
          anchor.download = `${projectName.replace(/[^a-z0-9-_]+/gi, "-") || "lecture-video"}.mp4`;
          document.body.appendChild(anchor);
          anchor.click();
          anchor.remove();
          window.setTimeout(() => URL.revokeObjectURL(url), 30000);
          setNotice("MP4 exported successfully with the Remotion rendering engine.");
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
    if (!window.confirm("Replace the current scene sequence with the AI-generated storyboard? You can undo the change afterward.")) return;
    const firstId = Math.max(Date.now(), ...scenes.map(scene => scene.id + 1));
    const next: Scene[] = generated.map((scene, index) => ({ ...scene, id: firstId + index }));
    commit(next);
    setActiveScene(next[0].id);
    setPlaying(false);
    setNotice(`Generated ${next.length} lecture scenes. Review the wording, timings and visuals before rendering.`);
  }

  function attachStockAsset(asset: FreeMediaAsset) {
    if (!selected) return;
    const previousUrl = selected.assetUrl;
    if (previousUrl?.startsWith("blob:")) URL.revokeObjectURL(previousUrl);
    setLocalMediaFiles(current => { const next = { ...current }; delete next[selected.id]; return next; });
    updateSelected({
      kind: asset.kind,
      assetName: asset.title,
      assetUrl: asset.mediaUrl,
      assetSourceUrl: asset.sourceUrl,
      assetProvider: asset.provider,
      assetLicense: asset.license,
      assetLicenseUrl: asset.licenseUrl,
      assetAuthor: asset.author
    });
    setShowMediaLibrary(false);
    setNotice(`${asset.provider} media attached. Review the source and license before publishing.`);
  }

  function chooseTool(label: string) {
    setActiveTool(label);
    if (label === "Media") mediaRef.current?.click();
    if (label === "Audio") audioRef.current?.click();
    if (label === "Text") addScene("text");
    if (label === "Diagram") addScene("diagram");
    if (label === "Captions") addScene("caption");
  }

  return (
    <main className="studio-shell">
      <header className="topbar">
        <div className="brand"><div className="brand-mark"><Clapperboard size={19} /></div><div><strong>Lecture Studio</strong><span>CREATIVE WORKSPACE</span></div></div>
        <div className="top-divider" />
        <button className="project-name" onClick={() => { const next = window.prompt("Project name", projectName); if (next?.trim()) setProjectName(next.trim()); }}>{projectName}<ChevronDown size={14} /></button>
        <div className="save-state"><span className="save-dot" /> {hydrated ? "Auto-saved locally" : "Loading draft…"}</div>
        <div className="top-actions">
          <button className="icon-button" aria-label="Undo" title="Undo" onClick={undo} disabled={!history.length}><Undo2 size={17} /></button>
          <button className="icon-button" aria-label="Redo" title="Redo" onClick={redo} disabled={!future.length}><Redo2 size={17} /></button>
          <button className="icon-button" aria-label="Help" title="Help" onClick={() => setNotice("Select a scene, then use the properties panel or the tool dock to edit it.")}><CircleHelp size={17} /></button>
          <button className="beautifier-launch" onClick={() => setShowBeautifier(true)}><BookOpenText size={15}/> Lecture Beautifier</button>
          <button className="icon-button" title="Open project backup" onClick={() => projectInputRef.current?.click()}><FolderOpen size={16}/></button>
          <button className="icon-button" title="Download project backup" onClick={downloadProject}><Download size={16}/></button>
          <button className="share-button" onClick={exportVideo}>{isExporting ? "Cancel export" : "Export MP4"} <ChevronDown size={14} /></button>
        </div>
      </header>

      {showBeautifier ? <LectureBeautifierWorkspace onBack={() => setShowBeautifier(false)} /> : <>
      <div className="workspace">
        <aside className="left-panel">
          <DocumentReader onCreateStoryboard={applyGeneratedStoryboard} />
          <div className="panel-heading"><span>PROJECT</span><MoreHorizontal size={17} /></div>
          <button className="nav-item selected"><Layers3 size={17} /> Scenes <span className="nav-count">{scenes.length}</span></button>
          <button className="nav-item" onClick={() => mediaRef.current?.click()}><FolderOpen size={17} /> Import media</button>
          <button className="nav-item" onClick={() => setShowMediaLibrary(true)}><Library size={17} /> Free media library</button>
          <div className="panel-separator" />
          <div className="panel-heading"><span>SCENE SEQUENCE</span><button className="tiny-icon" onClick={() => addScene("text")} aria-label="Add scene"><Plus size={16} /></button></div>
          <div className="scene-list">
            {scenes.map((scene, index) => (
              <button key={scene.id} draggable onDragStart={(event) => { event.dataTransfer.setData("text/plain", String(scene.id)); event.dataTransfer.effectAllowed = "move"; }} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); reorderScene(Number(event.dataTransfer.getData("text/plain")), scene.id); }} className={activeScene === scene.id ? "scene-card active" : "scene-card"} onClick={() => setActiveScene(scene.id)}>
                <div className="scene-thumb"><span className="scene-number">{String(index + 1).padStart(2, "0")}</span>
                  {scene.kind === "diagram" ? <Grid2X2 size={21} /> : scene.kind === "image" ? <FileImage size={21} /> : scene.kind === "audio" ? <FileAudio size={21} /> : scene.kind === "title" || scene.kind === "text" ? <Type size={21} /> : <Captions size={21} />}
                </div>
                <div className="scene-meta"><strong>{scene.title}</strong><span>{scene.duration} · {scene.kind} · {scene.transition}</span></div>
                <MoreHorizontal size={15} className="scene-more" />
              </button>
            ))}
          </div>
          <button className="add-scene" onClick={() => addScene("text")}><Plus size={16} /> Add scene</button>
          <div className="left-bottom"><div className="storage-label"><span>WORKSPACE</span><span>Local draft</span></div><div className="storage-track"><i /></div><span className="muted-small">Scene edits are held in this browser session.</span></div>
        </aside>

        <section className="center-panel">
          <div className="canvas-toolbar">
            <div className="breadcrumb"><span>Scenes</span><ChevronRight size={14} /><strong>{selected?.title}</strong></div>
            <div className="canvas-tools"><span className="canvas-size">16:9 · 1920 × 1080</span>
              <button className="icon-button small" onClick={() => setZoom(Math.max(40, zoom - 5))} aria-label="Zoom out"><ZoomOut size={15} /></button><span className="zoom-value">{zoom}%</span>
              <button className="icon-button small" onClick={() => setZoom(Math.min(100, zoom + 5))} aria-label="Zoom in"><ZoomIn size={15} /></button>
            </div>
          </div>
          <div className="canvas-stage">
            <div key={`${selected?.id}-${transitionKey}`} className={`video-canvas canvas-${selected?.background ?? "navy"} transition-${selected?.transition ?? "fade"}`} style={{ transform: `scale(${zoom / 68})` }}>
              {selected?.assetUrl && selected.kind === "image" && <img src={selected.assetUrl} alt={selected.assetName || "Scene visual"} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", opacity: 0.28 }} />}
              {selected?.assetUrl && selected.kind === "video" && <video src={selected.assetUrl} muted loop autoPlay playsInline style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", opacity: 0.28 }} />}
              <div className="canvas-glow" />
              <div className="canvas-content">
                <div className="eyebrow"><span /> LEARNING • EXPLAINED</div>
                <h1>{selected?.visualText || selected?.title}</h1>
                <p>{selected?.description}</p>
                {selected?.assetName && <div className="canvas-asset"><FileImage size={15} />{selected.assetName}</div>}
                <div className="canvas-bottom"><span>LECTURE STUDIO</span><span>{String(activeIndex + 1).padStart(2, "0")} / {String(scenes.length).padStart(2, "0")}</span></div>
              </div>
              <div className="canvas-shape shape-one" /><div className="canvas-shape shape-two" />
            </div>
          </div>
          <div className="playback-bar">
            <div className="playback-left"><button className="play-button" onClick={() => { if (activeIndex >= scenes.length - 1 && !playing) setActiveScene(scenes[0].id); setPlaying(!playing); }} aria-label={playing ? "Pause preview" : "Play preview"}>{playing ? <Square size={13} fill="currentColor" /> : <Play size={14} fill="currentColor" />}</button><span className="timecode">{playing ? "PREVIEW" : "READY"} <i>·</i> {selected?.duration || "00:00"} <i>/</i> {duration}</span></div>
            <div className="playback-track"><span /></div><button className="icon-button small" aria-label="Play or pause selected audio" title="Play or pause selected audio" onClick={() => { const player = previewAudioRef.current; if (!player || selected?.kind !== "audio" || !selected.assetUrl) { setNotice("Select an audio scene with an attached file to preview its sound."); return; } if (player.paused) void player.play().catch(() => setNotice("This audio format could not be played in the browser.")); else player.pause(); }}><Volume2 size={16} /></button>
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
              <label className="field-label">Duration (mm:ss)</label><div className="duration-field"><Clock3 size={15} /><input inputMode="numeric" placeholder="00:15" aria-label="Scene duration in minutes and seconds" value={selected.duration} onChange={(event) => { const value = event.target.value; if (/^\d{0,4}(:\d{0,2})?$/.test(value)) updateSelected({ duration: value }); }} onBlur={() => { if (!/^\d{1,4}:\d{2}$/.test(selected.duration) || Number(selected.duration.split(":")[1]) > 59) updateSelected({ duration: "00:15" }); else { const [m, s] = selected.duration.split(":").map(Number); updateSelected({ duration: formatDuration(m * 60 + s) }); } }} /></div>
              <label className="field-label">Scene transition</label>
              <select className="studio-select" value={selected.transition} onChange={(event) => updateSelected({ transition: event.target.value as TransitionKind })}>
                <option value="fade">Fade</option><option value="slide">Slide</option><option value="zoom">Zoom</option><option value="wipe">Wipe</option><option value="none">No transition</option>
              </select>
              <label className="field-label">Canvas theme</label>
              <select className="studio-select" value={selected.background} onChange={(event) => updateSelected({ background: event.target.value })}>
                <option value="navy">Deep navy</option><option value="blue">Blue gradient</option><option value="light">Light paper</option><option value="dark">Charcoal</option>
              </select>
            </div>
            <div className="inspector-section">
              <div className="section-label">ON-SCREEN CONTENT</div>
              <label className="field-label">Title / visual text</label><textarea className="notes-field" rows={3} value={selected.visualText} onChange={(event) => updateSelected({ visualText: event.target.value })} />
              <label className="field-label">Description / narration notes</label><textarea className="notes-field" value={selected.description} onChange={(event) => updateSelected({ description: event.target.value })} rows={4} />
              <div className="scene-action-grid"><button onClick={isNarrationSpeaking ? stopNarrationPreview : previewNarration}><Volume2 size={14} />{isNarrationSpeaking ? "Stop voice preview" : "Preview voice · browser only"}</button></div>
              {selected.assetName && <div className="attached-asset"><FileImage size={14} /><span>{selected.assetName}</span><button onClick={() => { if (selected.assetUrl?.startsWith("blob:")) URL.revokeObjectURL(selected.assetUrl); setLocalMediaFiles(current => { const next = { ...current }; delete next[selected.id]; return next; }); updateSelected({ assetName: undefined, assetUrl: undefined, assetSourceUrl: undefined, assetProvider: undefined, assetLicense: undefined, assetLicenseUrl: undefined, assetAuthor: undefined }); }} aria-label="Remove attached file"><X size={14} /></button></div>}
            </div>
            <div className="inspector-section">
              <div className="section-label">SCENE ACTIONS</div>
              <div className="scene-action-grid">
                <button onClick={duplicateScene}><Copy size={14} />Duplicate</button><button onClick={deleteScene}><Trash2 size={14} />Delete</button>
                <button onClick={() => moveScene(-1)} disabled={activeIndex === 0}><ArrowUp size={14} />Move up</button><button onClick={() => moveScene(1)} disabled={activeIndex === scenes.length - 1}><ArrowDown size={14} />Move down</button>
              </div>
            </div>
          </>}
          <div className="inspector-foot"><WandSparkles size={15} /><span>AI storyboard generation is available; MP4 export runs through the server-side Remotion worker.</span></div>
        </aside>
      </div>

      <section className="timeline-panel">
        <div className="timeline-header">
          <div className="timeline-title"><Film size={16} /><strong>Timeline</strong><span className="timeline-badge">EDIT</span><span className="timeline-total">{scenes.length} scenes · {duration}</span></div>
          <div className="timeline-actions">
            <button className="icon-button small" title="Split scene (not yet available)" onClick={() => setNotice("Precise clip splitting is not implemented yet.")}><Scissors size={15} /></button>
            <button className="icon-button small" title="Add audio" onClick={() => audioRef.current?.click()}><Music2 size={15} /></button>
            <button className="icon-button small" title="Zoom out" onClick={() => setZoom(Math.max(40, zoom - 5))}><ZoomOut size={15} /></button>
            <button className="icon-button small" title="Zoom in" onClick={() => setZoom(Math.min(100, zoom + 5))}><ZoomIn size={15} /></button>
          </div>
        </div>
        <div className="timeline-body">
          <div className="track-labels"><div><Film size={14} /> Video</div><div><Captions size={14} /> Text</div><div><FileAudio size={14} /> Audio</div></div>
          <div className="tracks">
            <div className="track-row video-track">{scenes.map((scene, index) => <button key={scene.id} onClick={() => setActiveScene(scene.id)} className={activeScene === scene.id ? "clip active" : "clip"} style={{ flex: durationSeconds(scene.duration) }}>
              <span>{String(index + 1).padStart(2, "0")}</span><strong>{scene.title}</strong><small>{scene.duration}</small></button>)}<button className="track-add" onClick={() => addScene("text")}><Plus size={16} /></button></div>
            <div className="track-row text-track">{scenes.map((scene) => <button key={scene.id} className="text-clip" onClick={() => setActiveScene(scene.id)}><Type size={13} />{scene.kind === "caption" ? "Caption" : scene.title}</button>)}</div>
            <div className="track-row audio-track">{scenes.map((scene) => <button key={scene.id} className="audio-clip" onClick={() => setActiveScene(scene.id)}><AudioLines size={14} />{scene.kind === "audio" || scene.assetName ? scene.assetName || "Audio asset" : "Add narration"}<span>{scene.kind === "audio" ? "Attached" : "—"}</span></button>)}</div>
          </div>
        </div>
      </section>

      <div className="tool-dock">{toolItems.map(({ label, icon: Icon, hint }) => <button key={label} title={hint} className={activeTool === label ? "dock-tool active" : "dock-tool"} onClick={() => chooseTool(label)}><Icon size={17} /><span>{label}</span></button>)}</div>
      <audio ref={previewAudioRef} src={selected?.kind === "audio" ? selected.assetUrl : undefined} preload="metadata" hidden />
      <input ref={projectInputRef} type="file" accept=".json,.lecture.json,application/json" hidden onChange={event => { importProject(event.target.files?.[0]); event.currentTarget.value = ""; }} />
      {isExporting && <div className="upload-toast" role="status"><span>Rendering MP4 · {exportProgress}%</span><div style={{height:4,width:"100%",background:"#dbe4f4",borderRadius:9,overflow:"hidden"}}><i style={{display:"block",height:"100%",width:`${exportProgress}%`,background:"#4169d8"}}/></div><button onClick={exportVideo} aria-label="Cancel export"><X size={15}/></button></div>}
      <input ref={mediaRef} type="file" accept="image/*,video/*" hidden onChange={(event) => { const file = event.target.files?.[0]; handleAsset(file, file?.type.startsWith("video/") ? "video" : "image"); event.currentTarget.value = ""; }} />
      <input ref={audioRef} type="file" accept="audio/*" hidden onChange={(event) => { handleAsset(event.target.files?.[0], "audio"); event.currentTarget.value = ""; }} />
      {showMediaLibrary && <FreeMediaLibrary onClose={() => setShowMediaLibrary(false)} onSelect={attachStockAsset} initialQuery={[selected?.title, selected?.description].filter(Boolean).join(" ").slice(0, 100)} />}
      {notice && <div className="upload-toast"><span>{notice}</span><button onClick={() => setNotice("")} aria-label="Dismiss"><X size={15} /></button></div>}
      </>}
    </main>
  );
}
