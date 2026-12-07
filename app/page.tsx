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
  const projectInputRef = useRef<HTMLInputElement>(null);
  const exportAbortRef = useRef(false);
  const [history, setHistory] = useState<Scene[][]>([]);
  const [future, setFuture] = useState<Scene[][]>([]);
  const mediaRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLInputElement>(null);
  const editGroupRef = useRef(false);
  const editTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selected = scenes.find((scene) => scene.id === activeScene) ?? scenes[0];
  const totalSeconds = useMemo(() => scenes.reduce((sum, scene) => sum + durationSeconds(scene.duration), 0), [scenes]);
  const duration = formatDuration(totalSeconds);
  const activeIndex = Math.max(0, scenes.findIndex((scene) => scene.id === activeScene));

  useEffect(() => { setTransitionKey((value) => value + 1); }, [activeScene]);

  // Restore the last local draft once, then persist every meaningful edit.
  useEffect(() => {
    try {
      const saved = localStorage.getItem("lecture-studio-project-v1");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && Array.isArray(parsed.scenes) && parsed.scenes.length) {
          setScenes(parsed.scenes);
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
    updateSelected({ assetName: file.name, kind, visualText: file.name });
    setAssetName(file.name);
    setNotice(`${file.name} attached to the selected scene. The file remains local to this browser session.`);
  }

  function downloadProject() {
    const payload = { app: "Lecture Studio", schemaVersion: 1, name: projectName, mode: "assisted", scenes, exportedAt: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${projectName.replace(/[^a-z0-9-_]+/gi, "-") || "lecture-project"}.lecture.json`;
    a.click();
    URL.revokeObjectURL(url);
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
        setScenes(data.scenes);
        setProjectName(typeof data.name === "string" ? data.name : typeof data.projectName === "string" ? data.projectName : file.name.replace(/\\.lecture\\.json$/i, ""));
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

  function exportVideo() {
    if (isExporting) { exportAbortRef.current = true; return; }
    if (typeof MediaRecorder === "undefined") {
      setNotice("This browser does not support video recording. Try the latest Chrome or Edge.");
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = 1280;
    canvas.height = 720;
    const context = canvas.getContext("2d");
    if (!context || typeof canvas.captureStream !== "function") {
      setNotice("Canvas video export is not supported in this browser.");
      return;
    }
    const mime = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find(type => MediaRecorder.isTypeSupported(type));
    if (!mime) { setNotice("No supported WebM video encoder was found in this browser."); return; }

    const stream = canvas.captureStream(30);
    const recorder = new MediaRecorder(stream, { mimeType: mime });
    const chunks: BlobPart[] = [];
    const exportScenes = scenes.map(scene => ({ ...scene, seconds: Math.min(120, durationSeconds(scene.duration)) }));
    const total = exportScenes.reduce((sum, scene) => sum + scene.seconds, 0);
    let sceneIndex = 0;
    let sceneStarted = performance.now();
    let animation = 0;
    exportAbortRef.current = false;
    setIsExporting(true);
    setExportProgress(0);
    setNotice("Rendering a silent WebM preview from your scene storyboard…");

    const draw = (scene: typeof exportScenes[number], elapsed: number) => {
      if (!context) return;
      const palettes: Record<string, [string, string, string]> = {
        navy: ["#101d38", "#203e70", "#4169a8"],
        blue: ["#244a9b", "#467bd0", "#8bb4ee"],
        light: ["#f6f8fc", "#dfe9f8", "#c9d9f2"],
        dark: ["#202630", "#343e4c", "#111827"]
      };
      const colors = palettes[scene.background] || palettes.navy;
      const gradient = context.createLinearGradient(0, 0, 1280, 720);
      gradient.addColorStop(0, colors[0]); gradient.addColorStop(.58, colors[1]); gradient.addColorStop(1, colors[2]);
      context.fillStyle = gradient; context.fillRect(0, 0, 1280, 720);
      const light = scene.background === "light";
      const foreground = light ? "#20334f" : "#ffffff";
      context.fillStyle = light ? "#4169e1" : "#a9c7ff";
      context.font = "700 18px Arial"; context.fillText("LECTURE STUDIO  /  LEARNING EXPLAINED", 88, 92);
      context.fillStyle = foreground;
      const title = scene.visualText || scene.title;
      const words = title.split(/\s+/);
      let line = ""; let y = 290; const maxWidth = 1050;
      context.font = "700 54px Arial";
      for (const word of words) {
        const test = line ? line + " " + word : word;
        if (context.measureText(test).width > maxWidth && line) {
          context.fillText(line, 88, y); line = word; y += 68;
        } else line = test;
      }
      if (line) context.fillText(line, 88, y);
      context.fillStyle = light ? "#425775" : "#d4e2f8";
      context.font = "28px Arial";
      const descWords = (scene.description || "").split(/\s+/);
      line = ""; y += 76;
      for (const word of descWords) {
        const test = line ? line + " " + word : word;
        if (context.measureText(test).width > maxWidth && line) {
          context.fillText(line, 88, y); line = word; y += 40;
        } else line = test;
        if (y > 560) break;
      }
      if (line && y <= 560) context.fillText(line, 88, y);
      context.fillStyle = light ? "#536987" : "#c5d8f5";
      context.font = "700 16px Arial";
      context.fillText(`SCENE ${String(sceneIndex + 1).padStart(2, "0")} / ${String(exportScenes.length).padStart(2, "0")}`, 88, 650);
      context.fillText(projectName.slice(0, 48), 900, 650);
      if (scene.transition !== "none" && elapsed < .45) {
        context.fillStyle = `rgba(255,255,255,${Math.max(0, .22 * (1 - elapsed / .45))})`;
        context.fillRect(0, 0, 1280, 720);
      }
    };

    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    recorder.onerror = () => {
      cancelAnimationFrame(animation); stream.getTracks().forEach(track => track.stop());
      setIsExporting(false); setNotice("Video export failed in the browser. Try fewer or shorter scenes.");
    };
    recorder.onstop = () => {
      cancelAnimationFrame(animation);
      stream.getTracks().forEach(track => track.stop());
      if (!exportAbortRef.current && chunks.length) {
        const blob = new Blob(chunks, { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url; a.download = `${projectName.replace(/[^a-z0-9-_]+/gi, "-") || "lecture-video"}.webm`;
        a.click(); window.setTimeout(() => URL.revokeObjectURL(url), 5000);
        setNotice("WebM video exported. This first browser renderer includes scene text and transitions, but not attached media or narration audio.");
      } else setNotice("Video export cancelled.");
      setIsExporting(false); setExportProgress(0);
    };

    recorder.start(1000);
    const frame = (now: number) => {
      if (exportAbortRef.current) { recorder.stop(); return; }
      const scene = exportScenes[sceneIndex];
      const elapsed = (now - sceneStarted) / 1000;
      draw(scene, elapsed);
      const completed = exportScenes.slice(0, sceneIndex).reduce((sum, item) => sum + item.seconds, 0) + Math.min(elapsed, scene.seconds);
      setExportProgress(Math.min(100, Math.round(completed / total * 100)));
      if (elapsed >= scene.seconds) {
        sceneIndex++;
        if (sceneIndex >= exportScenes.length) { recorder.stop(); return; }
        sceneStarted = now;
      }
      animation = requestAnimationFrame(frame);
    };
    animation = requestAnimationFrame(frame);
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
          <button className="share-button" onClick={exportVideo}>{isExporting ? "Cancel export" : "Export WebM"} <ChevronDown size={14} /></button>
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
            <div className="playback-track"><span /></div><button className="icon-button small" aria-label="Volume" onClick={() => setNotice("Preview audio is not connected yet.")}><Volume2 size={16} /></button>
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
              {selected.assetName && <div className="attached-asset"><FileImage size={14} /><span>{selected.assetName}</span><button onClick={() => updateSelected({ assetName: undefined, assetUrl: undefined, assetSourceUrl: undefined, assetProvider: undefined, assetLicense: undefined, assetLicenseUrl: undefined, assetAuthor: undefined })} aria-label="Remove attached file"><X size={14} /></button></div>}
            </div>
            <div className="inspector-section">
              <div className="section-label">SCENE ACTIONS</div>
              <div className="scene-action-grid">
                <button onClick={duplicateScene}><Copy size={14} />Duplicate</button><button onClick={deleteScene}><Trash2 size={14} />Delete</button>
                <button onClick={() => moveScene(-1)} disabled={activeIndex === 0}><ArrowUp size={14} />Move up</button><button onClick={() => moveScene(1)} disabled={activeIndex === scenes.length - 1}><ArrowDown size={14} />Move down</button>
              </div>
            </div>
          </>}
          <div className="inspector-foot"><WandSparkles size={15} /><span>AI scene generation and cloud rendering are not connected in this repository yet.</span></div>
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
      <input ref={projectInputRef} type="file" accept=".json,.lecture.json,application/json" hidden onChange={event => { importProject(event.target.files?.[0]); event.currentTarget.value = ""; }} />
      {isExporting && <div className="upload-toast" role="status"><span>Rendering WebM · {exportProgress}%</span><div style={{height:4,width:"100%",background:"#dbe4f4",borderRadius:9,overflow:"hidden"}}><i style={{display:"block",height:"100%",width:`${exportProgress}%`,background:"#4169d8"}}/></div><button onClick={() => { exportAbortRef.current = true; }} aria-label="Cancel export"><X size={15}/></button></div>}
      <input ref={mediaRef} type="file" accept="image/*,video/*" hidden onChange={(event) => { const file = event.target.files?.[0]; handleAsset(file, file?.type.startsWith("video/") ? "video" : "image"); event.currentTarget.value = ""; }} />
      <input ref={audioRef} type="file" accept="audio/*" hidden onChange={(event) => { handleAsset(event.target.files?.[0], "audio"); event.currentTarget.value = ""; }} />
      {showMediaLibrary && <FreeMediaLibrary onClose={() => setShowMediaLibrary(false)} onSelect={attachStockAsset} initialQuery={selected?.title || ""} />}
      {notice && <div className="upload-toast"><span>{notice}</span><button onClick={() => setNotice("")} aria-label="Dismiss"><X size={15} /></button></div>}
      </>}
    </main>
  );
}
