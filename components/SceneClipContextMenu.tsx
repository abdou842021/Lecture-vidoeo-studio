"use client";

import { ChevronDown, ChevronUp, Copy, Layers3, Scissors, Trash2 } from "lucide-react";

export type SceneClipAction = "duplicate" | "split" | "merge-next" | "move-earlier" | "move-later" | "delete";

type Props = {
  sceneId: number;
  x: number;
  y: number;
  canMoveEarlier: boolean;
  canMoveLater: boolean;
  canMergeNext: boolean;
  canDelete: boolean;
  canSplit: boolean;
  onClose: () => void;
  onAction: (action: SceneClipAction, sceneId: number) => void;
};

export default function SceneClipContextMenu(props: Props) {
  const entries = [
    { action: "duplicate" as const, label: "Duplicate scene", icon: Copy },
    { action: "split" as const, label: "Split at text midpoint", icon: Scissors, disabled: !props.canSplit },
    { action: "merge-next" as const, label: "Merge with next", icon: Layers3, disabled: !props.canMergeNext },
    { action: "move-earlier" as const, label: "Move earlier", icon: ChevronUp, disabled: !props.canMoveEarlier },
    { action: "move-later" as const, label: "Move later", icon: ChevronDown, disabled: !props.canMoveLater },
    { action: "delete" as const, label: "Delete scene", icon: Trash2, disabled: !props.canDelete, danger: true },
  ];

  return (
    <div
      onPointerDown={(event) => { if (event.target === event.currentTarget) props.onClose(); }}
      onContextMenu={(event) => { event.preventDefault(); props.onClose(); }}
      style={{ position: "fixed", inset: 0, zIndex: 1000 }}
      aria-label="Close scene menu"
    >
      <div
        role="menu"
        aria-label="Scene actions"
        onPointerDown={(event) => event.stopPropagation()}
        style={{
          position: "fixed",
          left: Math.min(props.x, Math.max(8, window.innerWidth - 248)),
          top: Math.min(props.y, Math.max(8, window.innerHeight - 286)),
          width: 236,
          padding: 6,
          border: "1px solid #d8e0eb",
          borderRadius: 10,
          background: "#ffffff",
          boxShadow: "0 12px 32px rgba(23, 37, 58, .18)",
          color: "#243247",
          direction: "ltr",
        }}
      >
        <div style={{ padding: "7px 10px", color: "#64748b", fontSize: 10, fontWeight: 700 }}>SCENE ACTIONS</div>
        {entries.map((entry) => {
          const Icon = entry.icon;
          return (
            <button
              key={entry.action}
              type="button"
              role="menuitem"
              disabled={entry.disabled}
              onClick={() => { props.onAction(entry.action, props.sceneId); props.onClose(); }}
              style={{
                width: "100%", display: "flex", alignItems: "center", gap: 9,
                padding: "9px 10px", border: 0, borderRadius: 6,
                background: "transparent", textAlign: "left", fontSize: 12,
                color: entry.danger ? "#b42318" : "#243247",
                opacity: entry.disabled ? 0.38 : 1,
                cursor: entry.disabled ? "not-allowed" : "pointer",
              }}
            >
              <Icon size={14} /><span>{entry.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
