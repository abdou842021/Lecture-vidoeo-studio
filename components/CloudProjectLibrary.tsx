"use client";

import { useCallback, useEffect, useState } from "react";
import { Cloud, CloudDownload, CloudUpload, RefreshCw, Trash2, FileText } from "lucide-react";
import { clearProjectMedia, saveProjectMedia } from "@/lib/local-media-vault";
import { isStudioCloudConfigured } from "@/lib/supabase-browser";
import {
  deleteCloudProject, deleteCloudSourceFile, listCloudProjects, listCloudSourceFiles, loadCloudProject, saveCloudProject, uploadCloudSourceFile, updateCloudSourceExtraction,
  type CloudProjectSnapshot, type CloudProjectSummary, type CloudScene
} from "@/lib/cloud-projects";

type LocalProjectMigration = { localProjectId: string; cloudProjectId?: string; snapshot: CloudProjectSnapshot };

type Props = {
  localProjectId: string;
  localProjects: LocalProjectMigration[];
  onBulkSaved: (updates: Array<{ localProjectId: string; cloudProjectId: string }>) => void;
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

export default function CloudProjectLibrary({ localProjectId, cloudProjectId, snapshot, localProjects, onSaved, onBulkSaved, onRestore }: Props) {
  const [projects, setProjects] = useState<CloudProjectSummary[]>([]);
  const [busy, setBusy] = useState<"refresh" | "save" | "bulk" | "open" | "delete" | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [sources, setSources] = useState<Array<{ id: string; file_name: string; size_bytes: number | null; extraction_status: string; extracted_text: string | null; download_url: string }>>([]);

  const refresh = useCallback(async () => {
    if (!isStudioCloudConfigured()) {
      setProjects([]); setSources([]);
      setError("Cloud library is unavailable until the target Supabase URL and publishable key are configured.");
      setBusy(null);
      return;
    }
    setBusy("refresh"); setError("");
    try {
      setProjects(await listCloudProjects());
      setSources(cloudProjectId ? await listCloudSourceFiles(cloudProjectId) : []);
    }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load cloud projects."); }
    finally { setBusy(null); }
  }, [cloudProjectId]);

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

  async function migrateAllLocalProjects() {
    if (!localProjects.length) { setMessage("There are no local projects to migrate."); return; }
    setBusy("bulk"); setError(""); setMessage("");
    const updates: Array<{ localProjectId: string; cloudProjectId: string }> = [];
    const failures: string[] = [];
    for (const local of localProjects) {
      try {
        const saved = await saveCloudProject(local.snapshot, local.localProjectId, local.cloudProjectId);
        updates.push({ localProjectId: local.localProjectId, cloudProjectId: saved.cloudProjectId });
      } catch (reason) {
        failures.push(local.snapshot.name + ": " + (reason instanceof Error ? reason.message : "save failed"));
      }
    }
    onBulkSaved([...updates]);
    try { setProjects(await listCloudProjects()); } catch { /* Preserve migration result below. */ }
    setBusy(null);
    if (failures.length) {
      setMessage("Migrated " + updates.length + " of " + localProjects.length + " local projects.");
      setError("Some projects could not be migrated: " + failures.join(" · "));
    } else {
      setMessage("Successfully migrated all " + updates.length + " local projects and their browser-stored media.");
    }
  }
  async function openProject(project: CloudProjectSummary) {
    setBusy("open"); setError(""); setMessage("");
    const previousLocalId = `cloud-${project.id}`;
    const restoreLocalId = `${previousLocalId}-restore-${crypto.randomUUID()}`;
    const createdUrls: string[] = [];
    try {
      const restored = await loadCloudProject(project.id);
      const nextScenes: CloudScene[] = [];
      for (const scene of restored.scenes) {
        const next = { ...scene };
        if (typeof scene.assetUrl === "string" && /^https:\/\//i.test(scene.assetUrl)) {
          const kind = scene.kind === "video" ? "video/mp4" : "image/jpeg";
          const file = await restoreFile(scene.assetUrl, `${scene.title || "scene"}-media`, kind);
          await saveProjectMedia(restoreLocalId, "scene-media", file, scene.id);
          const localMediaUrl = URL.createObjectURL(file);
          next.assetUrl = localMediaUrl;
          createdUrls.push(localMediaUrl);
        }
        if (typeof scene.ttsAudioUrl === "string" && /^https:\/\//i.test(scene.ttsAudioUrl)) {
          const file = await restoreFile(scene.ttsAudioUrl, `${scene.title || "scene"}-narration.mp3`, "audio/mpeg");
          await saveProjectMedia(restoreLocalId, "scene-audio", file, scene.id);
          const localAudioUrl = URL.createObjectURL(file);
          next.ttsAudioUrl = localAudioUrl;
          next.ttsAudioFileName = file.name;
          createdUrls.push(localAudioUrl);
        }
        nextScenes.push(next);
      }
      let backgroundMusicFile: File | undefined;
      if (restored.backgroundMusicUrl) {
        backgroundMusicFile = await restoreFile(restored.backgroundMusicUrl, "background-music", "audio/mpeg");
        await saveProjectMedia(restoreLocalId, "music", backgroundMusicFile);
      }
      onRestore({
        localProjectId: restoreLocalId,
        cloudProjectId: restored.id,
        name: restored.name,
        aspectRatio: restored.aspectRatio,
        showCaptions: restored.showCaptions,
        musicVolume: restored.musicVolume,
        scenes: nextScenes,
        backgroundMusicFile,
        sourceFilesCount: restored.sourceFiles.length
      });
      // The new media set is fully staged before the editor switches projects. Only now
      // may the previous stable cloud-restore cache be cleared.
      await clearProjectMedia(previousLocalId).catch(() => undefined);
      setMessage(`Opened "${restored.name}" from cloud. ${restored.sourceFiles.length} source file(s) are available in the cloud record.`);
    } catch (reason) {
      for (const url of createdUrls) URL.revokeObjectURL(url);
      await clearProjectMedia(restoreLocalId).catch(() => undefined);
      setError(reason instanceof Error ? reason.message : "Cloud project restore failed.");
    } finally { setBusy(null); }
  }

  async function uploadSource(file?: File) {
    if (!file) return;
    if (!cloudProjectId) { setError("Save this project to the cloud before uploading source documents."); return; }
    if (file.size > 25 * 1024 * 1024) { setError("Document extraction accepts files up to 25 MB. Split this document and upload the parts separately."); return; }
    setBusy("save"); setError(""); setMessage("");
    let sourceId = "";
    try {
      const record = await uploadCloudSourceFile(cloudProjectId, file);
      sourceId = record.id;
      const form = new FormData(); form.append("file", file);
      const response = await fetch("/api/documents/extract", { method: "POST", body: form });
      const result = await response.json().catch(() => null);
      if (!response.ok || typeof result?.text !== "string") {
        await updateCloudSourceExtraction(sourceId, "", "failed");
        throw new Error(result?.error || "The source file was stored, but text extraction failed.");
      }
      await updateCloudSourceExtraction(sourceId, result.text, "done");
      setMessage("Uploaded and extracted " + file.name + " · " + (result.words ?? 0) + " words. Source and text are stored privately.");
      setSources(await listCloudSourceFiles(cloudProjectId));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Source document upload failed.");
      if (sourceId) { try { setSources(await listCloudSourceFiles(cloudProjectId)); } catch { /* preserve original error */ } }
    } finally { setBusy(null); }
  }

  async function removeSource(sourceId: string) {
    if (!window.confirm("Delete this source document and its extracted text from the cloud project?")) return;
    setBusy("delete"); setError("");
    try { await deleteCloudSourceFile(sourceId); setSources(items => items.filter(item => item.id !== sourceId)); setMessage("Source document deleted from private cloud storage."); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not delete the source document."); }
    finally { setBusy(null); }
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
      <button type="button" onClick={() => void migrateAllLocalProjects()} disabled={busy !== null || localProjects.length === 0}>
        <CloudUpload size={14} />{busy === "bulk" ? "Migrating local projects…" : "Migrate all local projects (" + localProjects.length + ")"}
      </button>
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
    <div style={{ marginTop: 14, borderTop: "1px solid var(--studio-border, #dce4ef)", paddingTop: 14 }}>
      <h4 style={{ margin: "0 0 8px" }}><FileText size={15} style={{ verticalAlign: "middle", marginRight: 6 }} />Cloud source documents</h4>
      <label className="beautify-button" style={{ display: "inline-flex", alignItems: "center", gap: 7, cursor: cloudProjectId ? "pointer" : "not-allowed", opacity: cloudProjectId ? 1 : 0.55 }}>
        <CloudUpload size={14} />Upload PDF / Word / PowerPoint / text
        <input type="file" accept=".pdf,.docx,.pptx,.txt,.md,.markdown,.csv" hidden disabled={!cloudProjectId || busy !== null} onChange={event => { const file = event.currentTarget.files?.[0]; void uploadSource(file); event.currentTarget.value = ""; }} />
      </label>
      {!cloudProjectId && <p className="field-hint">Save the current project to cloud first to enable source-document uploads.</p>}
      {sources.map(source => <div key={source.id} className="project-row">
        <div style={{ minWidth: 0, flex: 1 }}><strong>{source.file_name}</strong><small>{source.size_bytes ? (source.size_bytes / 1024 / 1024).toFixed(1) + " MB" : "File"} · {source.extraction_status}</small>
          {source.extracted_text && <details style={{ marginTop: 6 }}><summary style={{ cursor: "pointer", fontSize: 12 }}>View extracted text</summary><pre style={{ whiteSpace: "pre-wrap", maxHeight: 220, overflow: "auto", fontSize: 12, padding: 8, borderRadius: 8, background: "var(--studio-panel, #f5f7fb)" }}>{source.extracted_text}</pre></details>}
        </div>
        <div style={{ display: "flex", gap: 6, flexShrink: 0 }}><a className="beautify-button" href={source.download_url} target="_blank" rel="noreferrer">Download</a><button className="media-library-close" type="button" disabled={busy !== null} onClick={() => void removeSource(source.id)} aria-label={"Delete " + source.file_name}><Trash2 size={14} /></button></div>
      </div>)}
    </div>
    <p className="field-hint">Cloud save synchronizes scene layout and media stored in this browser. External URLs not downloaded into the media vault remain references and may need reattachment. Source files and extracted text are stored separately in the private cloud workspace.</p>
  </section>;
}
