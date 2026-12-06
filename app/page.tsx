"use client";

import { useRef, useState } from "react";
import DocumentReader from "@/components/DocumentReader";
import {
  AudioLines, Captions, ChevronDown, ChevronLeft, ChevronRight, CircleHelp,
  Clapperboard, Clock3, FileAudio, FileImage, FileText, Film, FolderOpen,
  Grid2X2, ImagePlus, Layers3, LayoutDashboard, Library, Mic2, MoreHorizontal,
  Music2, Play, Plus, Scissors, Settings2, Sparkles, Square, Type, Upload,
  Volume2, WandSparkles, ZoomIn, ZoomOut
} from "lucide-react";

type Scene = { id: number; title: string; duration: string; kind: string; description: string };
const initialScenes: Scene[] = [
  { id: 1, title: "Introduction", duration: "00:12", kind: "title", description: "Introduce the central question and learning objective." },
  { id: 2, title: "Core concept", duration: "00:28", kind: "diagram", description: "Explain the main idea with a clear visual model." },
  { id: 3, title: "How it works", duration: "00:34", kind: "image", description: "Break the process into a sequence of simple steps." },
  { id: 4, title: "Key takeaways", duration: "00:18", kind: "text", description: "Review the most important points." }
];

const tools = [
  { label: "Select", icon: LayoutDashboard },
  { label: "Text", icon: Type },
  { label: "Media", icon: ImagePlus },
  { label: "Diagram", icon: Grid2X2 },
  { label: "Audio", icon: AudioLines },
  { label: "Captions", icon: Captions }
];

export default function Home() {
  const [scenes, setScenes] = useState(initialScenes);
  const [activeScene, setActiveScene] = useState(1);
  const [activeTool, setActiveTool] = useState("Select");
  const [playing, setPlaying] = useState(false);
  const [projectName, setProjectName] = useState("Untitled educational video");
  const [duration, setDuration] = useState("01:32");
  const [uploadedName, setUploadedName] = useState("");
  const [zoom, setZoom] = useState(68);
  const fileRef = useRef<HTMLInputElement>(null);
  const selected = scenes.find((scene) => scene.id === activeScene) ?? scenes[0];

  function addScene() {
    const id = Math.max(...scenes.map((scene) => scene.id), 0) + 1;
    setScenes([...scenes, { id, title: "New scene", duration: "00:15", kind: "text", description: "Add a clear explanation for this scene." }]);
    setActiveScene(id);
  }

  function updateSelected(patch: Partial<Scene>) {
    setScenes(scenes.map((scene) => scene.id === activeScene ? { ...scene, ...patch } : scene));
  }

  function handleUpload(file?: File) {
    if (!file) return;
    setUploadedName(file.name);
    setProjectName(file.name.replace(/\.[^/.]+$/, ""));
  }

  return (
    <main className="studio-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark"><Clapperboard size={19} /></div>
          <div><strong>Lecture Studio</strong><span>CREATIVE WORKSPACE</span></div>
        </div>
        <div className="top-divider" />
        <button className="project-name" onClick={() => {
          const next = window.prompt("Project name", projectName);
          if (next?.trim()) setProjectName(next.trim());
        }}>{projectName}<ChevronDown size={14} /></button>
        <div className="save-state"><span className="save-dot" /> Draft workspace</div>
        <div className="top-actions">
          <button className="icon-button" aria-label="Help"><CircleHelp size={17} /></button>
          <button className="icon-button" aria-label="Settings"><Settings2 size={17} /></button>
          <button className="share-button" onClick={() => window.alert("Export services will be connected in a later backend phase.")}>Export video <ChevronDown size={14} /></button>
        </div>
      </header>

      <DocumentReader />

      <div className="workspace">
        <aside className="left-panel">
          <div className="panel-heading"><span>PROJECT</span><MoreHorizontal size={17} /></div>
          <button className="nav-item selected"><Layers3 size={17} /> Scenes <span className="nav-count">{scenes.length}</span></button>
          <button className="nav-item" onClick={() => fileRef.current?.click()}><FolderOpen size={17} /> Import files</button>
          <button className="nav-item"><Library size={17} /> Media library</button>
          <div className="panel-separator" />
          <div className="panel-heading"><span>SCENE SEQUENCE</span><button className="tiny-icon" onClick={addScene} aria-label="Add scene"><Plus size={16} /></button></div>
          <div className="scene-list">
            {scenes.map((scene, index) => (
              <button key={scene.id} className={activeScene === scene.id ? "scene-card active" : "scene-card"} onClick={() => setActiveScene(scene.id)}>
                <div className="scene-thumb">
                  <span className="scene-number">{String(index + 1).padStart(2, "0")}</span>
                  {scene.kind === "diagram" ? <Grid2X2 size={21} /> : scene.kind === "image" ? <FileImage size={21} /> : scene.kind === "title" ? <Type size={21} /> : <FileText size={21} />}
                </div>
                <div className="scene-meta"><strong>{scene.title}</strong><span>{scene.duration} · {scene.kind}</span></div>
                <MoreHorizontal size={15} className="scene-more" />
              </button>
            ))}
          </div>
          <button className="add-scene" onClick={addScene}><Plus size={16} /> Add scene</button>
          <div className="left-bottom">
            <div className="storage-label"><span>WORKSPACE</span><span>Local draft</span></div>
            <div className="storage-track"><i /></div>
            <span className="muted-small">Your project is currently stored in this browser session.</span>
          </div>
        </aside>

        <section className="center-panel">
          <div className="canvas-toolbar">
            <div className="breadcrumb"><span>Scenes</span><ChevronRight size={14} /><strong>{selected?.title}</strong></div>
            <div className="canvas-tools">
              <span className="canvas-size">16:9 · 1920 × 1080</span>
              <button className="icon-button small" onClick={() => setZoom(Math.max(40, zoom - 5))} aria-label="Zoom out"><ZoomOut size={15} /></button>
              <span className="zoom-value">{zoom}%</span>
              <button className="icon-button small" onClick={() => setZoom(Math.min(100, zoom + 5))} aria-label="Zoom in"><ZoomIn size={15} /></button>
            </div>
          </div>
          <div className="canvas-stage">
            <div className="video-canvas" style={{ transform: `scale(${zoom / 68})` }}>
              <div className="canvas-glow" />
              <div className="canvas-content">
                <div className="eyebrow"><span /> LEARNING • EXPLAINED</div>
                <h1>{selected?.title === "Introduction" ? <>Ideas made<br/>understandable.</> : selected?.title}</h1>
                <p>{selected?.description}</p>
                <div className="canvas-bottom"><span>LECTURE STUDIO</span><span>01 / {String(scenes.length).padStart(2, "0")}</span></div>
              </div>
              <div className="canvas-shape shape-one" /><div className="canvas-shape shape-two" />
            </div>
          </div>
          <div className="playback-bar">
            <div className="playback-left"><button className="play-button" onClick={() => setPlaying(!playing)}>{playing ? <Square size={13} fill="currentColor" /> : <Play size={14} fill="currentColor" />}</button><span className="timecode">00:00 <i>/</i> {duration}</span></div>
            <div className="playback-track"><span /></div>
            <button className="icon-button small" aria-label="Volume"><Volume2 size={16} /></button>
          </div>
        </section>

        <aside className="right-panel">
          <div className="inspector-title"><div><span>PROPERTIES</span><strong>Scene settings</strong></div><Settings2 size={17} /></div>
          <div className="inspector-section">
            <div className="section-label">SCENE DETAILS</div>
            <label className="field-label">Scene title</label>
            <input className="text-field" value={selected?.title ?? ""} onChange={(event) => updateSelected({ title: event.target.value })} />
            <label className="field-label">Scene type</label>
            <div className="select-field">{selected?.kind}<ChevronDown size={14} /></div>
            <label className="field-label">Duration</label>
            <div className="duration-field"><Clock3 size={15} /><input value={selected?.duration ?? ""} onChange={(event) => updateSelected({ duration: event.target.value })} /></div>
          </div>
          <div className="inspector-section">
            <div className="section-label">CONTENT</div>
            <label className="field-label">Description / narration notes</label>
            <textarea className="notes-field" value={selected?.description ?? ""} onChange={(event) => updateSelected({ description: event.target.value })} rows={5} />
            <button className="outline-action"><Sparkles size={15} /> Generate scene content <span>Later</span></button>
          </div>
          <div className="inspector-section">
            <div className="section-label">QUICK INSERT</div>
            <div className="quick-grid">
              <button onClick={() => setActiveTool("Text")}><Type size={17} />Text</button>
              <button onClick={() => setActiveTool("Diagram")}><Grid2X2 size={17} />Diagram</button>
              <button onClick={() => setActiveTool("Media")}><ImagePlus size={17} />Image</button>
              <button onClick={() => setActiveTool("Audio")}><Mic2 size={17} />Voice</button>
            </div>
          </div>
          <div className="inspector-foot"><WandSparkles size={15} /><span>AI-assisted production tools will be connected after the core editor is in place.</span></div>
        </aside>
      </div>

      <section className="timeline-panel">
        <div className="timeline-header">
          <div className="timeline-title"><Film size={16} /><strong>Timeline</strong><span className="timeline-badge">EDIT</span></div>
          <div className="timeline-actions"><button className="icon-button small"><Scissors size={15} /></button><button className="icon-button small"><Music2 size={15} /></button><button className="icon-button small"><ZoomOut size={15} onClick={() => setZoom(Math.max(40, zoom - 5))} /></button><button className="icon-button small"><ZoomIn size={15} onClick={() => setZoom(Math.min(100, zoom + 5))} /></button></div>
        </div>
        <div className="timeline-body">
          <div className="track-labels">
            <div><Film size={14} /> Video 1</div><div><Captions size={14} /> Text</div><div><FileAudio size={14} /> Audio</div>
          </div>
          <div className="tracks">
            <div className="track-row video-track">{scenes.map((scene, index) => <button key={scene.id} onClick={() => setActiveScene(scene.id)} className={activeScene === scene.id ? "clip active" : "clip"} style={{ flex: Math.max(1, Number.parseInt(scene.duration.split(":")[1] ?? "15", 10)) + 12 }}><span>{String(index + 1).padStart(2, "0")}</span><strong>{scene.title}</strong><small>{scene.duration}</small></button>)}<button className="track-add" onClick={addScene}><Plus size={16} /></button></div>
            <div className="track-row text-track"><div className="text-clip"><Type size={13} /> Title & captions</div></div>
            <div className="track-row audio-track"><div className="audio-clip"><AudioLines size={14} /> Narration track <span>Not added</span></div></div>
          </div>
        </div>
      </section>

      <footer className="tool-dock">{tools.map(({ label, icon: Icon }) => <button key={label} className={activeTool === label ? "dock-tool active" : "dock-tool"} onClick={() => setActiveTool(label)}><Icon size={17} /><span>{label}</span></button>)}</footer>
      <input ref={fileRef} type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.mp3,.wav,.mp4,.png,.jpg,.jpeg" hidden onChange={(event) => handleUpload(event.target.files?.[0])} />
      {uploadedName && <div className="upload-toast"><Upload size={15} /> Selected: {uploadedName} <button onClick={() => setUploadedName("")}>×</button></div>}
    </main>
  );
}