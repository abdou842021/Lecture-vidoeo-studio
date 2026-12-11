"use client";

import { useEffect, useRef } from "react";
import { AudioLines, Clapperboard, FolderOpen, Menu, MonitorPlay, PanelRight, Plus, Save, Settings2, Sparkles, Upload, X } from "lucide-react";

export type StudioWorkspace = "edit" | "media" | "motion" | "audio" | "deliver";

type Props = {
  activeWorkspace: StudioWorkspace;
  menuOpen: boolean;
  onSelect: (workspace: StudioWorkspace) => void;
  onToggleMenu: () => void;
  onNewScene: () => void;
  onOpen: () => void;
  onSave: () => void;
  onSettings: () => void;
  onExport: () => void;
  onToggleLibrary: () => void;
  onToggleInspector: () => void;
};

const workspaces = [
  { id: "edit", label: "Edit", description: "Storyboard and timeline", icon: Clapperboard },
  { id: "media", label: "Media", description: "Files and visual assets", icon: FolderOpen },
  { id: "motion", label: "Layouts", description: "Scene layout presets", icon: Sparkles },
  { id: "audio", label: "Audio", description: "Narration and sound", icon: AudioLines },
  { id: "deliver", label: "Deliver", description: "Preview and export", icon: MonitorPlay },
] as const;

export default function StudioWorkspaceNav(props: Props) {
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!props.menuOpen) return;
    const outside = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) props.onToggleMenu();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") props.onToggleMenu();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [props.menuOpen, props.onToggleMenu]);

  return (
    <nav className="studio-workspace-nav" aria-label="Studio workspaces">
      <div className="workspace-menu-wrap" ref={menuRef}>
        <button className="workspace-menu-trigger" type="button" aria-label={props.menuOpen ? "Close studio menu" : "Open studio menu"} aria-expanded={props.menuOpen} aria-haspopup="menu" onClick={props.onToggleMenu}>
          {props.menuOpen ? <X size={17} /> : <Menu size={18} />}
        </button>
        {props.menuOpen && <div className="workspace-menu-popover" role="menu">
          <div className="workspace-menu-heading">PROJECT</div>
          <button type="button" role="menuitem" onClick={props.onNewScene}><Plus size={15} />Add new scene</button>
          <button type="button" role="menuitem" onClick={props.onOpen}><FolderOpen size={15} />Open projects</button>
          <button type="button" role="menuitem" onClick={props.onSave}><Save size={15} />Save project</button>
          <div className="workspace-menu-divider" />
          <div className="workspace-menu-heading">STUDIO</div>
          <button type="button" role="menuitem" onClick={props.onSettings}><Settings2 size={15} />Settings</button>
          <button type="button" role="menuitem" onClick={props.onExport}><Upload size={15} />Export video</button>
        </div>}
      </div>
      <div className="workspace-nav-caption"><span>WORKSPACE</span><strong>Production</strong></div>
      <div className="workspace-nav-tabs" role="tablist" aria-label="Production areas">
        {workspaces.map(({ id, label, description, icon: Icon }) => <button key={id} type="button" role="tab" aria-selected={props.activeWorkspace === id} className={props.activeWorkspace === id ? "workspace-nav-tab active" : "workspace-nav-tab"} title={description} onClick={() => props.onSelect(id)}><Icon size={16} /><span>{label}</span></button>)}
      </div>
      <div className="workspace-nav-utilities">
        <button type="button" className="workspace-utility-button" aria-label="Open media library" onClick={props.onToggleLibrary}><FolderOpen size={15} /><span>Library</span></button>
        <button type="button" className="workspace-utility-button" aria-label="Open properties and settings" onClick={props.onToggleInspector}><PanelRight size={15} /><span>Properties</span></button>
      </div>
    </nav>
  );
}
