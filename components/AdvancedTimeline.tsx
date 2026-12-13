"use client";

import { useMemo, useState } from "react";
import { AudioLines, Captions, Film, Layers3, Minus, Plus, Type, ZoomIn, ZoomOut } from "lucide-react";

export type TimelineScene = {
  id: number;
  title: string;
  duration: string;
  kind: string;
  visualText?: string;
  description?: string;
  captions?: Array<{ startMs: number; endMs: number; text: string }>;
  ttsAudioUrl?: string;
  ttsVoice?: string;
  assetUrl?: string;
};

type Props = {
  scenes: TimelineScene[];
  activeScene: number;
  zoom: number;
  elapsedMs?: number;
  onZoomChange: (value: number) => void;
  onSelectScene: (id: number) => void;
  onReorder: (draggedId: number, targetId: number) => void;
  onDurationChange: (id: number, duration: string) => void;
};

function seconds(value: string) {
  const match = /^(\d{1,4}):(\d{2})$/.exec(value);
  return match ? Math.max(1, Number(match[1]) * 60 + Number(match[2])) : 15;
}
function timecode(total: number) {
  const safe = Math.max(1, Math.min(59999, Math.round(total)));
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}

export default function AdvancedTimeline({
  scenes, activeScene, zoom, elapsedMs = 0, onZoomChange, onSelectScene, onReorder, onDurationChange
}: Props) {
  const [dragId, setDragId] = useState<number | null>(null);
  const total = useMemo(() => scenes.reduce((sum, scene) => sum + seconds(scene.duration), 0), [scenes]);
  const playhead = total > 0 ? Math.min(100, (elapsedMs / (total * 1000)) * 100) : 0;
  const scale = zoom / 68;

  const changeDuration = (id: number, delta: number) => {
    const scene = scenes.find(item => item.id === id);
    if (!scene) return;
    onDurationChange(id, timecode(seconds(scene.duration) + delta));
  };

  const lane = (kind: "video" | "overlay" | "captions" | "audio") => (
    <div className={`advanced-track-row ${kind}-lane`} style={{ minWidth: Math.max(560, total * 7 * scale) }}>
      {scenes.map((scene, index) => {
        const hasCaption = Boolean(scene.captions?.length);
        const hasAudio = Boolean(scene.ttsAudioUrl);
        const width = Math.max(82, seconds(scene.duration) * 7 * scale);
        const available = kind === "video" || (kind === "overlay" && ["title", "text", "diagram", "caption"].includes(scene.kind))
          || (kind === "captions" && (hasCaption || Boolean(scene.description)))
          || (kind === "audio" && hasAudio);
        if (!available) return <div key={scene.id} className="advanced-track-empty" style={{ width }} />;
        return (
          <div
            key={scene.id}
            role="button"
            tabIndex={0}
            draggable
            onDragStart={() => setDragId(scene.id)}
            onDragOver={event => event.preventDefault()}
            onDrop={event => { event.preventDefault(); if (dragId !== null) onReorder(dragId, scene.id); setDragId(null); }}
            onDragEnd={() => setDragId(null)}
            onClick={() => onSelectScene(scene.id)}
            onKeyDown={event => { if (event.key === "Enter" || event.key === " ") onSelectScene(scene.id); }}
            className={`advanced-clip ${kind}-clip ${activeScene === scene.id ? "is-active" : ""} ${dragId === scene.id ? "is-dragging" : ""}`}
            style={{ width, flexBasis: width }}
            title={`${scene.title} · ${scene.duration}`}
          >
            {kind === "video" && <>
              <span className="advanced-clip-index">{String(index + 1).padStart(2, "0")}</span>
              <strong>{scene.title}</strong>
              <small>{scene.duration}</small>
              <span className="advanced-trim-controls">
                <button type="button" aria-label="Shorten clip by one second" onClick={event => { event.stopPropagation(); changeDuration(scene.id, -1); }}><Minus size={10}/></button>
                <button type="button" aria-label="Extend clip by one second" onClick={event => { event.stopPropagation(); changeDuration(scene.id, 1); }}><Plus size={10}/></button>
              </span>
            </>}
            {kind === "overlay" && <><Type size={12}/><span>{scene.visualText || scene.title}</span></>}
            {kind === "captions" && <><Captions size={12}/><span>{hasCaption ? `${scene.captions?.length} timed cues` : "Narration captions"}</span></>}
            {kind === "audio" && <><AudioLines size={13}/><span className="waveform">{Array.from({ length: 18 }, (_, i) => <i key={i} style={{ height: `${5 + ((i * 7 + scene.id) % 13)}px` }} />)}</span><small>{scene.ttsVoice || "Voice"}</small></>}
          </div>
        );
      })}
    </div>
  );

  return (
    <section className="advanced-timeline" aria-label="Multitrack video timeline">
      <header className="advanced-timeline-header">
        <div className="advanced-timeline-title"><Film size={16}/><strong>Multitrack timeline</strong><span>{scenes.length} scenes · {timecode(total)}</span></div>
        <div className="advanced-timeline-zoom">
          <button type="button" aria-label="Zoom out" onClick={() => onZoomChange(Math.max(40, zoom - 5))}><ZoomOut size={14}/></button>
          <input aria-label="Timeline zoom" type="range" min="40" max="100" step="5" value={zoom} onChange={event => onZoomChange(Number(event.target.value))}/>
          <button type="button" aria-label="Zoom in" onClick={() => onZoomChange(Math.min(100, zoom + 5))}><ZoomIn size={14}/></button>
          <span>{zoom}%</span>
        </div>
      </header>
      <div className="advanced-timeline-scroll">
        <div className="advanced-timeline-grid">
          <div className="advanced-track-labels">
            <div><Film size={13}/> Video</div>
            <div><Layers3 size={13}/> Titles & overlays</div>
            <div><Captions size={13}/> Captions</div>
            <div><AudioLines size={13}/> Narration</div>
          </div>
          <div className="advanced-track-stack">
            {lane("video")}{lane("overlay")}{lane("captions")}{lane("audio")}
            <div className="advanced-playhead" style={{ left: `${playhead}%` }} />
          </div>
        </div>
      </div>
      <p className="advanced-timeline-hint">Drag clips to reorder scenes · Use − / + on a video clip to trim its duration · Select any clip to edit it.</p>
    </section>
  );
}
