"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

type Pack = {
  title: string; summary: string; keyPoints: string[];
  outline: { heading: string; detail: string }[];
  glossary: { term: string; meaning: string; context: string }[];
  flashcards: { front: string; back: string; sourceQuote: string }[];
  quiz: { question: string; options: string[]; answerIndex: number; explanation: string; sourceQuote: string }[];
  mermaid: string; provider?: string;
};

export default function StudyToolsPage() {
  const [text, setText] = useState("");
  const [language, setLanguage] = useState("bilingual");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pack, setPack] = useState<Pack | null>(null);
  const [activeCard, setActiveCard] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [notes, setNotes] = useState("");
  const [notesReady, setNotesReady] = useState(false);
  useEffect(() => {
    try {
      setNotes(window.localStorage.getItem("lecture-video-study-notes") || "");
    } catch {}
    setNotesReady(true);
  }, []);
  useEffect(() => {
    if (notesReady) {
      try {
        window.localStorage.setItem("lecture-video-study-notes", notes);
      } catch {}
    }
  }, [notes, notesReady]);
  // Persist the lecture source + chosen language in this browser so leaving
  // and returning (or navigating from the Studio) does not lose the text.
  const [sourceReady, setSourceReady] = useState(false);
  const sourceReadyRef = useRef(false);
  const sourceLatestRef = useRef({ text: "", language: "bilingual" });
  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem("lecture-video-study-source") || "{}") as { text?: string; language?: string };
      if (typeof saved.text === "string" && saved.text) setText(saved.text);
      if (typeof saved.language === "string" && saved.language) setLanguage(saved.language);
    } catch {}
    setSourceReady(true);
    sourceReadyRef.current = true;
  }, []);
  useEffect(() => {
    if (!sourceReady) return;
    sourceLatestRef.current = { text, language };
    const timer = window.setTimeout(() => {
      try { window.localStorage.setItem("lecture-video-study-source", JSON.stringify({ text, language })); } catch {}
    }, 600);
    return () => window.clearTimeout(timer);
  }, [text, language, sourceReady]);
  // Flush a pending debounced save on unmount/pagehide so navigating away
  // within 600ms of the last keystroke does not lose that edit.
  useEffect(() => {
    const flushSource = () => {
      if (!sourceReadyRef.current) return;
      try { window.localStorage.setItem("lecture-video-study-source", JSON.stringify(sourceLatestRef.current)); } catch {}
    };
    window.addEventListener("pagehide", flushSource);
    return () => { window.removeEventListener("pagehide", flushSource); flushSource(); };
  }, []);
  const [exportNotice, setExportNotice] = useState("");
  const [showNotes, setShowNotes] = useState(false);
  const wordCount = useMemo(() => text.trim().split(/\s+/).filter(Boolean).length, [text]);

  async function importFiles(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true); setError("");
    try {
      const chunks: string[] = [];
      for (const file of Array.from(files)) {
        const form = new FormData(); form.append("file", file);
        const response = await fetch("/api/documents/extract", { method: "POST", body: form });
        const data = await response.json();
        if (!response.ok || typeof data.text !== "string") throw new Error(data.error || "Could not extract " + file.name);
        chunks.push("## " + file.name + "\n\n" + data.text);
      }
      setText(old => [old.trim(), ...chunks].filter(Boolean).join("\n\n"));
    } catch (e) { setError(e instanceof Error ? e.message : "File import failed."); }
    finally { setBusy(false); }
  }

  async function generate() {
    setBusy(true); setError(""); setPack(null); setAnswers({}); setActiveCard(0); setFlipped(false);
    try {
      const response = await fetch("/api/documents/study-pack", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, language })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Study pack generation failed.");
      setPack(data as Pack);
    } catch (e) { setError(e instanceof Error ? e.message : "Study pack generation failed."); }
    finally { setBusy(false); }
  }

  function exportPack() {
    if (!pack) return;
    const md = [
      "# " + pack.title, "", "## Summary", pack.summary, "",
      "## Key points", ...pack.keyPoints.map(x => "- " + x), "",
      "## Lecture outline", ...pack.outline.map(x => "### " + x.heading + "\n" + x.detail), "",
      "## Academic vocabulary", ...pack.glossary.map(x => "**" + x.term + "** — " + x.meaning + (x.context ? "\n  " + x.context : "")), "",
      "## Flashcards", ...pack.flashcards.map(x => "**Q:** " + x.front + "\n**A:** " + x.back + "\n> " + x.sourceQuote), "",
      "## Quiz", ...pack.quiz.map((x,i) => (i+1) + ". " + x.question + "\n" + x.options.map((v,j) => String.fromCharCode(65+j) + ". " + v).join("\n") + "\nAnswer: " + x.options[x.answerIndex] + "\n" + x.explanation), "",
      "## Personal notes", notes
    ].join("\n");
    const url = URL.createObjectURL(new Blob([md], { type: "text/markdown;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = "lecture-study-pack.md"; a.click(); URL.revokeObjectURL(url);
  }

  function printPackPdf() {
    if (!pack) return;
    const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] || c));
    const list = (items: string[]) => items.length ? `<ul>${items.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : "<p>—</p>";
    const html = `<!doctype html><html><meta charset="utf-8"><title>${esc(pack.title)}</title><style>body{font-family:Arial,sans-serif;max-width:820px;margin:40px auto;padding:0 20px;color:#1b3440;line-height:1.65}h1{font-size:28px}h2{font-size:19px;margin-top:26px;border-bottom:2px solid #dbe5f7;padding-bottom:6px}li{margin:6px 0}.card{border:1px solid #dbe5f7;border-radius:10px;padding:10px 14px;margin:8px 0;background:#f8fbff}small{color:#66758b}@media print{@page{margin:16mm}}</style><h1>${esc(pack.title)}</h1><h2>Summary</h2><p>${esc(pack.summary)}</p><h2>Key points</h2>${list(pack.keyPoints)}<h2>Lecture outline</h2>${pack.outline.map(o => `<div class="card"><strong>${esc(o.heading)}</strong><br>${esc(o.detail)}</div>`).join("")}<h2>Academic vocabulary</h2>${pack.glossary.map(g => `<div class="card"><strong>${esc(g.term)}</strong> — ${esc(g.meaning)}${g.context ? `<br><small>${esc(g.context)}</small>` : ""}</div>`).join("")}<h2>Flashcards</h2>${pack.flashcards.map(f => `<div class="card"><strong>Q:</strong> ${esc(f.front)}<br><strong>A:</strong> ${esc(f.back)}<br><small>Source: ${esc(f.sourceQuote)}</small></div>`).join("")}<h2>Knowledge check</h2>${pack.quiz.map((q, i) => `<div class="card"><strong>${i + 1}. ${esc(q.question)}</strong><br>${q.options.map((o, j) => `${String.fromCharCode(65 + j)}. ${esc(o)}`).join("<br>")}<br><strong>Answer:</strong> ${esc(q.options[q.answerIndex] ?? "")}<br><small>${esc(q.explanation)}</small></div>`).join("")}${notes ? `<h2>Personal notes</h2><p>${esc(notes).replace(/\n/g, "<br>")}</p>` : ""}</html>`;
    const w = window.open("", "_blank");
    if (!w) {
      // Popup blocked: download the same document as HTML instead of silently doing nothing.
      const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
      const a = document.createElement("a"); a.href = url; a.download = "lecture-study-pack.html"; a.click(); URL.revokeObjectURL(url);
      setError("");
      setExportNotice("Popup was blocked, so the printable study pack was downloaded as HTML instead — open it and use Print → Save as PDF.");
      return;
    }
    w.document.write(html);
    w.document.close();
    w.focus();
    w.print();
    setError("");
    setExportNotice("Print dialog opened — choose “Save as PDF” to export the study pack.");
  }

  return <main className="study-shell">
    <header className="study-header">
      <div><span className="study-kicker">LECTURE VIDEO STUDIO · LEARNING WORKSPACE</span><h1>Lecture Study Tools</h1><p>Turn lecture sources into a grounded summary, vocabulary, revision cards and a quiz.</p></div>
      <Link href="/" className="back-link">← Back to Video Studio</Link>
    </header>
    <section className="study-input panel">
      <div className="section-title"><div><h2>Lecture source</h2><p>Upload PDF, DOCX, PPTX, TXT, MD, CSV, image, audio, or video files (audio/video are transcribed when a Groq/Gemini key is configured), or paste your lecture text.</p></div><label className="upload-button">Import files<input type="file" multiple accept=".pdf,.docx,.pptx,.txt,.md,.csv,.mp3,.wav,.m4a,.ogg,.flac,.mp4,.mov,.webm,.mkv" onChange={e=>void importFiles(e.target.files)} /></label></div>
      <textarea value={text} onChange={e=>setText(e.target.value)} placeholder="Paste lecture content here…" dir="auto" aria-label="Lecture source text" />
      <div className="input-footer"><span>{wordCount.toLocaleString()} words · {text.length.toLocaleString()} characters</span><div><select value={language} onChange={e=>setLanguage(e.target.value)} aria-label="Study pack language"><option value="bilingual">English + concise Arabic support</option><option value="en">English</option><option value="ar">Arabic</option><option value="fr">French</option></select><button onClick={()=>void generate()} disabled={busy || text.trim().length<300}>{busy?"Preparing…":"Generate study pack"}</button></div></div>
      {error&&<p className="study-error">{error}</p>}
    </section>
    {pack&&<><section className="study-result panel">
      <div className="result-heading"><div><span className="study-kicker">SOURCE-GROUNDED STUDY PACK · {pack.provider||"AI"}</span><h2>{pack.title}</h2></div><button className="export-button" onClick={exportPack}>Export study pack (.md)</button><button className="export-button" onClick={printPackPdf}>Export PDF</button></div>
      {exportNotice&&<p className="study-notice">{exportNotice}</p>}
      <article className="summary-card"><h3>Summary</h3><p>{pack.summary}</p></article>
      <div className="study-grid"><article><h3>Key points</h3>{pack.keyPoints.length?<ul>{pack.keyPoints.map((x,i)=><li key={i}>{x}</li>)}</ul>:<p className="muted">No key points were generated for this lecture.</p>}</article><article><h3>Lecture outline</h3>{pack.outline.length?pack.outline.map((x,i)=><details key={i}><summary>{x.heading}</summary><p>{x.detail}</p></details>):<p className="muted">No outline items were generated for this lecture (try a longer or more structured source).</p>}</article></div>
      <article className="study-section"><h3>Academic vocabulary</h3>{pack.glossary.length?<div className="vocab-grid">{pack.glossary.map((x,i)=><div className="vocab-card" key={i}><b>{x.term}</b><strong>{x.meaning}</strong>{x.context&&<small>{x.context}</small>}</div>)}</div>:<p className="muted">No academic vocabulary was extracted for this lecture.</p>}</article>
      {pack.mermaid&&<article className="study-section"><h3>Concept map source</h3><pre className="mermaid-source">{pack.mermaid}</pre><p className="muted">Mermaid source is included for editing or rendering in a compatible diagram tool.</p></article>}
      <article className="study-section"><h3>Flashcards · {pack.flashcards.length} cards</h3>{pack.flashcards.length===0&&<p className="muted">No flashcards were generated for this lecture.</p>}{pack.flashcards.length>0&&<><button className="flashcard-face" onClick={()=>setFlipped(v=>!v)}><small>{flipped?"ANSWER":"QUESTION"} · TAP TO FLIP</small><b>{flipped?pack.flashcards[activeCard]?.back:pack.flashcards[activeCard]?.front}</b>{flipped&&<em>Source: {pack.flashcards[activeCard]?.sourceQuote}</em>}</button><div className="card-nav"><button onClick={()=>{setActiveCard(v=>Math.max(0,v-1));setFlipped(false)}} disabled={activeCard===0}>Previous</button><span>{activeCard+1} / {pack.flashcards.length}</span><button onClick={()=>{setActiveCard(v=>Math.min(pack.flashcards.length-1,v+1));setFlipped(false)}} disabled={activeCard===pack.flashcards.length-1}>Next</button></div></>}</article>
      <article className="study-section"><h3>Knowledge check · {pack.quiz.length} questions</h3>{pack.quiz.length===0&&<p className="muted">No quiz questions were generated for this lecture.</p>}{pack.quiz.map((q,i)=><div className="quiz-card" key={i}><b>{i+1}. {q.question}</b>{q.options.map((o,j)=><label key={j} className={answers[i]===j?"selected":""}><input type="radio" name={"quiz-"+i} checked={answers[i]===j} onChange={()=>setAnswers(v=>({...v,[i]:j}))}/>{o}</label>)}{answers[i]!==undefined&&<p className={answers[i]===q.answerIndex?"correct":"incorrect"}>{answers[i]===q.answerIndex?"Correct. ":"Review: "}{q.explanation}<small>Source: {q.sourceQuote}</small></p>}</div>)}</article>
      <article className="study-section"><div className="section-title"><div><h3>Personal section notes</h3><p>Notes are saved in this browser and included when you export the study pack.</p></div><button className="quiet-button" onClick={()=>setShowNotes(v=>!v)}>{showNotes?"Hide":"Open notes"}</button></div>{showNotes&&<textarea className="notes-area" value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Write your own explanations and reminders…" dir="auto" aria-label="Personal notes"/>}</article>
      <div className="bottom-actions"><button className="export-button" onClick={exportPack}>Export study pack with notes</button></div>
    </section></>}
    <style jsx>{`
      .study-shell{max-width:1180px;margin:0 auto;padding:34px 22px 70px;color:#1b3440}
      .study-header,.section-title,.result-heading,.input-footer,.card-nav,.bottom-actions{display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap}
      .study-header{margin-bottom:24px}.study-header h1{font-size:clamp(28px,4vw,42px);margin:7px 0;color:#173c4a}.study-header p,.section-title p,.muted{color:#647782;font-size:14px;margin:4px 0}
      .study-kicker{font-size:10px;font-weight:800;letter-spacing:1.6px;color:#547e91}
      .back-link{padding:10px 14px;border:1px solid #cfdae0;border-radius:10px;color:#28566a;text-decoration:none;font-weight:700}
      .panel{background:#fff;border:1px solid #dce6e9;border-radius:17px;padding:22px;margin:16px 0;box-shadow:0 10px 30px #163c4a0a}
      .study-input textarea,.notes-area{width:100%;min-height:230px;margin:14px 0;padding:15px;border:1px solid #d7e1e5;border-radius:12px;resize:vertical;font:14px/1.8 system-ui;color:#203a44;background:#fbfdfd}
      .upload-button,.input-footer button,.export-button,.quiet-button,.card-nav button{display:inline-flex;align-items:center;justify-content:center;padding:10px 14px;border-radius:9px;border:1px solid #c9d8df;background:#eef5f7;color:#214e61;font-weight:700;cursor:pointer}
      .upload-button input{display:none}.input-footer>div{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.input-footer select{padding:10px;border:1px solid #cbd9df;border-radius:9px;background:#fff}
      .input-footer button{background:#20566b;color:#fff;border-color:#20566b}.input-footer button:disabled{opacity:.5;cursor:not-allowed}
      .study-error{color:#a42f36}.study-notice{color:#166534;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:9px;padding:8px 12px;font-size:13px}.study-result h2{font-size:26px;margin:6px 0}.summary-card{background:#f0f6f8;padding:18px;border-radius:12px;margin:16px 0}.summary-card p,.study-result li,.study-result details p{line-height:1.8;color:#344e59}
      .study-grid{display:grid;grid-template-columns:1fr 1fr;gap:20px}.study-grid article,.study-section{padding:16px 0;border-top:1px solid #e5ecee}.study-result h3{font-size:17px;margin:5px 0 12px;color:#244d5e}.study-result details{padding:9px 0;border-bottom:1px solid #edf1f2}.study-result details summary{font-weight:700;cursor:pointer}
      .vocab-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px}.vocab-card{padding:13px;border:1px solid #e1e9eb;border-radius:11px;background:#fcfefe;display:grid;gap:6px}.vocab-card b{color:#1d4f62}.vocab-card strong{color:#85662e}.vocab-card small{color:#65757c;line-height:1.6}
      .mermaid-source{white-space:pre-wrap;overflow-wrap:anywhere;background:#f5f8f8;padding:14px;border-radius:10px;font:12px/1.6 ui-monospace,monospace}
      .flashcard-face{width:100%;max-width:650px;min-height:180px;margin:12px auto;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:14px;padding:24px;border:1px solid #d8e4e6;border-radius:15px;background:#f8fbfb;color:#1d4556;cursor:pointer;text-align:center}.flashcard-face small{font-size:10px;letter-spacing:1.4px}.flashcard-face b{font-size:clamp(18px,3vw,25px)}.flashcard-face em{font-size:12px;color:#687c82}
      .card-nav{max-width:650px;margin:auto}.card-nav button:disabled{opacity:.4}.quiz-card{padding:14px;border:1px solid #e2eaec;border-radius:12px;margin:12px 0}.quiz-card>b{display:block;margin-bottom:10px}.quiz-card label{display:flex;gap:9px;padding:9px;margin:5px 0;border-radius:8px;background:#f5f8f8;cursor:pointer}.quiz-card label.selected{outline:2px solid #7aa8b6}.quiz-card input{accent-color:#245e72}.quiz-card .correct{color:#24724d}.quiz-card .incorrect{color:#9a5a2a}.quiz-card p small{display:block;margin-top:6px;color:#6e7e83}.notes-area{min-height:150px}
      @media(max-width:700px){.study-shell{padding:22px 14px 50px}.study-grid{grid-template-columns:1fr}.panel{padding:16px}.study-header{align-items:flex-start}}
    `}</style>
  </main>;
}
