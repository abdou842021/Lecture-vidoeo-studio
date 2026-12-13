"use client";

import { useState } from "react";
import { BookOpenText, Check, Copy, Download, LoaderCircle, RotateCcw, Sparkles } from "lucide-react";

type Props = { sourceText: string; filename: string; onApplyDraft?: (text: string) => void };

export default function LectureBeautifier({ sourceText, filename, onApplyDraft }: Props) {
  const [style, setStyle] = useState("study");
  const [language, setLanguage] = useState("same");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [copied, setCopied] = useState(false);
  const [provider, setProvider] = useState("");

  async function beautify() {
    if (sourceText.trim().length < 80) return;
    setBusy(true); setError(""); setAccepted(false);
    try {
      const response = await fetch("/api/documents/beautify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: sourceText, style, language })
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || `Could not improve this lecture (HTTP ${response.status}).`);
      if (typeof payload?.improved !== "string" || !payload.improved.trim()) throw new Error("The AI returned an empty document.");
      setDraft(payload.improved);
      setProvider(typeof payload.provider === "string" ? payload.provider : "AI");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not improve this lecture.");
    } finally { setBusy(false); }
  }

  async function copyDraft() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard access is unavailable in this browser. Select the text and copy it manually.");
      await navigator.clipboard.writeText(draft);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not copy the improved document.");
    }
  }

  function downloadDraft() {
    const blob = new Blob([draft], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename.replace(/\.[^.]+$/, "") + "-improved.md";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="beautifier-panel">
      <div className="beautifier-heading">
        <div className="beautifier-icon"><BookOpenText size={18} /></div>
        <div><strong>Lecture Beautifier</strong><span>Turn extracted text into a structured, editable study document</span></div>
      </div>
      <div className="beautifier-controls">
        <label>Document format
          <select value={style} onChange={e => setStyle(e.target.value)}>
            <option value="study">Polished study notes</option>
            <option value="lesson">Teach-through lesson</option>
            <option value="revision">Revision notes</option>
          </select>
        </label>
        <label>Output language
          <select value={language} onChange={e => setLanguage(e.target.value)}>
            <option value="same">Same as source</option>
            <option value="English">English</option>
            <option value="Arabic">Arabic</option>
            <option value="French">French</option>
          </select>
        </label>
        <button className="beautify-button" onClick={beautify} disabled={busy || sourceText.trim().length < 80 || sourceText.length > 120000}>
          {busy ? <LoaderCircle size={15} className="reader-spin" /> : <Sparkles size={15} />}
          {busy ? "Improving lecture…" : sourceText.trim().length < 80 ? "Upload a lecture first" : "Beautify lecture"}
        </button>
      </div>
      <p className="beautifier-note">The original remains unchanged. The editor becomes available after a readable lecture is extracted; review every AI change before using it. One request supports up to 120,000 characters.</p>
      {sourceText.length > 120000 && <p className="document-reader-warning">This lecture exceeds the current 120,000-character AI editing limit. Split it into smaller sections before beautifying.</p>}
      {error && <div className="document-reader-error">{error}</div>}
      {sourceText.trim().length < 80 && <p className="beautifier-empty">Upload a PDF, DOCX, or TXT lecture above to activate this workspace.</p>}
      {draft && <>
        <div className="beautifier-result-head">
          <div><strong>Improved document</strong><span>{draft.length.toLocaleString()} characters · Editable draft · {provider || "AI"}</span></div>
          <div className="beautifier-actions">
            <button onClick={copyDraft}><Copy size={13} />{copied ? "Copied" : "Copy"}</button>
            <button onClick={downloadDraft}><Download size={13} />Download .md</button>
            <button onClick={() => { setDraft(""); setAccepted(false); }}><RotateCcw size={13} />Reset</button>
          </div>
        </div>
        <textarea className="beautifier-editor" value={draft} onChange={e => { setDraft(e.target.value); setAccepted(false); }} spellCheck />
        <div className="beautifier-footer">
          <span>{accepted ? <><Check size={14} /> Draft marked as reviewed</> : "Review the edited text before accepting it."}</span>
          <div className="beautifier-actions">
            {onApplyDraft && <button onClick={() => { onApplyDraft(draft); setAccepted(true); }}><Check size={14} />Use as lesson script</button>}
            <button onClick={() => setAccepted(true)}><Check size={14} />Mark as reviewed</button>
          </div>
        </div>
      </>}
    </section>
  );
}
