/**
 * Deterministic, provider-free storyboard planner.
 *
 * Used only when no AI provider key (Groq/Gemini/Grok) is configured on the
 * server. It never invents content: narration lines are source sentences from
 * the lecture itself, grouped into scenes. When an AI key exists the normal
 * AI planning path is used unchanged.
 */

export type LocalStoryboardScene = {
  title: string;
  duration: string;
  kind: "title" | "text" | "diagram" | "caption";
  layout: "hero-title" | "diagram-visual" | "quote-spotlight" | "recap-checklist";
  diagramType?: "flowchart" | "comparison" | "timeline" | "cards" | "concept-map" | "table" | "chart" | "hierarchy" | "venn" | "matrix";
  visualText: string;
  description: string;
  bullets: string[];
  background: string;
  transition: string;
  mediaQuery: string;
  preferredMedia: "image" | "video";
};

export type LocalStoryboard = {
  projectName: string;
  summary: string;
  scenes: LocalStoryboardScene[];
};

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "this", "that", "from", "are", "was", "were", "will", "would",
  "can", "could", "should", "have", "has", "had", "been", "being", "into", "over", "under",
  "than", "then", "them", "they", "their", "there", "these", "those", "when", "where", "which",
  "while", "about", "after", "before", "because", "through", "between", "each", "other", "more",
  "most", "some", "such", "only", "also", "very", "just", "like", "make", "made", "using", "used",
  "في", "من", "إلى", "على", "أن", "إن", "ما", "لا", "لم", "لن", "هو", "هي", "كان", "يكون", "هذا", "هذه",
  "ذلك", "التي", "الذي", "مع", "عند", "بعد", "قبل", "عن", "بين", "غير", "أو", "ثم", "لقد", "قد"
]);

const PROCESS_MARKERS = /\b(first|then|next|finally|step|steps|process|sequence|before|after|because|result|cause|effect)\b|أولاً|أولا|ثم|بعد ذلك|خطوة|خطوات|تسلسل|لأن|نتيجة|سبب|تؤدي/i;
const DEFINITION_MARKERS = /\b(means|defined as|definition|refers to|is called|known as)\b|يعني|يعرّف|يُعرَّف|تُعرّف|يقصد بـ|المقصود/i;

function clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trim();
}

function formatDuration(totalSeconds: number): string {
  const safe = Math.max(8, Math.min(35, Math.round(totalSeconds)));
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function splitSentences(text: string): string[] {
  const matches = text.match(/[^.!?؟؛。\n]+[.!?؟؛。]?/g) ?? [];
  return matches.map((s) => s.replace(/\s+/g, " ").trim()).filter((s) => wordCount(s) >= 3);
}

type Segment = { heading?: string; sentences: string[] };

function segmentByHeadings(text: string): Segment[] | null {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const segments: Segment[] = [];
  let current: Segment = { sentences: [] };
  let sawHeading = false;

  const flush = () => {
    if (current.heading || current.sentences.length) segments.push(current);
    current = { sentences: [] };
  };

  for (const line of lines) {
    if (!line) continue;
    const markdownHeading = /^#{1,6}\s+(.+)$/.exec(line)?.[1]?.trim();
    const colonHeading = !markdownHeading && line.length <= 90 && /[:：]$/.test(line) ? line.replace(/[:：]$/, "").trim() : "";
    const heading = markdownHeading || colonHeading;
    if (heading && (wordCount(heading) >= 1 && wordCount(heading) <= 12)) {
      flush();
      sawHeading = true;
      current = { heading, sentences: [] };
      continue;
    }
    current.sentences.push(...splitSentences(line));
  }
  flush();
  if (!sawHeading || segments.length < 3) return null;
  return segments.filter((s) => s.heading || s.sentences.length);
}

function segmentBySentences(text: string): Segment[] {
  const sentences = splitSentences(text.replace(/^\[(page|slide)\s*\d+\]/gim, ""));
  if (!sentences.length) return [{ sentences: [clip(text, 600)] }];
  return [{ sentences }];
}

function mergeSmall(segments: Segment[]): Segment[] {
  const merged: Segment[] = [];
  for (const segment of segments) {
    const words = segment.sentences.reduce((sum, s) => sum + wordCount(s), 0);
    if (merged.length && words < 35) {
      const previous = merged[merged.length - 1];
      previous.sentences.push(...segment.sentences);
      if (!previous.heading) previous.heading = segment.heading;
    } else {
      merged.push({ heading: segment.heading, sentences: [...segment.sentences] });
    }
  }
  return merged.length ? merged : segments;
}

function fitSegmentCount(segments: Segment[], target: number): Segment[] {
  // Preserve real headings when the lecture already has the right number of
  // sections; only merge fragments when we genuinely have too many segments.
  let result: Segment[] = segments.map((segment) => ({ heading: segment.heading, sentences: [...segment.sentences] }));

  if (result.length > target) {
    result = mergeSmall(result);
  }

  // Merge adjacent segments (smallest combined word count first) until within target.
  while (result.length > target && result.length > 2) {
    let bestIndex = 0;
    let bestWords = Number.POSITIVE_INFINITY;
    for (let i = 0; i < result.length - 1; i += 1) {
      const combined = result[i].sentences.reduce((a, s) => a + wordCount(s), 0)
        + result[i + 1].sentences.reduce((a, s) => a + wordCount(s), 0);
      if (combined < bestWords) { bestWords = combined; bestIndex = i; }
    }
    result[bestIndex].sentences.push(...result[bestIndex + 1].sentences);
    result.splice(bestIndex + 1, 1);
  }

  // Split the longest segment at sentence boundaries until reaching the target.
  while (result.length < target) {
    let longestIndex = -1;
    let longestWords = 0;
    result.forEach((segment, i) => {
      const words = segment.sentences.reduce((a, s) => a + wordCount(s), 0);
      if (words > longestWords) { longestWords = words; longestIndex = i; }
    });
    if (longestIndex < 0 || result[longestIndex].sentences.length < 2) break;
    const segment = result[longestIndex];
    const half = Math.ceil(segment.sentences.length / 2);
    const second: Segment = { sentences: segment.sentences.splice(half) };
    result.splice(longestIndex + 1, 0, second);
  }

  return result;
}

function narrationFor(sentences: string[]): string {
  const parts: string[] = [];
  let words = 0;
  for (const sentence of sentences) {
    const count = wordCount(sentence);
    if (parts.length && words + count > 65) break;
    parts.push(sentence);
    words += count;
    if (words >= 65) break;
  }
  const joined = parts.join(" ").trim();
  return joined.length > 700 ? clip(joined, 700) : joined;
}

function bulletsFor(sentences: string[], fallbackTitle: string): string[] {
  const bullets: string[] = [];
  for (const sentence of sentences) {
    const clause = sentence.split(/[,;،؛:]/)[0]?.trim() ?? "";
    const candidate = clip(clause.length >= 12 ? clause : sentence, 72);
    if (candidate && !bullets.includes(candidate)) bullets.push(candidate);
    if (bullets.length >= 4) break;
  }
  if (!bullets.length && fallbackTitle) bullets.push(fallbackTitle);
  return bullets;
}

function mediaQueryFor(title: string, visualText: string): string {
  const words = `${title} ${visualText}`.toLowerCase().match(/[\p{L}\p{N}-]+/gu) ?? [];
  const keywords = words.filter((w) => w.length > 2 && !STOP_WORDS.has(w));
  const unique = [...new Set(keywords)].slice(0, 4);
  return unique.length ? unique.join(" ") : clip(title || visualText, 60);
}

export function buildLocalStoryboard(
  text: string,
  options?: { targetScenes?: number }
): LocalStoryboard {
  const source = text.replace(/\r/g, "").trim();
  const totalWords = wordCount(source);
  const autoTarget = Math.max(4, Math.min(12, Math.round(totalWords / 130) || 6));
  const target = Math.max(3, Math.min(20, options?.targetScenes || autoTarget));

  const segments = fitSegmentCount(segmentByHeadings(source) ?? segmentBySentences(source), target);
  const backgrounds = ["navy", "blue", "light", "dark"];
  const transitions = ["fade", "slide", "zoom", "wipe"];

  const scenes: LocalStoryboardScene[] = segments.map((segment, index) => {
    const firstSentence = segment.sentences[0] ?? segment.heading ?? "Key concept";
    const title = clip(segment.heading || firstSentence.replace(/[.!?؟؛。]+$/, ""), 80) || `Section ${index + 1}`;
    const description = narrationFor(segment.sentences) || firstSentence;
    const bullets = bulletsFor(segment.sentences, title);
    const isFirst = index === 0;
    const isLast = index === segments.length - 1;
    const segmentText = segment.sentences.join(" ");
    const isProcess = PROCESS_MARKERS.test(segmentText);
    const isDefinition = DEFINITION_MARKERS.test(segmentText);

    const kind: LocalStoryboardScene["kind"] = isFirst ? "title" : isLast ? "text" : isProcess ? "diagram" : isDefinition ? "caption" : "text";
    const layout: LocalStoryboardScene["layout"] = isFirst
      ? "hero-title"
      : isLast
        ? "recap-checklist"
        : isProcess
          ? "diagram-visual"
          : isDefinition
            ? "quote-spotlight"
            : "recap-checklist";

    return {
      title,
      duration: formatDuration(wordCount(description) / 2.2 + 1),
      kind,
      layout,
      ...(kind === "diagram" ? { diagramType: "flowchart" as const } : {}),
      visualText: clip(segment.heading || firstSentence, 160),
      description,
      bullets,
      background: backgrounds[index % backgrounds.length],
      transition: transitions[index % transitions.length],
      mediaQuery: mediaQueryFor(title, firstSentence),
      preferredMedia: "image" as const
    };
  }).filter((scene) => scene.description.trim() && scene.visualText.trim());

  const firstHeading = segments.find((s) => s.heading)?.heading;
  const firstSentence = splitSentences(source)[0] ?? "";
  return {
    projectName: clip(firstHeading || scenes[0]?.title || "Lecture Video", 80),
    summary: clip(splitSentences(source).slice(0, 2).join(" "), 300) || firstSentence,
    scenes
  };
}
