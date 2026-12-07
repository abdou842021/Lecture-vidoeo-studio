"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import DocumentReader from "@/components/DocumentReader";
import FreeMediaLibrary, { type FreeMediaAsset } from "@/components/FreeMediaLibrary";
import LectureBeautifierWorkspace from "@/components/LectureBeautifierWorkspace";
import {
  AudioLines, Captions, ChevronDown, ChevronRight, CircleHelp, Clapperboard,
  Clock3, Copy, FileAudio, FileImage, FileText, Film, FolderOpen, Grid2X2,
  ImagePlus, Layers3, LayoutDashboard, Library, Mic2, MoreHorizontal, Music2,
  Play, Plus, Scissors, Settings2, Sparkles, Square, Trash2, Type, Upload,
  Volume2, WandSparkles, ZoomIn, ZoomOut, ArrowDown, ArrowUp, Undo2, Redo2,
  Move, MonitorPlay, SlidersHorizontal, Check, X, BookOpenText
} from "lucide-react";

type SceneKind = "title" | "text" | "diagram" | "image" | "video" | "audio" | "caption";
type TransitionKind = "fade" | "slide" | "zoom" | "wipe" | "none";
type EditorMode = "automatic" | "assisted" | "manual";
type StudioProject = { schemaVersion: 1; name: string; mode: EditorMode; scenes: Scene[]; exportedAt: string };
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
  const [mode, setMode] = useState<EditorMode>("assisted");
  const [projectLoaded, setProjectLoaded] = useState(false);
  const [showBeautifier, setShowBeautifier] = useState(false);
  const [showMediaLibrary, setShowMediaLibrary] = useState(false);
  const [zoom, setZoom] = useState(68);
  const [assetName, setAssetName] = useState("");
  const [notice, setNotice] = useState("");
  const [history, setHistory] = useState<Scene[][]>([]);
  const [future, setFuture] = useState<Scene[][]>([]);
  const mediaRef = useRef<HTMLInputElement>(null);
  const projectFileRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLInputElement>(null);
  const editGroupRef = useRef(false);
  const editTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selected = scenes.find((scene) => scene.id === activeScene) ?? scenes[0];
  const totalSeconds = useMemo(() => scenes.reduce((sum, scene) => sum + durationSeconds(scene.duration), 0), [scenes]);
  const duration = formatDuration(totalSeconds);
  const activeIndex = Math.max(0, scenes.findIndex((scene) => scene.id === activeScene));

  useEffect(() => { setTransitionKey((value) => value + 1); }, [activeScene]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("lecture-studio-project-v1");
      if (raw) {
        const saved = JSON.parse(raw) as Partial<StudioProject>;
        if (saved.schemaVersion === 1 && Array.isArray(saved.scenes) && saved.scenes.length) {
          setScenes(saved.scenes);
          if (typeof saved.name === "string") setProjectName(saved.name);
          if (saved.mode === "automatic" || saved.mode === "assisted" || saved.mode === "manual") setMode(saved.mode);
          setActiveScene(saved.scenes[0].id);
        }
      }
    } catch {
      setNotice("The previous local draft could not be read. A fresh project is open.");
    } finally {
      setProjectLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!projectLoaded) return;
    try {
      const payload: StudioProject = { schemaVersion: 1, name: projectName, mode, scenes, exportedAt: new Date().toISOString() };
      window.localStorage.setItem("lecture-studio-project-v1", JSON.stringify(payload));
    } catch {
      setNotice("Browser storage is full. Export the project file to keep a backup.");
    }
  }, [projectLoaded, projectName, mode, scenes]);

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

  function exportProject() {
    const payload: StudioProject = { schemaVersion: 1, name: projectName, mode, scenes, exportedAt: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${projectName.trim().replace(/[^a-z0-9-_]+/gi, "-") || "lecture-studio-project"}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    setNotice("Editable project backup exported as JSON. This is not an MP4 video.");
  }
  async function importProject(file?: File) {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as Partial<StudioProject>;
      if (parsed.schemaVersion !== 1 || !Array.isArray(parsed.scenes) || !parsed.scenes.length) throw new Error("Unsupported project file.");
      const valid = parsed.scenes.every((scene) => scene && typeof scene.id === "number" && typeof scene.title === "string" && typeof scene.duration === "string");
      if (!valid) throw new Error("The project file contains invalid scene data.");
      commit(parsed.scenes as Scene[]);
      if (typeof parsed.name === "string") setProjectName(parsed.name);
      if (parsed.mode === "automatic" || parsed.mode === "assisted" || parsed.mode === "manual") setMode(parsed.mode);
      setActiveScene(parsed.scenes[0].id);
      setNotice("Project imported. Changes are saved in this browser.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not import this project.");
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
    updateSelected({ assetName: file.name, assetUrl: undefined, assetSourceUrl: undefined, assetProvider: undefined, assetLicense: undefined, assetLicenseUrl: undefined, kind, visualText: file.name });
    setAssetName(file.name);
    setNotice(`${file.name} attached to the selected scene. The file remains local to this browser session.`);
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
        <div className="save-state"><span className="save-dot" /> Autosaved in this browser</div>
        <div className="top-actions">
          <button className="icon-button" aria-label="Undo" title="Undo" onClick={undo} disabled={!history.length}><Undo2 size={17} /></button>
          <button className="icon-button" aria-label="Redo" title="Redo" onClick={redo} disabled={!future.length}><Redo2 size={17} /></button>
          <button className="icon-button" aria-label="Help" title="Help" onClick={() => setNotice("Select a scene, then use the properties panel or the tool dock to edit it.")}><CircleHelp size={17} /></button>
          <button className="beautifier-launch" onClick={() => setShowBeautifier(true)}><BookOpenText size={15}/> Lecture Beautifier</button>
          <button className="icon-button" title="Import project backup" onClick={() => projectFileRef.current?.click()}><FolderOpen size={17} /></button>
          <button className="share-button" onClick={exportProject}>Save project <ChevronDown size={14} /></button>
        </div>
      </header>

      {showBeautifier ? <LectureBeautifierWorkspace onBack={() => setShowBeautifier(false)} /> : <>
      <div className="mode-toolbar">
        <div className="mode-label"><Sparkles size={15} /><span>PRODUCTION MODE</span></div>
        <div className="mode-options">
          <button className={mode === "automatic" ? "active" : ""} onClick={() => setMode("automatic")}>Automatic</button>
          <button className={mode === "assisted" ? "active" : ""} onClick={() => setMode("assisted")}>AI-assisted</button>
          <button className={mode === "manual" ? "active" : ""} onClick={() => setMode("manual")}>Manual editing</button>
        </div>
        <span className="mode-explanation">{mode === "automatic" ? "Target workflow: generate a complete draft automatically; generation service is not connected yet." : mode === "assisted" ? "Review and approve each AI-generated script, scene and visual before use." : "Edit scenes and timing directly. AI generation is optional."}</span>
      </div>
      <div className="workspace">
        <aside className="left-panel">
          <DocumentReader />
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
              <div className="canvas-glow" />
              {selected?.assetUrl && (selected.kind === "video" ? <video className="canvas-media-layer" src={selected.assetUrl} autoPlay muted loop playsInline /> : <img className="canvas-media-layer" src={selected.assetUrl} alt={selected.assetName || "Selected media"} />)}
              <div className="canvas-media-shade" />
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
              {selected.assetName && <div className="attached-asset"><FileImage size={14} /><span>{selected.assetName}{selected.assetProvider ? ` · ${selected.assetProvider}` : ""}{selected.assetLicense ? ` · ${selected.assetLicense}` : ""}</span>{selected.assetSourceUrl && <a href={selected.assetSourceUrl} target="_blank" rel="noreferrer" aria-label="Open media source"><FolderOpen size={13} /></a>}<button onClick={() => updateSelected({ assetName: undefined, assetUrl: undefined, assetSourceUrl: undefined, assetProvider: undefined, assetLicense: undefined, assetLicenseUrl: undefined })} aria-label="Remove attached file"><X size={14} /></button></div>}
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
      <input ref={projectFileRef} type="file" accept="application/json,.json" hidden onChange={(event) => { void importProject(event.target.files?.[0]); event.currentTarget.value = ""; }} />
      <input ref={mediaRef} type="file" accept="image/*,video/*" hidden onChange={(event) => { const file = event.target.files?.[0]; handleAsset(file, file?.type.startsWith("video/") ? "video" : "image"); event.currentTarget.value = ""; }} />
      <input ref={audioRef} type="file" accept="audio/*" hidden onChange={(event) => { handleAsset(event.target.files?.[0], "audio"); event.currentTarget.value = ""; }} />
      {showMediaLibrary && <FreeMediaLibrary initialQuery={selected?.visualText || selected?.title || ""} onClose={() => setShowMediaLibrary(false)} onSelect={(asset: FreeMediaAsset) => { updateSelected({ kind: asset.kind, assetName: asset.title, assetUrl: asset.mediaUrl, assetSourceUrl: asset.sourceUrl, assetProvider: asset.provider, assetLicense: asset.license, assetLicenseUrl: asset.licenseUrl, visualText: asset.title }); setNotice(`${asset.provider} media attached to this scene. Review its license before publishing.`); setShowMediaLibrary(false); }} />}
      {notice && <div className="upload-toast"><span>{notice}</span><button onClick={() => setNotice("")} aria-label="Dismiss"><X size={15} /></button></div>}
      </>}
    </main>
  );
}
