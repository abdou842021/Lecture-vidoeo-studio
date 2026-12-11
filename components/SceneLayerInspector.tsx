"use client";

import { useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import type { SceneVisualLayer } from "@/video-engine/remotion/types";
import { normalizeSceneLayers, moveSceneLayerToPointer, nudgeSceneLayer } from "@/lib/scene-layer-editor";

type Props = {
  layers?: SceneVisualLayer[];
  onChange: (layers: SceneVisualLayer[]) => void;
};

export default function SceneLayerInspector({ layers, onChange }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ id: string; pointerId: number } | null>(null);
  const [dragPosition, setDragPosition] = useState<{ id: string; x: number; y: number } | null>(null);
  const normalized = useMemo(() => normalizeSceneLayers(layers), [layers]);
  const selected = normalized.find((layer) => layer.id === selectedId) ?? normalized[0];

  function add(kind: SceneVisualLayer["kind"]) {
    if (normalized.length >= 20) return;
    const id = `layer-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const layer: SceneVisualLayer = {
      id, kind, text: kind === "callout" ? "Key idea" : "New text",
      x: 10, y: kind === "callout" ? 72 : 12, width: kind === "callout" ? 42 : 80,
      height: 14, fontSize: kind === "callout" ? 22 : 30, color: "#ffffff",
      backgroundColor: kind === "callout" ? "#2457a6" : "transparent",
      opacity: 1, rotation: 0, zIndex: normalized.length + 1, align: "center"
    };
    onChange([...normalized, layer]);
    setSelectedId(id);
  }

  function patch(value: Partial<SceneVisualLayer>) {
    if (!selected) return;
    onChange(normalized.map((layer) => layer.id === selected.id ? { ...layer, ...value, id: layer.id } : layer));
  }

  function startLayerDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!selected) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { id: selected.id, pointerId: event.pointerId };
    setDragPosition({ id: selected.id, x: selected.x, y: selected.y });
  }

  function updateLayerDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!selected || dragRef.current?.id !== selected.id || dragRef.current.pointerId !== event.pointerId) return;
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    const moved = moveSceneLayerToPointer(selected, event.clientX, event.clientY, rect);
    setDragPosition({ id: selected.id, x: moved.x, y: moved.y });
  }

  function finishLayerDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!selected || dragRef.current?.id !== selected.id || dragRef.current.pointerId !== event.pointerId) return;
    const finalPosition = dragPosition;
    dragRef.current = null;
    setDragPosition(null);
    if (finalPosition?.id === selected.id) patch({ x: finalPosition.x, y: finalPosition.y });
  }

  function move(direction: -1 | 1) {
    if (!selected) return;
    const sorted = [...normalized].sort((a, b) => a.zIndex - b.zIndex);
    const index = sorted.findIndex((layer) => layer.id === selected.id);
    const target = index + direction;
    if (target < 0 || target >= sorted.length) return;
    [sorted[index], sorted[target]] = [sorted[target], sorted[index]];
    onChange(sorted.map((layer, zIndex) => ({ ...layer, zIndex })));
  }

  return (
    <div className="inspector-section">
      <div className="section-label">SCENE OVERLAY LAYERS · {normalized.length}/20</div>
      <p className="field-hint">Add editable text and callouts above the scene. Changes are saved with the project and sent to the video renderer.</p>
      <div className="scene-action-grid">
        <button type="button" onClick={() => add("text")} disabled={normalized.length >= 20}><Plus size={14} />Text layer</button>
        <button type="button" onClick={() => add("callout")} disabled={normalized.length >= 20}><Plus size={14} />Callout</button>
      </div>
      {normalized.length > 0 && (
        <>
          {selected && (
            <div className="scene-layer-positioner">
              <div className="scene-layer-positioner-heading">
                <strong>Canvas position</strong>
                <span>Drag the selected marker or use arrow keys</span>
              </div>
              <div className="scene-layer-positioner-stage" ref={stageRef}>
                <button
                  type="button"
                  className={selected.kind === "callout" ? "scene-layer-positioner-marker callout" : "scene-layer-positioner-marker"}
                  style={{ left: (dragPosition?.id === selected.id ? dragPosition.x : selected.x) + "%", top: (dragPosition?.id === selected.id ? dragPosition.y : selected.y) + "%" }}
                  aria-label={"Move selected " + selected.kind + " layer"}
                  title="Drag to reposition. Arrow keys move it; hold Shift for larger steps."
                  onPointerDown={startLayerDrag}
                  onPointerMove={updateLayerDrag}
                  onPointerUp={finishLayerDrag}
                  onPointerCancel={finishLayerDrag}
                  onKeyDown={(event) => {
                    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
                      event.preventDefault();
                      const moved = nudgeSceneLayer(selected, event.key as "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown", event.shiftKey ? 5 : 1);
                      patch({ x: moved.x, y: moved.y });
                    }
                  }}
                ><span>{selected.text.slice(0, 16) || "Empty layer"}</span></button>
              </div>
            </div>
          )}
          <label className="field-label">Layer</label>
          <select className="studio-select" value={selected?.id ?? ""} onChange={(event) => setSelectedId(event.target.value)}>
            {normalized.slice().sort((a, b) => a.zIndex - b.zIndex).map((layer) => (
              <option key={layer.id} value={layer.id}>{layer.kind === "callout" ? "Callout" : "Text"} · {layer.text.slice(0, 36) || "Untitled"}</option>
            ))}
          </select>
          {selected && (
            <>
              <label className="field-label">Text</label>
              <textarea className="notes-field" rows={2} maxLength={500} value={selected.text} onChange={(event) => patch({ text: event.target.value })} />
              <div className="director-grid" style={{ gridTemplateColumns: "1fr 1fr", marginTop: 8 }}>
                <label>Horizontal position · %<input className="text-field" type="number" min={0} max={100} value={selected.x} onChange={(event) => patch({ x: Number(event.target.value) })} /></label>
                <label>Vertical position · %<input className="text-field" type="number" min={0} max={100} value={selected.y} onChange={(event) => patch({ y: Number(event.target.value) })} /></label>
                <label>Width · %<input className="text-field" type="number" min={5} max={100} value={selected.width} onChange={(event) => patch({ width: Number(event.target.value) })} /></label>
                <label>Height · %<input className="text-field" type="number" min={3} max={100} value={selected.height} onChange={(event) => patch({ height: Number(event.target.value) })} /></label>
                <label>Font size<input className="text-field" type="number" min={10} max={100} value={selected.fontSize} onChange={(event) => patch({ fontSize: Number(event.target.value) })} /></label>
                <label>Rotation · °<input className="text-field" type="number" min={-180} max={180} value={selected.rotation} onChange={(event) => patch({ rotation: Number(event.target.value) })} /></label>
              </div>
              <div className="director-grid" style={{ gridTemplateColumns: "1fr 1fr", marginTop: 8 }}>
                <label>Text color<input className="text-field" type="color" value={selected.color} onChange={(event) => patch({ color: event.target.value })} /></label>
                <label>Callout background<input className="text-field" type="color" value={selected.backgroundColor === "transparent" ? "#2457a6" : selected.backgroundColor} onChange={(event) => patch({ backgroundColor: event.target.value })} /></label>
                <label>Opacity · {Math.round(selected.opacity * 100)}%<input type="range" min={0} max={100} value={Math.round(selected.opacity * 100)} onChange={(event) => patch({ opacity: Number(event.target.value) / 100 })} /></label>
                <label>Alignment<select className="studio-select" value={selected.align} onChange={(event) => patch({ align: event.target.value as SceneVisualLayer["align"] })}><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label>
              </div>
              <div className="scene-action-grid" style={{ marginTop: 8 }}>
                <button type="button" onClick={() => move(-1)}><ArrowDown size={14} />Send backward</button>
                <button type="button" onClick={() => move(1)}><ArrowUp size={14} />Bring forward</button>
                <button type="button" onClick={() => { onChange(normalized.filter((layer) => layer.id !== selected.id)); setSelectedId(null); }}><Trash2 size={14} />Remove layer</button>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
