"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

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
  const [showNotes, setShowNotes] = useState(false);
  const [assistantQuestion, setAssistantQuestion] = useState("");
  const [assistantBusy, setAssistantBusy] = useState(false);
  const [assistantError, setAssistantError] = useState("");
  const [assistantMessages, setAssistantMessages] = useState<Array<{role:"user"|"assistant";content:string;sources?:Array<{heading:string;quote:string}>}>>([]);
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

  async function askLecture() {
    const question = assistantQuestion.trim();
    if (!question || text.trim().length < 100 || assistantBusy) return;
    const history = assistantMessages.slice(-6).map(m => ({ role: m.role, content: m.content }));
    setAssistantMessages(old => [...old, { role: "user", content: question }]);
    setAssistantQuestion("");
    setAssistantBusy(true); setAssistantError("");
    try {
      const response = await fetch("/api/documents/study-assistant", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, question, history })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Lecture assistant failed.");
      setAssistantMessages(old => [...old, {
        role: "assistant", content: data.answer,
        sources: Array.isArray(data.sources) ? data.sources.map((s: {heading?:string;quote?:string}) => ({ heading: String(s.heading || "Lecture source"), quote: String(s.quote || "") })) : []
      }]);
    } catch (e) { setAssistantError(e instanceof Error ? e.message : "Lecture assistant failed."); }
    finally { setAssistantBusy(false); }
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

  return <main className="study-shell">
    <header className="study-header">
      <div><span className="study-kicker">LECTURE VIDEO STUDIO · LEARNING WORKSPACE</span><h1>Lecture Study Tools</h1><p>Turn lecture sources into a grounded summary, vocabulary, revision cards and a quiz.</p></div>
      <Link href="/" className="back-link">← Back to Video Studio</Link>
    </header>
    <section className="study-input panel">
      <div className="section-title"><div><h2>Lecture source</h2><p>Upload PDF, DOCX, PPTX or TXT files, or paste your lecture text.</p></div><label className="upload-button">Import files<input type="file" multiple accept=".pdf,.docx,.pptx,.txt,.md" onChange={e=>void importFiles(e.target.files)} /></label></div>
      <textarea value={text} onChange={e=>setText(e.target.value)} placeholder="Paste lecture content here…" dir="auto" />
      <div className="input-footer"><span>{wordCount.toLocaleString()} words · {text.length.toLocaleString()} characters</span><div><select value={language} onChange={e=>setLanguage(e.target.value)}><option value="bilingual">English + concise Arabic support</option><option value="en">English</option><option value="ar">Arabic</option></select><button onClick={()=>void generate()} disabled={busy || text.trim().length<300}>{busy?"Preparing…":"Generate study pack"}</button></div></div>
      {error&&<p className="study-error">{error}</p>}
    </section>
    <section className="study-assistant panel">
      <div className="section-title"><div><h2>Ask your lecture</h2><p>Ask questions about the imported text. Answers include quotations checked against the lecture.</p></div></div>
      <div className="assistant-thread" aria-live="polite">
        {assistantMessages.map((message, i) => <article className={message.role === "user" ? "assistant-message user-message" : "assistant-message"} key={i}>
          <strong>{message.role === "user" ? "You" : "Lecture tutor"}</strong>
          <p>{message.content}</p>
          {message.sources?.map((source, j) => <blockquote key={j}><b>{source.heading}</b><br />“{source.quote}”</blockquote>)}
        </article>)}
        {assistantBusy && <p className="muted">Checking the lecture and preparing an answer…</p>}
      </div>
      <form className="assistant-compose" onSubmit={e => { e.preventDefault(); void askLecture(); }}>
        <input value={assistantQuestion} onChange={e => setAssistantQuestion(e.target.value)} placeholder="Ask about a definition, example, or difficult idea…" disabled={assistantBusy || text.trim().length < 100} />
        <button type="submit" disabled={assistantBusy || assistantQuestion.trim().length < 3 || text.trim().length < 100}>{assistantBusy ? "Thinking…" : "Ask"}</button>
      </form>
      {assistantError && <p className="study-error">{assistantError}</p>}
    </section>
    {pack&&<><section className="study-result panel">
      <div className="result-heading"><div><span className="study-kicker">SOURCE-GROUNDED STUDY PACK · {pack.provider||"AI"}</span><h2>{pack.title}</h2></div><button className="export-button" onClick={exportPack}>Export study pack (.md)</button></div>
      <article className="summary-card"><h3>Summary</h3><p>{pack.summary}</p></article>
      <div className="study-grid"><article><h3>Key points</h3><ul>{pack.keyPoints.map((x,i)=><li key={i}>{x}</li>)}</ul></article><article><h3>Lecture outline</h3>{pack.outline.map((x,i)=><details key={i}><summary>{x.heading}</summary><p>{x.detail}</p></details>)}</article></div>
      <article className="study-section"><h3>Academic vocabulary</h3><div className="vocab-grid">{pack.glossary.map((x,i)=><div className="vocab-card" key={i}><b>{x.term}</b><strong>{x.meaning}</strong>{x.context&&<small>{x.context}</small>}</div>)}</div></article>
      {pack.mermaid&&<article className="study-section"><h3>Concept map source</h3><pre className="mermaid-source">{pack.mermaid}</pre><p className="muted">Mermaid source is included for editing or rendering in a compatible diagram tool.</p></article>}
      <article className="study-section"><h3>Flashcards · {pack.flashcards.length} cards</h3>{pack.flashcards.length>0&&<><button className="flashcard-face" onClick={()=>setFlipped(v=>!v)}><small>{flipped?"ANSWER":"QUESTION"} · TAP TO FLIP</small><b>{flipped?pack.flashcards[activeCard]?.back:pack.flashcards[activeCard]?.front}</b>{flipped&&<em>Source: {pack.flashcards[activeCard]?.sourceQuote}</em>}</button><div className="card-nav"><button onClick={()=>{setActiveCard(v=>Math.max(0,v-1));setFlipped(false)}} disabled={activeCard===0}>Previous</button><span>{activeCard+1} / {pack.flashcards.length}</span><button onClick={()=>{setActiveCard(v=>Math.min(pack.flashcards.length-1,v+1));setFlipped(false)}} disabled={activeCard===pack.flashcards.length-1}>Next</button></div></>}</article>
      <article className="study-section"><h3>Knowledge check · {pack.quiz.length} questions</h3>{pack.quiz.map((q,i)=><div className="quiz-card" key={i}><b>{i+1}. {q.question}</b>{q.options.map((o,j)=><label key={j} className={answers[i]===j?"selected":""}><input type="radio" name={"quiz-"+i} checked={answers[i]===j} onChange={()=>setAnswers(v=>({...v,[i]:j}))}/>{o}</label>)}{answers[i]!==undefined&&<p className={answers[i]===q.answerIndex?"correct":"incorrect"}>{answers[i]===q.answerIndex?"Correct. ":"Review: "}{q.explanation}<small>Source: {q.sourceQuote}</small></p>}</div>)}</article>
      <article className="study-section"><div className="section-title"><div><h3>Personal section notes</h3><p>Notes remain in this browser session until exported.</p></div><button className="quiet-button" onClick={()=>setShowNotes(v=>!v)}>{showNotes?"Hide":"Open notes"}</button></div>{showNotes&&<textarea className="notes-area" value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Write your own explanations and reminders…" dir="auto"/>}</article>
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
      .study-assistant .assistant-thread{display:grid;gap:12px;max-height:520px;overflow:auto;margin:12px 0}
      .assistant-message{max-width:92%;padding:13px 15px;border:1px solid #dce7ea;border-radius:12px;background:#f7fafb;color:#294550}
      .assistant-message.user-message{justify-self:end;background:#edf5f8}
      .assistant-message p{white-space:pre-wrap;line-height:1.75;margin:7px 0}
      .assistant-message blockquote{margin:9px 0 0;padding:9px 12px;border-left:3px solid #8aaebb;background:#fff;color:#536b74;font-size:13px;line-height:1.6}
      .assistant-compose{display:flex;gap:9px}
      .assistant-compose input{flex:1;min-width:0;padding:12px;border:1px solid #d7e1e5;border-radius:9px;background:#fbfdfd;color:#203a44}
      .assistant-compose button{padding:10px 18px;border:0;border-radius:9px;background:#20566b;color:#fff;font-weight:700}
      .assistant-compose button:disabled{opacity:.5}
      @media(max-width:520px){.assistant-compose{flex-direction:column}.assistant-message{max-width:100%}}
      .study-error{color:#a42f36}.study-result h2{font-size:26px;margin:6px 0}.summary-card{background:#f0f6f8;padding:18px;border-radius:12px;margin:16px 0}.summary-card p,.study-result li,.study-result details p{line-height:1.8;color:#344e59}
      .study-grid{display:grid;grid-template-columns:1fr 1fr;gap:20px}.study-grid article,.study-section{padding:16px 0;border-top:1px solid #e5ecee}.study-result h3{font-size:17px;margin:5px 0 12px;color:#244d5e}.study-result details{padding:9px 0;border-bottom:1px solid #edf1f2}.study-result details summary{font-weight:700;cursor:pointer}
      .vocab-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px}.vocab-card{padding:13px;border:1px solid #e1e9eb;border-radius:11px;background:#fcfefe;display:grid;gap:6px}.vocab-card b{color:#1d4f62}.vocab-card strong{color:#85662e}.vocab-card small{color:#65757c;line-height:1.6}
      .mermaid-source{white-space:pre-wrap;overflow-wrap:anywhere;background:#f5f8f8;padding:14px;border-radius:10px;font:12px/1.6 ui-monospace,monospace}
      .flashcard-face{width:100%;max-width:650px;min-height:180px;margin:12px auto;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:14px;padding:24px;border:1px solid #d8e4e6;border-radius:15px;background:#f8fbfb;color:#1d4556;cursor:pointer;text-align:center}.flashcard-face small{font-size:10px;letter-spacing:1.4px}.flashcard-face b{font-size:clamp(18px,3vw,25px)}.flashcard-face em{font-size:12px;color:#687c82}
      .card-nav{max-width:650px;margin:auto}.card-nav button:disabled{opacity:.4}.quiz-card{padding:14px;border:1px solid #e2eaec;border-radius:12px;margin:12px 0}.quiz-card>b{display:block;margin-bottom:10px}.quiz-card label{display:flex;gap:9px;padding:9px;margin:5px 0;border-radius:8px;background:#f5f8f8;cursor:pointer}.quiz-card label.selected{outline:2px solid #7aa8b6}.quiz-card input{accent-color:#245e72}.quiz-card .correct{color:#24724d}.quiz-card .incorrect{color:#9a5a2a}.quiz-card p small{display:block;margin-top:6px;color:#6e7e83}.notes-area{min-height:150px}
      @media(max-width:700px){.study-shell{padding:22px 14px 50px}.study-grid{grid-template-columns:1fr}.panel{padding:16px}.study-header{align-items:flex-start}}
    `}</style>
  </main>;
}
