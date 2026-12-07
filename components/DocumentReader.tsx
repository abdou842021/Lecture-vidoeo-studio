"use client";

import { useRef, useState } from "react";
import { FileText, Upload, LoaderCircle, Copy, CheckCircle2, AlertCircle, ChevronDown, ChevronUp, Clapperboard, Sparkles } from "lucide-react";
import LectureBeautifier from "@/components/LectureBeautifier";

export type GeneratedScene = {
  id?: number;
  title: string;
  duration: string;
  kind: "title" | "text" | "diagram" | "image" | "video" | "caption";
  description: string;
  visualText: string;
  background: string;
  transition: "fade" | "slide" | "zoom" | "wipe" | "none";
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
};

type ExtractResult = { filename: string; format: string; pages?: number; words: number; characters: number; text: string; warnings: string[] };

export default function DocumentReader({
  onCreateStoryboard,
  onAutoProduceProject
}: {
  onCreateStoryboard?: (scenes: GeneratedScene[]) => void;
  onAutoProduceProject?: (payload: { projectName: string; scenes: GeneratedScene[]; provider?: string; warnings?: string[] }) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<ExtractResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState(true);
  const [copied, setCopied] = useState(false);
  const [analysis, setAnalysis] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [storyboarding, setStoryboarding] = useState(false);
  const [autoProducing, setAutoProducing] = useState(false);
  const [providerUsed, setProviderUsed] = useState("");

  async function readFile(file?: File) {
    if (!file) return;
    setBusy(true); setError(""); setResult(null); setAnalysis(""); setProviderUsed("");
    try {
      const data = new FormData(); data.append("file", file);
      const response = await fetch("/api/documents/extract", { method: "POST", body: data });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || `تعذّرت قراءة الملف (HTTP ${response.status}).`);
      if (!payload || typeof payload.text !== "string" || !payload.text.trim()) throw new Error("لم يُعثر على نص قابل للقراءة في الملف.");
      setResult(payload as ExtractResult); setExpanded(true);
    } catch (e) { setError(e instanceof Error ? e.message : "حدث خطأ غير متوقع أثناء قراءة الملف."); }
    finally { setBusy(false); if (inputRef.current) inputRef.current.value = ""; }
  }

  async function analyzeLecture() {
    if (!result) return;
    setAnalyzing(true); setError(""); setAnalysis("");
    try {
      const response = await fetch("/api/documents/analyze", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: result.text }) });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || `Lecture analysis failed (HTTP ${response.status}).`);
      if (typeof payload?.analysis !== "string" || !payload.analysis.trim()) throw new Error("The analysis service returned an empty result.");
      setAnalysis(payload.analysis);
      setProviderUsed(typeof payload.provider === "string" ? payload.provider : "AI");
    } catch (e) { setError(e instanceof Error ? e.message : "Lecture analysis failed."); }
    finally { setAnalyzing(false); }
  }

  async function generateStoryboard() {
    if (!result || !onCreateStoryboard) return;
    setStoryboarding(true); setError("");
    try {
      const response = await fetch("/api/video/storyboard", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: result.text }) });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || "Storyboard generation failed.");
      if (!Array.isArray(payload?.scenes) || payload.scenes.length < 3) throw new Error("The AI did not return a usable storyboard.");
      onCreateStoryboard(payload.scenes as GeneratedScene[]);
      setProviderUsed(typeof payload.provider === "string" ? payload.provider : "AI");
    } catch (e) { setError(e instanceof Error ? e.message : "Storyboard generation failed."); }
    finally { setStoryboarding(false); }
  }

  async function autoProduceLectureVideo() {
    if (!result || !onAutoProduceProject) return;
    setAutoProducing(true); setError("");
    try {
      const response = await fetch("/api/video/auto-produce", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lectureText: result.text,
          language: "auto",
          voice: "auto",
          autoMedia: true,
          autoVoice: true
        })
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || "Full lecture video generation failed.");
      if (!Array.isArray(payload?.scenes) || payload.scenes.length < 2) {
        throw new Error("The AI did not return enough scenes.");
      }
      onAutoProduceProject({
        projectName: String(payload.projectName || result.filename.replace(/\.[^.]+$/, "")),
        scenes: payload.scenes as GeneratedScene[],
        provider: typeof payload.provider === "string" ? payload.provider : "AI",
        warnings: Array.isArray(payload.warnings) ? payload.warnings : []
      });
      setProviderUsed(typeof payload.provider === "string" ? payload.provider : "AI");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Full lecture video generation failed.");
    } finally {
      setAutoProducing(false);
    }
  }

  async function copyText() {
    if (!result) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard access is unavailable in this browser. Select the text and copy it manually.");
      await navigator.clipboard.writeText(result.text); setCopied(true); window.setTimeout(() => setCopied(false), 1800);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not copy the extracted text."); }
  }

  return (
    <section className="document-reader" aria-label="Document reader">
      <div className="document-reader-head">
        <div className="document-reader-icon"><FileText size={19} /></div>
        <div className="document-reader-title"><strong>Lecture document reader</strong><span>PDF · DOCX · PPTX · TXT · text extraction</span></div>
        <button className="document-upload-button" onClick={() => inputRef.current?.click()} disabled={busy}>
          {busy ? <LoaderCircle size={16} className="reader-spin" /> : <Upload size={16} />}{busy ? "Reading document…" : "Upload document"}
        </button>
        <input ref={inputRef} type="file" accept=".pdf,.docx,.pptx,.txt" hidden onChange={e => readFile(e.target.files?.[0])} />
      </div>
      <p className="document-reader-hint">Extracts selectable text from PDF pages, Word paragraphs and PowerPoint slides in reading order. Original files are processed for extraction and are not stored by this endpoint.</p>
      {error && <div className="document-reader-error"><AlertCircle size={16} />{error}</div>}
      {result && <>
        <div className="document-reader-stats"><span><b>{result.format.toUpperCase()}</b> · {result.filename}</span>{result.pages !== undefined && <span>{result.format === "pptx" ? "slides" : "pages"}: {result.pages}</span>}<span>{result.words.toLocaleString()} words</span><span>{result.characters.toLocaleString()} characters</span></div>
        {result.warnings.map((warning, i) => <div className="document-reader-warning" key={i}><AlertCircle size={15} />{warning}</div>)}
        <div className="document-reader-preview-head"><strong>Extracted lecture text</strong><div><button onClick={copyText}><Copy size={14} />{copied ? "Copied" : "Copy text"}</button><button onClick={() => setExpanded(!expanded)}>{expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}{expanded ? "Collapse" : "Expand"}</button></div></div>
        {expanded && <pre className="document-reader-text">{result.text}</pre>}
        <div className="document-reader-actions">
          <div className="document-reader-ready"><CheckCircle2 size={15} />Text extraction complete</div>
          <button className="document-analyze-button" onClick={analyzeLecture} disabled={analyzing || storyboarding || autoProducing}>{analyzing ? <LoaderCircle size={15} className="reader-spin" /> : null}{analyzing ? "Analyzing lecture…" : "Understand & structure with AI"}</button>
          {onCreateStoryboard && <button className="document-analyze-button storyboard-button" onClick={generateStoryboard} disabled={storyboarding || analyzing || autoProducing}>{storyboarding ? <LoaderCircle size={15} className="reader-spin" /> : <Clapperboard size={15} />}{storyboarding ? "Building storyboard…" : "Create timeline from document"}</button>}
          {onAutoProduceProject && <button className="document-analyze-button autopilot-button" onClick={autoProduceLectureVideo} disabled={autoProducing || analyzing || storyboarding}>{autoProducing ? <LoaderCircle size={15} className="reader-spin" /> : <Sparkles size={15} />}{autoProducing ? "Producing media & voice…" : "Auto-produce full video (Script + Media + Voice)"}</button>}
        </div>
        {providerUsed && <div className="document-reader-hint">AI provider used: {providerUsed}</div>}
        {analysis && <section className="document-analysis"><div className="document-analysis-title">Lecture understanding · AI analysis</div><pre>{analysis}</pre></section>}
      </>}
      <LectureBeautifier sourceText={result?.text ?? ""} filename={result?.filename ?? "lecture"} />
    </section>
  );
}
