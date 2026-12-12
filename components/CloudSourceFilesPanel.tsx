"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  deleteCloudSourceFile,
  getCloudSourceDownloadUrl,
  listCloudSourceFiles,
  mapCloudSourceFile,
  uploadCloudSourceFile,
  updateCloudSourceExtraction,
  type CloudSourceFile,
} from "@/lib/cloud/source-files";

type Props = { projectId: string; onClose: () => void };

export default function CloudSourceFilesPanel({ projectId, onClose }: Props) {
  const [files, setFiles] = useState<CloudSourceFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    const rows = await listCloudSourceFiles(projectId);
    setFiles(rows.map(mapCloudSourceFile));
  }, [projectId]);

  useEffect(() => {
    let active = true;
    void listCloudSourceFiles(projectId).then(rows => {
      if (active) setFiles(rows.map(mapCloudSourceFile));
    }).catch(error => {
      if (active) setMessage(error instanceof Error ? error.message : "Could not load cloud source files.");
    });
    return () => { active = false; };
  }, [projectId]);

  async function upload(file?: File) {
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      setMessage("The document exceeds the 25 MB extraction limit.");
      return;
    }
    setBusy(true);
    setMessage("Uploading and extracting lecture text…");
    try {
      const row = await uploadCloudSourceFile({ projectId, file, extractionStatus: "processing" });
      setFiles(current => [mapCloudSourceFile(row), ...current.filter(item => item.id !== row.id)]);
      const form = new FormData();
      form.append("file", file, file.name);
      const response = await fetch("/api/documents/extract", { method: "POST", body: form });
      const result = await response.json();
      if (!response.ok || typeof result.text !== "string") {
        await updateCloudSourceExtraction(row.id, "", "failed").catch(() => undefined);
        throw new Error(result.error || "Lecture text extraction failed.");
      }
      await updateCloudSourceExtraction(row.id, result.text, "done");
      await refresh();
      const warning = Array.isArray(result.warnings) && result.warnings.length ? " Review the extraction warnings before analysis." : "";
      setMessage(`Uploaded ${file.name}; extracted ${Number(result.words) || 0} words.${warning}`);
    } catch (error) {
      await refresh().catch(() => undefined);
      setMessage(error instanceof Error ? error.message : "Could not upload the lecture.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function download(file: CloudSourceFile) {
    if (!file.storagePath) return;
    try {
      const url = await getCloudSourceDownloadUrl(file.storagePath, 300, true);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not create a download link.");
    }
  }

  async function remove(file: CloudSourceFile) {
    if (!window.confirm(`Delete "${file.fileName}" from this cloud project?`)) return;
    setBusy(true);
    try {
      await deleteCloudSourceFile(file.id);
      setFiles(current => current.filter(item => item.id !== file.id));
      setMessage(`Deleted ${file.fileName}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not delete the source file.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="media-library-overlay" role="dialog" aria-modal="true" aria-labelledby="cloud-source-title">
      <section className="media-library-dialog studio-modal-compact">
        <header className="media-library-header">
          <div>
            <span>PRIVATE CLOUD LIBRARY</span>
            <h2 id="cloud-source-title">Lecture source files</h2>
            <p>Upload PDF, Word, PowerPoint, text, Markdown, CSV or supported images. Text extraction runs before analysis.</p>
          </div>
          <button className="media-library-close" onClick={onClose} aria-label="Close source files">×</button>
        </header>
        <input ref={inputRef} type="file" accept=".pdf,.docx,.pptx,.txt,.md,.csv,.png,.jpg,.jpeg,.webp" hidden onChange={event => void upload(event.target.files?.[0])} />
        <div className="director-actions" style={{ justifyContent: "flex-start", marginBottom: 12 }}>
          <button className="beautify-button" disabled={busy} onClick={() => inputRef.current?.click()}>{busy ? "Working…" : "Upload lecture file"}</button>
          <button className="media-library-close" disabled={busy} onClick={() => void refresh()}>Refresh list</button>
        </div>
        <div className="project-list-box">
          {files.length === 0 ? <p className="muted-small">No cloud source files are attached to this project yet.</p> : files.map(file => (
            <div className="project-row" key={file.id}>
              <div style={{ minWidth: 0 }}>
                <strong>{file.fileName}</strong>
                <small>{file.sizeBytes ? `${(file.sizeBytes / 1024 / 1024).toFixed(2)} MB · ` : ""}{file.extractionStatus}{file.extractedText ? ` · ${file.extractedText.length.toLocaleString()} extracted characters` : ""}</small>
              </div>
              <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                <button className="beautify-button" disabled={!file.storagePath || busy} onClick={() => void download(file)}>Download</button>
                <button className="media-library-close" disabled={busy} onClick={() => void remove(file)} aria-label={`Delete ${file.fileName}`}>Delete</button>
              </div>
            </div>
          ))}
        </div>
        {message && <p className="settings-note" role="status">{message}</p>}
        <p className="settings-note">Files are stored in the private studio-files bucket. Extraction is limited to 25 MB per upload; scanned PDFs and images may require the configured Gemini OCR key.</p>
      </section>
    </div>
  );
}
