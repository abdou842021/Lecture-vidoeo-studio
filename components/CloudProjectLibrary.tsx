"use client";

import { useCallback, useEffect, useState } from "react";
import { Cloud, CloudDownload, CloudUpload, RefreshCw, Trash2 } from "lucide-react";
import { clearProjectMedia, saveProjectMedia } from "@/lib/local-media-vault";
import {
  deleteCloudProject, listCloudProjects, loadCloudProject, saveCloudProject,
  type CloudProjectSnapshot, type CloudProjectSummary, type CloudScene
} from "@/lib/cloud-projects";

type Props = {
  localProjectId: string;
  cloudProjectId?: string;
  snapshot: CloudProjectSnapshot;
  onSaved: (cloudProjectId: string) => void;
  onRestore: (project: {
    localProjectId: string;
    cloudProjectId: string;
    name: string;
    aspectRatio: CloudProjectSnapshot["aspectRatio"];
    showCaptions: boolean;
    musicVolume: number;
    scenes: CloudScene[];
    backgroundMusicFile?: File;
    sourceFilesCount: number;
  }) => void;
};

async function restoreFile(url: string, name: string, fallbackType: string): Promise<File> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not download cloud media "${name}".`);
  const blob = await response.blob();
  if (!blob.size) throw new Error(`Cloud media "${name}" is empty.`);
  return new File([blob], name, { type: blob.type || fallbackType, lastModified: Date.now() });
}

export default function CloudProjectLibrary({ localProjectId, cloudProjectId, snapshot, onSaved, onRestore }: Props) {
  const [projects, setProjects] = useState<CloudProjectSummary[]>([]);
  const [busy, setBusy] = useState<"refresh" | "save" | "open" | "delete" | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setBusy("refresh"); setError("");
    try { setProjects(await listCloudProjects()); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load cloud projects."); }
    finally { setBusy(null); }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  async function saveCurrent() {
    setBusy("save"); setError(""); setMessage("");
    try {
      const result = await saveCloudProject(snapshot, localProjectId, cloudProjectId);
      onSaved(result.cloudProjectId);
      setMessage(`Saved securely to your cloud library · ${new Date(result.savedAt).toLocaleString()}.`);
      setProjects(await listCloudProjects());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Cloud save failed.");
    } finally { setBusy(null); }
  }

  async function openProject(project: CloudProjectSummary) {
    setBusy("open"); setError(""); setMessage("");
    const nextLocalId = `cloud-${project.id}`;
    const createdUrls: string[] = [];
    try {
      const restored = await loadCloudProject(project.id);
      await clearProjectMedia(nextLocalId);
      const nextScenes: CloudScene[] = [];
      for (const scene of restored.scenes) {
        const next = { ...scene };
        if (typeof scene.assetUrl === "string" && /^https:\/\//i.test(scene.assetUrl)) {
          const kind = scene.kind === "video" ? "video/mp4" : "image/jpeg";
          const file = await restoreFile(scene.assetUrl, `${scene.title || "scene"}-media`, kind);
          await saveProjectMedia(nextLocalId, "scene-media", file, scene.id);
          next.assetUrl = URL.createObjectURL(file);
          createdUrls.push(next.assetUrl);
        }
        if (typeof scene.ttsAudioUrl === "string" && /^https:\/\//i.test(scene.ttsAudioUrl)) {
          const file = await restoreFile(scene.ttsAudioUrl, `${scene.title || "scene"}-narration.mp3`, "audio/mpeg");
          await saveProjectMedia(nextLocalId, "scene-audio", file, scene.id);
          next.ttsAudioUrl = URL.createObjectURL(file);
          createdUrls.push(next.ttsAudioUrl);
        }
        nextScenes.push(next);
      }
      let backgroundMusicFile: File | undefined;
      if (restored.backgroundMusicUrl) {
        backgroundMusicFile = await restoreFile(restored.backgroundMusicUrl, "background-music", "audio/mpeg");
        await saveProjectMedia(nextLocalId, "music", backgroundMusicFile);
      }
      onRestore({
        localProjectId: nextLocalId,
        cloudProjectId: restored.id,
        name: restored.name,
        aspectRatio: restored.aspectRatio,
        showCaptions: restored.showCaptions,
        musicVolume: restored.musicVolume,
        scenes: nextScenes,
        backgroundMusicFile,
        sourceFilesCount: restored.sourceFiles.length
      });
      setMessage(`Opened "${restored.name}" from cloud. ${restored.sourceFiles.length} source file(s) are available in the cloud record.`);
    } catch (reason) {
      for (const url of createdUrls) URL.revokeObjectURL(url);
      await clearProjectMedia(nextLocalId).catch(() => undefined);
      setError(reason instanceof Error ? reason.message : "Cloud project restore failed.");
    } finally { setBusy(null); }
  }

  async function removeProject(project: CloudProjectSummary) {
    if (!window.confirm(`Permanently delete cloud project "${project.title}" and its private files?`)) return;
    setBusy("delete"); setError(""); setMessage("");
    try {
      await deleteCloudProject(project.id);
      setProjects(items => items.filter(item => item.id !== project.id));
      if (project.id === cloudProjectId) onSaved("");
      setMessage(`Deleted cloud project "${project.title}".`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Cloud project deletion failed.");
    } finally { setBusy(null); }
  }

  return <section className="settings-group" aria-labelledby="cloud-project-library-title">
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
      <div><h3 id="cloud-project-library-title"><Cloud size={16} style={{ verticalAlign: "middle", marginRight: 7 }} />Cloud project library</h3><p className="field-hint">Save the current edit and its locally stored scene media to your private account, or restore a project on this device.</p></div>
      <button className="media-library-close" type="button" onClick={() => void refresh()} disabled={busy !== null} title="Refresh cloud library"><RefreshCw size={15} /></button>
    </div>
    <div className="settings-actions">
      <button className="beautify-button" type="button" onClick={() => void saveCurrent()} disabled={busy !== null}>
        <CloudUpload size={14} />{busy === "save" ? "Saving…" : cloudProjectId ? "Update cloud copy" : "Save current project to cloud"}
      </button>
      <button type="button" onClick={() => void refresh()} disabled={busy !== null}>Refresh library</button>
    </div>
    {message && <p className="field-hint" role="status">{message}</p>}
    {error && <p className="field-hint" role="alert" style={{ color: "#b42318" }}>{error}</p>}
    <div className="project-list-box">
      {projects.length === 0 ? <p className="field-hint">No cloud projects found. Save the current project to create your first cloud copy.</p> : projects.map(project => (
        <div key={project.id} className="project-row">
          <div style={{ minWidth: 0 }}>
            <strong>{project.title}</strong>
            <small>{project.aspect_ratio} · {project.language.toUpperCase()} · {new Date(project.updated_at).toLocaleString()}</small>
          </div>
          <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
            <button className="beautify-button" type="button" onClick={() => void openProject(project)} disabled={busy !== null}><CloudDownload size={13} />{busy === "open" ? "Opening…" : "Open"}</button>
            <button className="media-library-close" type="button" onClick={() => void removeProject(project)} disabled={busy !== null} aria-label={`Delete ${project.title}`}><Trash2 size={14} /></button>
          </div>
        </div>
      ))}
    </div>
    <p className="field-hint">Cloud save synchronizes the scene layout and files stored in this browser's media vault. External media URLs that were not downloaded into the vault remain references and may need reattachment. Cloud source-document records are preserved separately.</p>
  </section>;
}
