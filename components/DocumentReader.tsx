"use client";

import { useEffect, useRef, useState } from "react";
import {
  FileText, Upload, LoaderCircle, Copy, CheckCircle2, AlertCircle,
  ChevronDown, ChevronUp, Clapperboard, Sparkles, ArrowUp, ArrowDown, Trash2, Merge, PenLine
} from "lucide-react";
import LectureBeautifier from "@/components/LectureBeautifier";

export type GeneratedScene = {
  id?: number;
  title: string;
  duration: string;
  kind: "title" | "text" | "diagram" | "image" | "video" | "caption";
  diagramType?: "flowchart" | "comparison" | "timeline" | "cards" | "concept-map" | "table" | "chart" | "hierarchy" | "venn" | "matrix" | "quiz" | "vocabulary" | "pyramid" | "steps" | "waveform";
  bullets?: string[];
  terms?: Array<{ term: string; meaning?: string; imageUrl?: string; imageTitle?: string }>;
  description: string;
  visualText: string;
  background: string;
  transition: "fade" | "slide" | "zoom" | "wipe" | "flip" | "push" | "none";
  captionStyle?: "pill" | "big" | "tiktok";
  mediaFilter?: "none" | "vivid" | "cinematic" | "noir" | "warm" | "cool" | "mono";
  mediaQuery?: string;
  assetName?: string;
  assetUrl?: string;
  assetSourceUrl?: string;
  assetProvider?: string;
  assetLicense?: string;
  assetLicenseUrl?: string;
  assetAuthor?: string;
  generatedImageId?: string;
  ttsAudioId?: string;
  ttsAudioUrl?: string;
  ttsVoice?: string;
  audioDurationSec?: number;
  captions?: { startMs: number; endMs: number; text: string }[];
  layers?: Array<{
    id: number;
    kind: "image" | "text" | "shape";
    x: number;
    y: number;
    width: number;
    text?: string;
    assetUrl?: string;
    assetName?: string;
    fontSize?: number;
    color?: string;
    opacity?: number;
  }>;
};

type ExtractResult = {
  id: string;
  filename: string;
  format: string;
  pages?: number;
  words: number;
  characters: number;
  text: string;
  warnings: string[];
};

function mergeDocuments(docs: ExtractResult[], cleanDuplicates: boolean): string {
  if (!cleanDuplicates) {
    return docs.map((d, i) => `=== Lecture ${i + 1}: ${d.filename} ===\n\n${d.text}`).join("\n\n");
  }
  const seen = new Set<string>();
  const sections: string[] = [];
  for (let i = 0; i < docs.length; i += 1) {
    const doc = docs[i];
    const lines = doc.text.split("\n");
    const kept: string[] = [];
    for (const line of lines) {
      const normalized = line.trim().toLowerCase();
      if (normalized.length > 24 && seen.has(normalized)) continue;
      if (normalized.length > 24) seen.add(normalized);
      kept.push(line);
    }
    sections.push(`=== Lecture ${i + 1}: ${doc.filename} ===\n\n${kept.join("\n").trim()}`);
  }
  return sections.join("\n\n");
}

export default function DocumentReader({
  onCreateStoryboard,
  onAutoProduceProject,
  initialScriptText,
  autoProduceVoice
}: {
  onCreateStoryboard?: (scenes: GeneratedScene[]) => void;
  onAutoProduceProject?: (payload: { projectName: string; scenes: GeneratedScene[]; provider?: string; warnings?: string[]; coverage?: { sentencesTotal: number; sentencesUncovered: number; supplementedScenes: number; uncoveredSentences?: string[] } }) => void;
  initialScriptText?: string;
  autoProduceVoice?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [inputMode, setInputMode] = useState<"upload" | "script">("upload");
  const [docs, setDocs] = useState<ExtractResult[]>([]);
  const [editableText, setEditableText] = useState("");
  const [activeFilename, setActiveFilename] = useState("lecture");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState(true);
  const [copied, setCopied] = useState(false);
  const [analysis, setAnalysis] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [storyboarding, setStoryboarding] = useState(false);
  const [autoProducing, setAutoProducing] = useState(false);
  const [providerUsed, setProviderUsed] = useState("");

  useEffect(() => {
    if (initialScriptText?.trim()) {
      setEditableText(initialScriptText);
      setInputMode("script");
      setExpanded(true);
      setActiveFilename("beautified-lecture");
    }
  }, [initialScriptText]);

  // Persist the lecture source (files + edited text) in this browser so it
  // survives navigation to Beautifier/Study Tools and back instead of
  // forcing a re-upload. Restored once on mount; saved debounced.
  const sourceRestoredRef = useRef(false);
  useEffect(() => {
    if (sourceRestoredRef.current) return;
    sourceRestoredRef.current = true;
    if (initialScriptText?.trim()) return;
    try {
      const raw = window.localStorage.getItem("lecture-studio-source-v1");
      if (!raw) return;
      const saved = JSON.parse(raw) as { docs?: ExtractResult[]; editableText?: string; activeFilename?: string };
      // Script-only drafts (pasted/typed text with no uploaded docs) must
      // restore too — requiring docs.length silently dropped them.
      if (typeof saved.editableText === "string" && (saved.editableText || (Array.isArray(saved.docs) && saved.docs.length))) {
        setDocs(Array.isArray(saved.docs) ? saved.docs : []);
        setEditableText(saved.editableText);
        if (saved.activeFilename) setActiveFilename(saved.activeFilename);
      }
    } catch {}
  }, []);
  const sourceLatestRef = useRef({ docs, editableText, activeFilename });
  useEffect(() => {
    if (!sourceRestoredRef.current) return;
    sourceLatestRef.current = { docs, editableText, activeFilename };
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem("lecture-studio-source-v1", JSON.stringify({ docs, editableText, activeFilename }));
      } catch {
        // Quota exceeded (very large lecture): keep the largest doc only.
        try {
          const largest = [...docs].sort((a, b) => b.text.length - a.text.length)[0];
          window.localStorage.setItem("lecture-studio-source-v1", JSON.stringify({ docs: largest ? [largest] : [], editableText: editableText.slice(0, 200_000), activeFilename }));
        } catch {}
      }
    }, 600);
    return () => window.clearTimeout(timer);
  }, [docs, editableText, activeFilename]);
  // Flush a pending debounced save on unmount/pagehide (e.g. jumping to the
  // Beautifier within 600ms of typing) so the last edit is not lost.
  useEffect(() => {
    const flushSource = () => {
      if (!sourceRestoredRef.current) return;
      try { window.localStorage.setItem("lecture-studio-source-v1", JSON.stringify(sourceLatestRef.current)); } catch {}
    };
    window.addEventListener("pagehide", flushSource);
    return () => { window.removeEventListener("pagehide", flushSource); flushSource(); };
  }, []);

  async function readFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setBusy(true);
    setError("");
    setAnalysis("");
    setProviderUsed("");
    const newlyExtracted: ExtractResult[] = [];
    try {
      for (let i = 0; i < fileList.length; i += 1) {
        const file = fileList[i];
        const data = new FormData();
        data.append("file", file);
        const response = await fetch("/api/documents/extract", { method: "POST", body: data });
        const payload = await response.json().catch(() => null);
        if (!response.ok) throw new Error(payload?.error || `Could not read ${file.name} (HTTP ${response.status}).`);
        if (!payload || typeof payload.text !== "string" || !payload.text.trim()) {
          throw new Error(`No readable text found in ${file.name}.`);
        }
        newlyExtracted.push({ ...(payload as Omit<ExtractResult, "id">), id: `${Date.now()}-${i}` });
      }
      const nextDocs = [...docs, ...newlyExtracted];
      setDocs(nextDocs);
      setActiveFilename(nextDocs.length === 1 ? nextDocs[0].filename : `merged-${nextDocs.length}-lectures`);
      setEditableText(nextDocs.length === 1 ? nextDocs[0].text : mergeDocuments(nextDocs, false));
      setExpanded(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unexpected error while reading files.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  function confirmOverwriteEdits(action: string): boolean {
    const merged = docs.length ? mergeDocuments(docs, false) : "";
    if (editableText.trim() && editableText !== merged) {
      return window.confirm(`Your manual edits in the text box will be replaced when you ${action}. Continue?`);
    }
    return true;
  }

  function moveDoc(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= docs.length) return;
    if (!confirmOverwriteEdits("reorder documents")) return;
    const next = [...docs];
    [next[index], next[target]] = [next[target], next[index]];
    setDocs(next);
    setEditableText(mergeDocuments(next, false));
  }

  function removeDoc(id: string) {
    if (!confirmOverwriteEdits("remove a document")) return;
    const next = docs.filter((d) => d.id !== id);
    setDocs(next);
    setEditableText(next.length ? mergeDocuments(next, false) : "");
  }

  function applyMerge(cleanDuplicates: boolean) {
    if (!docs.length) return;
    if (!confirmOverwriteEdits(cleanDuplicates ? "merge and clean duplicates" : "merge documents")) return;
    setEditableText(mergeDocuments(docs, cleanDuplicates));
  }

  async function analyzeLecture() {
    if (editableText.trim().length < 100) {
      setError("Enter or extract at least 100 characters first.");
      return;
    }
    setAnalyzing(true); setError(""); setAnalysis("");
    try {
      const response = await fetch("/api/documents/analyze", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: editableText }) });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || `Lecture analysis failed (HTTP ${response.status}).`);
      if (typeof payload?.analysis !== "string" || !payload.analysis.trim()) throw new Error("The analysis service returned an empty result.");
      setAnalysis(payload.analysis);
      setProviderUsed(typeof payload.provider === "string" ? payload.provider : "AI");
    } catch (e) { setError(e instanceof Error ? e.message : "Lecture analysis failed."); }
    finally { setAnalyzing(false); }
  }

  async function generateStoryboard() {
    if (!onCreateStoryboard || editableText.trim().length < 250) {
      setError("Provide at least 250 characters to generate a storyboard.");
      return;
    }
    setStoryboarding(true); setError("");
    try {
      const response = await fetch("/api/video/storyboard", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: editableText }) });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || "Storyboard generation failed.");
      if (!Array.isArray(payload?.scenes) || payload.scenes.length < 3) throw new Error("The AI did not return a usable storyboard.");
      onCreateStoryboard(payload.scenes as GeneratedScene[]);
      setProviderUsed(typeof payload.provider === "string" ? payload.provider : "AI");
    } catch (e) { setError(e instanceof Error ? e.message : "Storyboard generation failed."); }
    finally { setStoryboarding(false); }
  }

  async function autoProduceLectureVideo() {
    if (!onAutoProduceProject || editableText.trim().length < 40) {
      setError("Provide at least 40 characters of lecture or script text first.");
      return;
    }
    setAutoProducing(true); setError("");
    try {
      const response = await fetch("/api/video/auto-produce", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lectureText: editableText,
          language: "auto",
          voice: autoProduceVoice || "auto",
          autoMedia: true,
          autoVoice: true,
          useAiImages: true
        })
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || "Full lecture video generation failed.");
      if (!Array.isArray(payload?.scenes) || payload.scenes.length < 2) {
        throw new Error("The AI did not return enough scenes.");
      }
      onAutoProduceProject({
        projectName: String(payload.projectName || activeFilename.replace(/\.[^.]+$/, "")),
        scenes: payload.scenes as GeneratedScene[],
        provider: typeof payload.provider === "string" ? payload.provider : "AI",
        warnings: Array.isArray(payload.warnings) ? payload.warnings : [],
        coverage: payload.coverage && typeof payload.coverage === "object" ? payload.coverage : undefined
      });
      setProviderUsed(typeof payload.provider === "string" ? payload.provider : "AI");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Full lecture video generation failed.");
    } finally {
      setAutoProducing(false);
    }
  }

  async function copyText() {
    if (!editableText) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard access is unavailable.");
      await navigator.clipboard.writeText(editableText); setCopied(true); window.setTimeout(() => setCopied(false), 1800);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not copy text."); }
  }

  const isRtl = /[\u0600-\u06FF]/.test(editableText);
  const hasText = editableText.trim().length > 0;

  return (
    <section className="document-reader" aria-label="Lecture & script intake">
      <div className="document-reader-head">
        <div className="document-reader-icon"><FileText size={19} /></div>
        <div className="document-reader-title">
          <strong>Lecture & script workspace</strong>
          <span>PDF · DOCX · PPTX · TXT · MD · CSV · Image OCR · Audio/Video transcript · Multi-merge</span>
        </div>
        <button className="document-upload-button" onClick={() => inputRef.current?.click()} disabled={busy}>
          {busy ? <LoaderCircle size={16} className="reader-spin" /> : <Upload size={16} />}
          {busy ? "Reading…" : docs.length ? "Add lectures" : "Upload lectures"}
        </button>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".pdf,.docx,.pptx,.txt,.md,.markdown,.csv,.png,.jpg,.jpeg,.webp,.mp3,.wav,.m4a,.ogg,.flac,.mp4,.mov,.webm,.mkv"
          hidden
          onChange={e => void readFiles(e.target.files)}
        />
      </div>

      <div className="reader-mode-tabs">
        <button type="button" className={inputMode === "upload" ? "active" : ""} onClick={() => setInputMode("upload")}>
          <Upload size={12} /> Files & merge ({docs.length})
        </button>
        <button type="button" className={inputMode === "script" ? "active" : ""} onClick={() => { setInputMode("script"); setExpanded(true); }}>
          <PenLine size={12} /> Write / paste script
        </button>
      </div>

      {error && <div className="document-reader-error"><AlertCircle size={16} />{error}</div>}

      {inputMode === "upload" && docs.length > 0 && (
        <div className="merge-queue">
          {docs.map((doc, idx) => (
            <div key={doc.id} className="merge-item">
              <span className="merge-name">{idx + 1}. {doc.filename} ({doc.words}w)</span>
              <div>
                <button type="button" onClick={() => moveDoc(idx, -1)} disabled={idx === 0} title="Move up" aria-label={`Move ${doc.filename} up`}><ArrowUp size={12} /></button>
                <button type="button" onClick={() => moveDoc(idx, 1)} disabled={idx === docs.length - 1} title="Move down" aria-label={`Move ${doc.filename} down`}><ArrowDown size={12} /></button>
                <button type="button" onClick={() => removeDoc(doc.id)} title="Remove" aria-label={`Remove ${doc.filename}`}><Trash2 size={12} /></button>
              </div>
            </div>
          ))}
          {docs.length > 1 && (
            <div className="merge-actions">
              <button type="button" onClick={() => applyMerge(false)}><Merge size={12} /> Merge as-is</button>
              <button type="button" onClick={() => applyMerge(true)}><Sparkles size={12} /> Clean duplicates & merge</button>
            </div>
          )}
          {docs.flatMap(d => d.warnings).map((warning, i) => (
            <div className="document-reader-warning" key={i}><AlertCircle size={14} />{warning}</div>
          ))}
        </div>
      )}

      {(hasText || inputMode === "script") && (
        <>
          <div className="document-reader-preview-head">
            <strong>Editable lecture / script ({editableText.length.toLocaleString()} chars)</strong>
            <div>
              {hasText && <button type="button" onClick={copyText}><Copy size={13} />{copied ? "Copied" : "Copy"}</button>}
              <button type="button" onClick={() => setExpanded(!expanded)}>{expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}{expanded ? "Hide" : "Edit"}</button>
            </div>
          </div>
          {expanded && (
            <textarea
              dir={isRtl ? "rtl" : "ltr"}
              className="document-reader-editor"
              rows={6}
              placeholder="Paste your lecture, write a lesson script directly, or upload PDF/Word/PowerPoint/Image files above..."
              value={editableText}
              onChange={e => setEditableText(e.target.value)}
            />
          )}
        </>
      )}

      {hasText && (
        <div className="document-reader-actions">
          <div className="document-reader-ready"><CheckCircle2 size={15} />Ready for AI & video production</div>
          <button className="document-analyze-button" onClick={analyzeLecture} disabled={analyzing || storyboarding || autoProducing}>
            {analyzing ? <LoaderCircle size={15} className="reader-spin" /> : null}
            {analyzing ? "Analyzing lecture…" : "Analyze & extract concepts"}
          </button>
          {onCreateStoryboard && (
            <button className="document-analyze-button storyboard-button" onClick={generateStoryboard} disabled={storyboarding || analyzing || autoProducing}>
              {storyboarding ? <LoaderCircle size={15} className="reader-spin" /> : <Clapperboard size={15} />}
              {storyboarding ? "Building storyboard…" : "Create scenes from text"}
            </button>
          )}
          {onAutoProduceProject && (
            <button className="document-analyze-button autopilot-button" onClick={autoProduceLectureVideo} disabled={autoProducing || analyzing || storyboarding}>
              {autoProducing ? <LoaderCircle size={15} className="reader-spin" /> : <Sparkles size={15} />}
              {autoProducing ? "Producing media & voice…" : "Auto-produce full video (Script + Media + Voice)"}
            </button>
          )}
          <p className="document-reader-hint">Long lecture (over ~7 minutes)? Split the text into 2–3 parts, auto-produce each part, then merge them into one video with Projects → Merge or Import → Merge.</p>
        </div>
      )}

      {providerUsed && <div className="document-reader-hint">AI provider used: {providerUsed}</div>}
      {analysis && (
        <section className="document-analysis">
          <div className="document-analysis-title">Lecture understanding · AI analysis</div>
          <pre dir={/[\u0600-\u06FF]/.test(analysis) ? "rtl" : "ltr"}>{analysis}</pre>
        </section>
      )}
      <LectureBeautifier sourceText={editableText} filename={activeFilename} onApplyDraft={(text) => { setEditableText(text); setInputMode("script"); setExpanded(true); setAnalysis(""); }} />
    </section>
  );
}
