"use client";

import { useMemo, useState } from "react";
import { AudioLines, Captions, Film, Layers3, Minus, Plus, Type, ZoomIn, ZoomOut } from "lucide-react";
import { useI18n } from "@/lib/i18n";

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
  return match ? Math.min(1800, Math.max(1, Number(match[1]) * 60 + Number(match[2]))) : 15;
}
function timecode(total: number) {
  const safe = Math.max(1, Math.min(1800, Math.round(total)));
  return String(Math.floor(safe / 60)).padStart(2, "0") + ":" + String(safe % 60).padStart(2, "0");
}

export default function AdvancedTimeline({
  scenes, activeScene, zoom, elapsedMs = 0, onZoomChange, onSelectScene, onReorder, onDurationChange
}: Props) {
  const { t } = useI18n();
  const [dragId, setDragId] = useState<number | null>(null);
  const total = useMemo(() => scenes.reduce((sum, scene) => sum + seconds(scene.duration), 0), [scenes]);
  const playhead = total > 0 ? Math.min(100, Math.max(0, (elapsedMs / (total * 1000)) * 100)) : 0;
  const scale = zoom / 68;

  const changeDuration = (id: number, delta: number) => {
    const scene = scenes.find(item => item.id === id);
    if (!scene) return;
    onDurationChange(id, timecode(seconds(scene.duration) + delta));
  };

  const lane = (kind: "video" | "overlay" | "captions" | "audio") => (
    <div className={"advanced-track-row " + kind + "-lane"} style={{ minWidth: Math.max(560, total * 7 * scale) }}>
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
            role="group"
            aria-label={scene.title + " · " + scene.duration}
            tabIndex={0}
            draggable
            onDragStart={() => setDragId(scene.id)}
            onDragOver={event => event.preventDefault()}
            onDrop={event => { event.preventDefault(); if (dragId !== null) onReorder(dragId, scene.id); setDragId(null); }}
            onDragEnd={() => setDragId(null)}
            onClick={() => onSelectScene(scene.id)}
            aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight"
            onKeyDown={event => {
              if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelectScene(scene.id); return; }
              if (event.altKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
                event.preventDefault();
                const targetIndex = index + (event.key === "ArrowLeft" ? -1 : 1);
                if (targetIndex >= 0 && targetIndex < scenes.length) onReorder(scene.id, scenes[targetIndex]!.id);
              }
            }}
            className={"advanced-clip " + kind + "-clip " + (activeScene === scene.id ? "is-active " : "") + (dragId === scene.id ? "is-dragging" : "")}
            style={{ width, flexBasis: width }}
            title={scene.title + " · " + scene.duration}
          >
            {kind === "video" && <>
              <span className="advanced-clip-index">{String(index + 1).padStart(2, "0")}</span>
              <strong>{scene.title}</strong>
              <small>{scene.duration}</small>
              <span className="advanced-trim-controls">
                <button type="button" aria-label={t("timelineShorten")} onClick={event => { event.stopPropagation(); changeDuration(scene.id, -1); }}><Minus size={10}/></button>
                <button type="button" aria-label={t("timelineExtend")} onClick={event => { event.stopPropagation(); changeDuration(scene.id, 1); }}><Plus size={10}/></button>
              </span>
            </>}
            {kind === "overlay" && <><Type size={12}/><span>{scene.visualText || scene.title}</span></>}
            {kind === "captions" && <><Captions size={12}/><span>{hasCaption ? String(scene.captions?.length) + " " + t("timelineCues") : t("timelineCaptionTrack")}</span></>}
            {kind === "audio" && <><AudioLines size={13}/><span className="waveform">{Array.from({ length: 18 }, (_, i) => <i key={i} style={{ height: (5 + ((i * 7 + scene.id) % 13)) + "px" }} />)}</span><small>{scene.ttsVoice || t("timelineVoice")}</small></>}
          </div>
        );
      })}
    </div>
  );

  return (
    <section className="advanced-timeline" aria-label={t("timelineMultitrack")}>
      <header className="advanced-timeline-header">
        <div className="advanced-timeline-title"><Film size={16}/><strong>{t("timelineMultitrack")}</strong><span>{scenes.length} {t("scenes")} · {timecode(total)}</span></div>
        <div className="advanced-timeline-zoom">
          <button type="button" aria-label={t("zoomOut")} onClick={() => onZoomChange(Math.max(40, zoom - 5))}><ZoomOut size={14}/></button>
          <input aria-label={t("timelineZoom")} type="range" min="40" max="200" step="5" value={zoom} onChange={event => onZoomChange(Number(event.target.value))}/>
          <button type="button" aria-label={t("zoomIn")} onClick={() => onZoomChange(Math.min(200, zoom + 5))}><ZoomIn size={14}/></button>
          <span>{zoom}%</span>
        </div>
      </header>
      <div className="advanced-timeline-scroll">
        <div className="advanced-timeline-grid">
          <div className="advanced-track-labels">
            <div><Film size={13}/> {t("timelineVideo")}</div>
            <div><Layers3 size={13}/> {t("timelineOverlays")}</div>
            <div><Captions size={13}/> {t("timelineCaptions")}</div>
            <div><AudioLines size={13}/> {t("timelineNarration")}</div>
          </div>
          <div className="advanced-track-stack">
            {lane("video")}{lane("overlay")}{lane("captions")}{lane("audio")}
            <div className="advanced-playhead" style={{ left: playhead + "%" }} />
          </div>
        </div>
      </div>
      <p className="advanced-timeline-hint">{t("timelineDragHint")}</p>
    </section>
  );
}
