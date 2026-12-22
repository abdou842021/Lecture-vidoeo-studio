import { NextResponse } from "next/server";
import { allowAiRequest, clientIp } from "@/lib/ai-rate-limit";
import { generateWithFallback, lectureProviderOrder } from "@/lib/ai-provider";
import { buildLocalStudyPack } from "@/lib/local-content";

export const runtime = "nodejs";
export const maxDuration = 120;

type StudyPack = {
  title: string;
  summary: string;
  keyPoints: string[];
  outline: { heading: string; detail: string }[];
  glossary: { term: string; meaning: string; context: string }[];
  flashcards: { front: string; back: string; sourceQuote: string }[];
  quiz: { question: string; options: string[]; answerIndex: number; explanation: string; sourceQuote: string }[];
  mermaid: string;
};

function cleanText(value: unknown, max = 1200): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function sourceSentences(source: string): string[] {
  return (source.match(/[^.!?؟؛。\n]+[.!?؟؛。]?/g) ?? [])
    .map((s) => cleanText(s.replace(/\s+/g, " "), 300))
    .filter((s) => s.split(/\s+/).filter(Boolean).length >= 5);
}

function validatePack(value: unknown): StudyPack {
  if (!value || typeof value !== "object") throw new Error("The AI returned an invalid study pack.");
  const raw = value as Record<string, unknown>;
  const list = <T>(v: unknown, map: (item: unknown) => T, max: number): T[] =>
    Array.isArray(v) ? v.slice(0, max).map(map) : [];
  const pack: StudyPack = {
    title: cleanText(raw.title, 180) || "Lecture study pack",
    summary: cleanText(raw.summary, 5000),
    keyPoints: list(raw.keyPoints, x => cleanText(x, 600), 16).filter(Boolean),
    outline: list(raw.outline, x => {
      const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
      return { heading: cleanText(o.heading, 180), detail: cleanText(o.detail, 700) };
    }, 18).filter(x => x.heading),
    glossary: list(raw.glossary, x => {
      const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
      return { term: cleanText(o.term, 100), meaning: cleanText(o.meaning, 240), context: cleanText(o.context, 400) };
    }, 30).filter(x => x.term && x.meaning),
    flashcards: list(raw.flashcards, x => {
      const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
      return { front: cleanText(o.front, 300), back: cleanText(o.back, 700), sourceQuote: cleanText(o.sourceQuote, 500) };
    }, 30).filter(x => x.front && x.back),
    quiz: list(raw.quiz, x => {
      const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
      const options = Array.isArray(o.options) ? o.options.slice(0, 4).map(v => cleanText(v, 300)).filter(Boolean) : [];
      const answerIndex = Number(o.answerIndex);
      return { question: cleanText(o.question, 500), options, answerIndex, explanation: cleanText(o.explanation, 700), sourceQuote: cleanText(o.sourceQuote, 500) };
    }, 20).filter(x => x.question && x.options.length >= 2 && Number.isInteger(x.answerIndex) && x.answerIndex >= 0 && x.answerIndex < x.options.length),
    mermaid: ""
  };
  const diagram = cleanText(raw.mermaid, 12000);
  pack.mermaid = /^(flowchart|mindmap|graph)\b/m.test(diagram) ? diagram : "";
  if (!pack.summary || pack.keyPoints.length < 2) throw new Error("The AI did not return enough study content. Try a shorter or clearer lecture.");
  return pack;
}

export async function POST(request: Request) {
  try {
    if (!allowAiRequest(`study-pack:${clientIp(request)}`, 6)) return NextResponse.json({ error: "Study-pack limit reached for this connection. Please wait a minute and try again." }, { status: 429 });
    let body: { text?: unknown; language?: unknown } | null;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
    }
    const rawText = typeof body?.text === "string" ? body.text : "";
    if (rawText.length > 80000) {
      return NextResponse.json({ error: "This lecture exceeds the 80,000-character study-pack limit. Split it into smaller sections." }, { status: 413 });
    }
    const text = cleanText(body?.text, 80000);
    const language = body?.language === "ar" ? "Arabic" : body?.language === "fr" ? "French" : body?.language === "bilingual" ? "clear English with concise Arabic explanations for difficult academic terms" : "English";
    if (text.length < 300) return NextResponse.json({ error: "Provide at least 300 characters of lecture text." }, { status: 400 });
    let result: Awaited<ReturnType<typeof generateWithFallback>>;
    try {
    result = await generateWithFallback({
      temperature: 0.2,
      json: true,
      timeoutMs: 35_000,
      deadlineAt: Date.now() + 105_000,
      providerOrder: lectureProviderOrder(),
      system: [
        "You are an academic learning designer. Create a faithful study pack from the supplied lecture only.",
        "Never invent facts, definitions, examples, names, dates, or claims. If a detail is absent, omit it.",
        "Use the requested language style: " + language + ".",
        "Include concise summary, key points, a hierarchical outline, useful academic vocabulary with contextual meanings, flashcards, and multiple-choice questions.",
        "Every flashcard and quiz item must include a short exact sourceQuote copied from the lecture.",
        "Quiz answerIndex is zero-based. Make distractors plausible but clearly incorrect according to the source.",
        "Create a Mermaid flowchart or mindmap only when relationships are supported by the lecture; otherwise return an empty string.",
        "Return only valid JSON with keys title, summary, keyPoints, outline, glossary, flashcards, quiz, mermaid."
      ].join(" "),
      user: "LECTURE SOURCE:\n" + text
    });
    const parsed = JSON.parse(result.text.replace(/^\u0060\u0060\u0060(?:json)?\s*/i, "").replace(/\s*\u0060\u0060\u0060$/, ""));
    const pack = validatePack(parsed);
    // The AI sometimes returns a valid pack with empty sections (outline,
    // glossary, flashcards, quiz). Fill any empty section from the
    // deterministic local pack built from the same source so no section
    // renders blank.
    const localPack = buildLocalStudyPack(text);
    if (!pack.outline.length) pack.outline = localPack.outline;
    if (!pack.glossary.length) pack.glossary = localPack.glossary.map((g) => ({ term: g.term, meaning: g.meaning, context: g.context ?? "" }));
    if (!pack.flashcards.length) pack.flashcards = localPack.flashcards;
    if (!pack.quiz.length) pack.quiz = localPack.quiz;
    if (!pack.mermaid) pack.mermaid = localPack.mermaid;
    return NextResponse.json({ ...pack, provider: result.provider, model: result.model });
    } catch (providerError) {
      const message = providerError instanceof Error ? providerError.message : "AI provider unavailable";
      console.warn("AI study pack unavailable; using local study pack:", message);
      const localPack = buildLocalStudyPack(text);
      // The local builder takes key points from section-opening sentences
      // only, so headingless plain text (a single inferred section) yields
      // just one. Top up summary/key points from the next source sentences
      // instead of failing a lecture the local planner fully covers.
      if (!localPack.summary) localPack.summary = sourceSentences(text).slice(0, 2).join(" ");
      if (localPack.keyPoints.length < 2) {
        for (const sentence of sourceSentences(text)) {
          if (localPack.keyPoints.length >= 8) break;
          if (!localPack.keyPoints.includes(sentence)) localPack.keyPoints.push(sentence);
        }
      }
      if (!localPack.summary || localPack.keyPoints.length < 2) throw providerError;
      return NextResponse.json({
        ...localPack,
        provider: "Local deterministic planner",
        model: "local-study-pack-v1",
        warnings: [`AI study-pack generation was unavailable (${message}); a deterministic local study pack was built from the source text instead.`]
      });
    }
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Study-pack generation failed." }, { status: 502 });
  }
}
