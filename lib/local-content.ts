/**
 * Deterministic, provider-free content toolkit.
 *
 * These builders power the free-first fallbacks for analyze / beautify /
 * slides / study-pack when no AI provider is configured or when every
 * configured provider fails (e.g. free-tier quota exhausted). They only
 * reorganize source sentences — they never invent facts.
 */
import { buildLocalStoryboard } from "@/lib/local-storyboard";

type Section = { heading: string; sentences: string[] };

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "this", "that", "from", "are", "was", "were", "will", "would",
  "can", "could", "should", "have", "has", "had", "been", "into", "over", "under", "than",
  "then", "them", "they", "their", "there", "these", "those", "when", "where", "which",
  "while", "about", "after", "before", "because", "through", "between", "each", "other",
  "more", "most", "some", "such", "only", "also", "very", "just", "using", "used", "make",
  "في", "من", "إلى", "على", "أن", "إن", "ما", "لا", "لم", "لن", "هو", "هي", "كان", "يكون",
  "هذا", "هذه", "ذلك", "التي", "الذي", "مع", "عند", "بعد", "قبل", "عن", "بين", "غير", "أو", "ثم"
]);

function clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trim();
}

function splitSentences(text: string): string[] {
  const matches = text.match(/[^.!?؟؛。\n]+[.!?؟؛。]?/g) ?? [];
  return matches.map((s) => s.replace(/\s+/g, " ").trim()).filter((s) => s.split(/\s+/).filter(Boolean).length >= 3);
}

function sectionsOf(text: string): Section[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const sections: Section[] = [];
  let current: Section = { heading: "", sentences: [] };
  const flush = () => {
    if (current.heading || current.sentences.length) sections.push(current);
    current = { heading: "", sentences: [] };
  };
  for (const line of lines) {
    const markdown = /^#{1,6}\s+(.+)$/.exec(line)?.[1]?.trim();
    const colon = !markdown && line.length <= 90 && /[:：]$/.test(line) ? line.replace(/[:：]$/, "").trim() : "";
    const heading = markdown || colon;
    if (heading && heading.split(/\s+/).filter(Boolean).length <= 12) {
      flush();
      current = { heading, sentences: [] };
      continue;
    }
    current.sentences.push(...splitSentences(line.replace(/^\[(page|slide)\s*\d+\]/i, "").replace(/^[-*•]\s*/, "")));
  }
  flush();
  const usable = sections.filter((s) => s.heading || s.sentences.length);
  if (!usable.length) return [{ heading: "Lecture", sentences: splitSentences(text) }];
  if (!usable[0].heading && usable.length === 1) usable[0].heading = "Lecture";
  return usable;
}

export function frequentTerms(text: string, limit = 12): Array<{ term: string; count: number }> {
  const tokens = text.toLowerCase().match(/[\p{L}][\p{L}\p{N}'-]*/gu) ?? [];
  const counts = new Map<string, number>();
  for (const token of tokens) {
    const isArabic = /[\u0600-\u06FF]/.test(token);
    if (token.length < (isArabic ? 3 : 4)) continue;
    if (STOP_WORDS.has(token)) continue;
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([term, count]) => ({ term, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

export function buildLocalAnalysis(text: string): string {
  const sections = sectionsOf(text);
  const sentences = splitSentences(text);
  const terms = frequentTerms(text, 12);
  const definitions = sentences.filter((s) => /\b(means|defined as|definition|refers to|is called|known as|is a|are a)\b|يعني|يعرّف|يُعرَّف|المقصود/i.test(s)).slice(0, 6);
  const examples = sentences.filter((s) => /\b(for example|for instance|such as|e\.g\.)\b|على سبيل المثال|مثال/i.test(s)).slice(0, 6);
  const shortSections = sections.filter((s) => s.heading && s.sentences.length < 2).map((s) => s.heading);

  const parts: string[] = [];
  parts.push(`Executive summary\n${clip(sentences.slice(0, 3).join(" "), 900)}`);
  parts.push(`Lecture structure\n${sections.map((s, i) => `${i + 1}. ${s.heading || `Part ${i + 1}`} — ${s.sentences.length} sentence(s)`).join("\n")}`);
  if (terms.length) {
    parts.push(`Key concepts and terminology\n${terms.map((t) => `- ${t.term} (mentioned ${t.count}×)`).join("\n")}`);
  }
  if (definitions.length) {
    parts.push(`Definitions found in the source\n${definitions.map((s) => `- ${clip(s, 300)}`).join("\n")}`);
  }
  if (examples.length) {
    parts.push(`Examples found in the source\n${examples.map((s) => `- ${clip(s, 300)}`).join("\n")}`);
  }
  parts.push(`Suggested visual explanations\n${sections.filter((s) => /\b(first|then|next|finally|step|process)\b|خطوة|ثم|أولا|أولاً/i.test(s.sentences.join(" "))).map((s) => `- Process/flow diagram for "${s.heading}"`).join("\n") || "- Cards/checklist scenes from the section key sentences (no explicit process sequence was detected)."}`);
  parts.push(`Points to verify\n${shortSections.length ? shortSections.map((h) => `- Section "${h}" is very short in the extracted text; check the source page/slide.`).join("\n") : "- No structural gaps detected locally. Verify names, numbers, and quoted definitions against the original source before publishing."}`);
  parts.push(`Note\nProduced locally without an AI provider (deterministic analysis of the extracted source text). Add GROQ_API_KEY or GEMINI_API_KEY for a fuller AI analysis.`);
  return parts.join("\n\n");
}

export function buildLocalBeautified(text: string, style: string): string {
  const sections = sectionsOf(text);
  const title = sections.find((s) => s.heading && s.heading !== "Lecture")?.heading || "Lecture";
  const terms = frequentTerms(text, 10);
  const lines: string[] = [`# ${title}`, ""];

  if (style === "simple") {
    // Deterministic simplification: first clause per sentence, capped at
    // 14 words, so long lecture sentences become short easy statements.
    const simplifySentence = (sentence: string) => {
      const firstClause = sentence.split(/[,;،؛:]/)[0]?.trim() || sentence;
      const words = firstClause.split(/\s+/).filter(Boolean);
      return clip(words.length > 14 ? words.slice(0, 14).join(" ") : firstClause, 180);
    };
    lines.push("## Simple version — key ideas in easy words", ...sections.flatMap((s) => s.sentences.map((sentence) => `- ${simplifySentence(sentence)}`)), "");
    if (terms.length) lines.push("## Words to know", ...terms.map((t) => `- **${t.term}**`), "");
  } else if (style === "revision") {
    lines.push("## Quick review", ...sections.map((s) => `- ${clip(s.sentences[0] ?? s.heading, 300)}`), "");
    lines.push("## Key terms", ...(terms.length ? terms.map((t) => `- **${t.term}**`) : ["- (no frequent terms detected)"]), "");
    lines.push("## Essential takeaways", ...sections.map((s) => `- ${clip(s.sentences[s.sentences.length - 1] ?? s.heading, 300)}`), "");
  } else {
    const intro = sections[0]?.sentences.slice(0, 2).join(" ");
    if (intro) lines.push(intro, "");
    for (const section of sections) {
      lines.push(`## ${section.heading || "Lecture"}`, ...section.sentences.map((s) => `- ${clip(s, 420)}`), "");
    }
    if (terms.length) lines.push("## Key terms", ...terms.map((t) => `- **${t.term}**`), "");
  }
  lines.push("_Prepared locally from the source text (no AI provider configured). Review before use._");
  return lines.join("\n");
}

export type LocalSlide = {
  title: string;
  subtitle?: string;
  bullets: string[];
  speakerNotes: string;
  visual: string;
};

export function buildLocalSlides(text: string): LocalSlide[] {
  const storyboard = buildLocalStoryboard(text);
  if (storyboard.scenes.length >= 2) {
    return storyboard.scenes.map((scene) => ({
      title: scene.title,
      ...(scene.visualText && scene.visualText !== scene.title ? { subtitle: scene.visualText } : {}),
      bullets: scene.bullets.length ? scene.bullets : [clip(scene.description, 140)],
      speakerNotes: scene.description,
      visual: scene.kind === "diagram"
        ? "Suggested visual: flowchart diagram built from the listed steps"
        : scene.kind === "caption"
          ? "Suggested visual: definition / quote card"
          : scene.kind === "title"
            ? "Suggested visual: centered title slide"
            : "Suggested visual: key-points card layout"
    }));
  }
  const sentences = splitSentences(text);
  const slides: LocalSlide[] = [];
  for (let i = 0; i < sentences.length && slides.length < 14; i += 3) {
    const group = sentences.slice(i, i + 3);
    slides.push({
      title: clip(group[0] ?? `Slide ${slides.length + 1}`, 80),
      bullets: group.map((s) => clip(s, 160)),
      speakerNotes: group.join(" "),
      visual: "Suggested visual: key-points card layout"
    });
  }
  return slides;
}

export type LocalStudyPack = {
  title: string;
  summary: string;
  keyPoints: string[];
  outline: Array<{ heading: string; detail: string }>;
  glossary: Array<{ term: string; meaning: string; context?: string }>;
  flashcards: Array<{ front: string; back: string; sourceQuote: string }>;
  quiz: Array<{ question: string; options: string[]; answerIndex: number; explanation: string; sourceQuote: string }>;
  mermaid: string;
};

export function buildLocalStudyPack(text: string): LocalStudyPack {
  const sections = sectionsOf(text);
  const sentences = splitSentences(text);
  const terms = frequentTerms(text, 10);
  const title = clip(sections.find((s) => s.heading && s.heading !== "Lecture")?.heading || sentences[0] || "Lecture", 120);

  const keyPoints: string[] = [];
  for (const section of sections) {
    const first = section.sentences[0];
    if (first && !keyPoints.includes(first)) keyPoints.push(clip(first, 300));
    if (keyPoints.length >= 8) break;
  }
  // Headingless lectures collapse into one inferred section, yielding a
  // single section-opening key point. Top up from later source sentences
  // (source-only, no invented facts) so thin lectures still get a usable
  // key-point list — the study-pack route's fallback gate needs >= 2.
  if (keyPoints.length < 8) {
    for (const sentence of sentences) {
      const clipped = clip(sentence, 300);
      if (clipped && !keyPoints.includes(clipped)) keyPoints.push(clipped);
      if (keyPoints.length >= 8) break;
    }
  }

  const outline = sections.slice(0, 12).map((s) => ({
    heading: s.heading || "Lecture",
    detail: clip(s.sentences[0] ?? "", 300)
  }));
  if (outline.length < 3 && sentences.length >= 3) {
    // Single-section lectures: chunk the sentences into up to 3 outline
    // parts instead of one thin entry.
    const partCount = Math.min(3, sentences.length);
    const perPart = Math.ceil(sentences.length / partCount);
    for (let i = 0; i < partCount; i += 1) {
      const first = sentences[i * perPart];
      if (first) outline.push({ heading: `Part ${i + 1}`, detail: clip(first, 300) });
    }
  }

  const glossary = terms.slice(0, 10).map((entry) => {
    const sentence = sentences.find((s) => s.toLowerCase().includes(entry.term)) ?? "";
    const section = sections.find((s) => s.sentences.some((x) => x.toLowerCase().includes(entry.term)));
    return {
      term: entry.term,
      meaning: clip(sentence, 300) || entry.term,
      ...(section?.heading ? { context: section.heading } : {})
    };
  });

  const flashcards: LocalStudyPack["flashcards"] = [];
  for (const section of sections.slice(0, 10)) {
    const first = section.sentences[0];
    if (!first) continue;
    flashcards.push({
      front: `What is the main point of "${section.heading || "this lecture"}"?`,
      back: clip(first, 420),
      sourceQuote: clip(first, 300)
    });
  }
  // Headingless lectures produce a single section card; add term-based
  // cards from later source sentences so the deck is not one card total.
  if (flashcards.length < 3) {
    for (const sentence of sentences) {
      if (flashcards.length >= 6) break;
      const lowered = sentence.toLowerCase();
      const term = terms.find((entry) => entry.term.length >= 5 && lowered.includes(entry.term))?.term;
      if (!term) continue;
      const back = clip(sentence, 420);
      if (flashcards.some((card) => card.back === back)) continue;
      flashcards.push({
        front: `What does the lecture say about "${term}"?`,
        back,
        sourceQuote: clip(sentence, 300)
      });
    }
  }

  const quiz: LocalStudyPack["quiz"] = [];
  const termPool = terms.map((t) => t.term);
  for (const sentence of sentences) {
    if (quiz.length >= 8 || termPool.length < 4) break;
    if (sentence.split(/\s+/).filter(Boolean).length < 8) continue;
    const lowered = sentence.toLowerCase();
    const term = termPool.find((candidate) => candidate.length >= 5 && lowered.includes(candidate));
    if (!term) continue;
    const distractors = termPool.filter((candidate) => candidate !== term).slice(quiz.length % 3, (quiz.length % 3) + 3);
    if (distractors.length < 3) continue;
    const options = [...distractors];
    const answerIndex = quiz.length % 4;
    options.splice(answerIndex, 0, term);
    quiz.push({
      question: `Fill in the blank: "${sentence.replace(new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), "____")}"`,
      options,
      answerIndex,
      explanation: `The complete source sentence is: ${clip(sentence, 320)}`,
      sourceQuote: clip(sentence, 320)
    });
  }

  const mermaidTitle = title.replace(/["\[\]]/g, " ").trim();
  const mermaidLines = ["graph TD", `    A["${clip(mermaidTitle, 48)}"]`];
  sections.slice(0, 10).forEach((section, i) => {
    const nodeId = String.fromCharCode(66 + i);
    const label = clip((section.heading || `Part ${i + 1}`).replace(/["\[\]]/g, " "), 48);
    mermaidLines.push(`    A --> ${nodeId}["${label}"]`);
    if (i > 0) mermaidLines.push(`    ${String.fromCharCode(65 + i)} --> ${nodeId}`);
  });

  return {
    title,
    summary: clip(sentences.slice(0, 2).join(" "), 700),
    keyPoints,
    outline,
    glossary,
    flashcards,
    quiz,
    mermaid: mermaidLines.join("\n")
  };
}
