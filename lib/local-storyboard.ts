/**
 * Deterministic, provider-free storyboard planner.
 *
 * Used only when no AI provider key (Groq/Gemini/Grok) is configured on the
 * server. It never invents content: narration lines are source sentences from
 * the lecture itself, grouped into scenes. When an AI key exists the normal
 * AI planning path is used unchanged.
 */

import { buildAutoCues, type VisualCue } from "./visual-cues.ts";

export type LocalStoryboardScene = {
  title: string;
  duration: string;
  kind: "title" | "text" | "diagram" | "caption" | "image";
  layout: "hero-title" | "diagram-visual" | "quote-spotlight" | "recap-checklist" | "split-media";
  diagramType?: "flowchart" | "comparison" | "timeline" | "cards" | "concept-map" | "table" | "chart" | "hierarchy" | "venn" | "matrix" | "quiz" | "vocabulary" | "pyramid" | "steps" | "waveform";
  terms?: Array<{ term: string; meaning?: string; imageUrl?: string }>;
  visualCues?: VisualCue[];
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

const PROCESS_MARKERS = /\b(first|second|third|then|next|finally|steps?|process|sequence|stage|phase|workflow|pipeline)\b|أولاً|أولا|ثم|بعد ذلك|خطوة|خطوات|تسلسل|مرحلة|خطوات/i;
const DEFINITION_MARKERS = /\b(means|defined as|definition|refers to|is called|known as)\b|يعني|يعرّف|يُعرَّف|تُعرّف|يقصد بـ|المقصود/i;

function clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trim();
}

function formatDuration(totalSeconds: number): string {
  const safe = Math.max(8, Math.min(75, Math.round(totalSeconds)));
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
  if (!sawHeading || segments.length < 2) return null;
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

function splitLongSentences(sentences: string[], limit: number): string[] {
  const out: string[] = [];
  for (const sentence of sentences) {
    if (wordCount(sentence) <= limit) { out.push(sentence); continue; }
    // Table-like source text often arrives as one giant "sentence" with
    // almost no periods. Split at clause boundaries, then hard-split any
    // remaining over-long clause by words, so no scene narrates for minutes.
    let chunk: string[] = [];
    // Flushed chunks end at clause boundaries: strip the trailing clause
    // comma/semicolon so no fragment reads as cut off mid-sentence.
    const flush = () => { if (chunk.length) out.push(chunk.join(" ").replace(/[,;:،؛]+$/, "").trim()); chunk = []; };
    for (const clause of sentence.split(/(?<=[,;:])\s+/)) {
      const clauseWords = clause.split(/\s+/).filter(Boolean);
      if (clauseWords.length > limit) {
        flush();
        // Hard-split long clauses at phrase boundaries when possible:
        // break before a conjunction/preposition near the limit so no
        // chunk ends mid-phrase ("...blowing open of the"). Dangling
        // starters carry over to the next chunk instead of ending this one.
        let rest = clauseWords;
        while (rest.length > limit) {
          let end = limit;
          const windowStart = Math.max(4, limit - 8);
          for (let i = end; i >= windowStart; i -= 1) {
            const next = (rest[i] ?? "").toLowerCase().replace(/[^\p{L}]/gu, "");
            if (DANGLING_TITLE_ENDINGS.has(next)) { end = i; break; }
          }
          out.push(rest.slice(0, end).join(" "));
          rest = rest.slice(end);
        }
        if (rest.length) out.push(rest.join(" "));
        continue;
      }
      if (chunk.length && wordCount(chunk.join(" ")) + clauseWords.length > limit) flush();
      chunk.push(clause);
    }
    flush();
  }
  return out;
}

function fitSegmentCount(segments: Segment[], target: number, narrationLimit = 65): Segment[] {
  // Preserve real headings when the lecture already has the right number of
  // sections; only merge fragments when we genuinely have too many segments.
  let result: Segment[] = segments.map((segment) => ({ heading: segment.heading, sentences: splitLongSentences(segment.sentences, narrationLimit) }));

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

  // Coverage guarantee: no segment may exceed one scene's narration budget,
  // otherwise its tail sentences would never be spoken. Split the worst
  // offender at a sentence boundary until every segment fits (hard cap 60
  // scenes, matching the bridge limit). A single over-long sentence cannot
  // be split at a boundary and is kept whole by narrationFor.
  while (result.length < 60) {
    let worstIndex = -1;
    let worstWords = narrationLimit;
    result.forEach((segment, i) => {
      const words = segment.sentences.reduce((a, s) => a + wordCount(s), 0);
      if (words > worstWords) { worstWords = words; worstIndex = i; }
    });
    if (worstIndex < 0) break;
    const segment = result[worstIndex];
    if (segment.sentences.length < 2) break;
    const half = Math.ceil(segment.sentences.length / 2);
    const second: Segment = { sentences: segment.sentences.splice(half) };
    result.splice(worstIndex + 1, 0, second);
  }

  return result;
}

function narrationFor(sentences: string[], maxWords = 65): string {
  const parts: string[] = [];
  let words = 0;
  for (const sentence of sentences) {
    const count = wordCount(sentence);
    if (parts.length && words + count > maxWords) break;
    parts.push(sentence);
    words += count;
    if (words >= maxWords) break;
  }
  const joined = parts.join(" ").trim();
  const maxChars = Math.max(700, maxWords * 9);
  if (joined.length <= maxChars) return joined.replace(/[,;:،؛]+$/, "").trim();
  // Never cut mid-phrase: backtrack to the last clause/sentence boundary
  // in the retained head (and strip any dangling tail words), falling
  // back to a word-boundary clip only when no boundary exists.
  const head = joined.slice(0, maxChars);
  const boundary = Math.max(
    head.lastIndexOf(". "), head.lastIndexOf("? "), head.lastIndexOf(", "),
    head.lastIndexOf("; "), head.lastIndexOf(": "), head.lastIndexOf("، "), head.lastIndexOf("؛ ")
  );
  const cut = boundary >= maxChars * 0.55 ? head.slice(0, boundary + 1).trim() : clip(joined, maxChars);
  return trimDanglingWords(cut);
}

const DANGLING_TITLE_ENDINGS = new Set([
  "and", "or", "the", "a", "an", "to", "of", "in", "on", "for", "with", "by", "at", "as", "is", "are",
  "because", "when", "while", "which", "that", "if", "but", "so", "using", "via", "per", "than", "then",
  "و", "أو", "في", "من", "إلى", "على", "أن", "إن", "ما", "عن", "مع", "لدى", "مثل", "لأن", "عندما", "بينما", "الذي", "التي", "باستخدام"
]);

// Visible on-screen text must never end mid-thought on a connector,
// preposition, or trailing punctuation ("...meets the needs and").
function trimDanglingWords(text: string): string {
  const words = text.replace(/[,;:،؛:]+$/, "").trim().split(/\s+/).filter(Boolean);
  while (words.length > 3 && DANGLING_TITLE_ENDINGS.has(words[words.length - 1].toLowerCase().replace(/[^\p{L}]/gu, ""))) words.pop();
  return words.join(" ").replace(/[,;:،؛:]+$/, "").trim();
}

function bulletsFor(sentences: string[], fallbackTitle: string): string[] {
  const bullets: string[] = [];
  for (const sentence of sentences) {
    const clause = sentence.split(/[,;،؛:]/)[0]?.trim() ?? "";
    const candidate = trimDanglingWords(clip(clause.length >= 12 ? clause : sentence, 64));
    if (candidate && !bullets.includes(candidate)) bullets.push(candidate);
    if (bullets.length >= 4) break;
  }
  if (!bullets.length && fallbackTitle) bullets.push(fallbackTitle);
  return bullets;
}

const QUERY_INSTRUCTION_WORDS = new Set([
  "use", "uses", "another", "instead", "say", "says", "said", "without", "via", "per", "example", "following"
]);

// Topic dictionary for Arabic lectures: stock search needs English
// keywords, and a generic classroom query illustrates nothing. Common
// school subjects map to concrete English visual subjects; unmatched
// Arabic falls back to the generic sentinel (skipped by the matcher).
const ARABIC_TOPIC_MEDIA: Array<[RegExp, string]> = [
  [/صحة|طبيب|مرض|علاج|دواء|لقاح|فيروس/, "doctor stethoscope health checkup"],
  [/تحقق|ادعاء|مصدر الموثوق|أخبار كاذبة|شائعة/, "fact checking news verification"],
  [/فيزياء|مغناطيس|كهرباء|ضوء|حركة/, "physics magnet experiment light"],
  [/كيمياء|تفاعل|عنصر|ذرة/, "chemistry laboratory flask experiment"],
  [/أحياء|خلية|نبات|جسم الإنسان|تنفس/, "biology plant leaf laboratory"],
  [/رياضيات|هندسة|مثلث|جبر|عدد/, "mathematics geometry triangle calculator"],
  [/تاريخ|حضارة|مصر القديمة|عصور/, "ancient history manuscript old map"],
  [/جغرافيا|خريطة|دولة|عاصمة|قارة/, "world map globe geography"],
  [/نحو|قواعد|إعراب|فاعل|مفعول/, "arabic grammar calligraphy book"],
  [/أدب|شعر|رواية|قصة/, "arabic literature poetry book"],
  [/صوتيات|نطق|أصوات|مخارج الحروف|فوناتيك/, "phonetics speech sounds microphone"],
  [/حاسوب|برمجة|كمبيوتر|ذكاء اصطناعي/, "computer programming code screen"],
  [/اقتصاد|سوق|تجارة|مال|أسعار/, "market economy trading chart"],
  [/بيئة|مناخ|تلوث|طبيعة/, "nature environment forest climate"],
  [/كرة|رياضة|لياقة|تمرين/, "sports exercise training"],
  [/رسم|فن|لوحة|ألوان/, "painting art colors brush"],
  [/موسيقى|لحن|إيقاع/, "music instruments melody"],
  [/فلك|نجوم|كواكب|قمر/, "stars planets astronomy telescope"],
  [/لغة إنجليزية|مفردات|ترجمة/, "english vocabulary dictionary book"],
  [/تفكير نقدي|تحليل|منطق|استنتاج/, "critical thinking analysis clues detective board"]
];

function mediaQueryFor(title: string, visualText: string): string {
  const combined = `${title} ${visualText}`;
  const words = combined.toLowerCase().match(/[\p{L}\p{N}-]+/gu) ?? [];
  const keywords = words.filter((w) => w.length > 2 && !STOP_WORDS.has(w) && !QUERY_INSTRUCTION_WORDS.has(w));
  const unique = [...new Set(keywords)].slice(0, 4);
  const arabicWords = unique.filter((w) => /[\u0600-\u06FF]/.test(w)).length;
  if (unique.length && arabicWords > unique.length / 2) {
    for (const [pattern, query] of ARABIC_TOPIC_MEDIA) {
      if (pattern.test(combined)) return query;
    }
    return "teacher classroom education";
  }
  return unique.length ? unique.join(" ") : clip(title || visualText, 60);
}

function titleFromSentence(sentence: string, fallback: string): string {
  const clean = sentence
    .replace(/[.!?؟؛。]+$/, "")
    .replace(/^["'“”‘’`•\-\s]+/, "")
    .trim();
  // Prefer the first clause when it already reads as a complete label;
  // otherwise a short word-capped opening reads better than a long
  // mid-sentence cut.
  const clause = clean.split(/[,;،؛:—-]{1,2}\s+/)[0]?.trim() ?? "";
  let title = clause.length >= 20 && clause.length <= 72 ? clause : clip(clean, 56);
  const words = title.split(/\s+/).filter(Boolean);
  if (words.length > 8) title = words.slice(0, 8).join(" ");
  title = trimDanglingWords(title);
  return title || fallback;
}

export function buildLocalStoryboard(
  text: string,
  options?: { targetScenes?: number }
): LocalStoryboard {
  const source = text.replace(/\r/g, "").trim();
  const totalWords = wordCount(source);
  // Coverage first: a long lecture needs enough scenes that every source
  // sentence can be narrated (~65 spoken words per scene). A requested count
  // is a floor for short lectures, never a ceiling that drops content.
  // Above ~3,900 words this planner's own 60-scene cap binds (the
  // bridge/render cap is 120 scenes), so the per-scene narration budget
  // widens instead of truncating the lecture.
  const requiredForCoverage = Math.ceil(totalWords / 65);
  const autoTarget = Math.max(4, requiredForCoverage);
  const requested = options?.targetScenes && Number.isFinite(options.targetScenes) ? Math.round(options.targetScenes) : 0;
  const target = Math.max(3, Math.min(60, Math.max(requested, autoTarget)));
  const narrationLimit = totalWords <= 3900 ? 65 : Math.min(140, Math.ceil(totalWords / 60));

  const segments = fitSegmentCount(segmentByHeadings(source) ?? segmentBySentences(source), target, narrationLimit);
  const backgrounds = ["navy", "blue", "light", "dark"];
  const transitions = ["fade", "slide", "zoom", "wipe"];

  const scenes: LocalStoryboardScene[] = segments.map((segment, index) => {
    const firstSentence = segment.sentences[0] ?? segment.heading ?? "Key concept";
    const title = segment.heading ? clip(segment.heading, 80) : (/\?\s*$/.test(firstSentence.trim()) || /^(which|what|who|whom|whose|why|how|when|where)\b/i.test(firstSentence.trim())) ? trimDanglingWords(clip(firstSentence, 72)) : titleFromSentence(firstSentence, `Section ${index + 1}`);
    const description = narrationFor(segment.sentences, narrationLimit) || firstSentence;
    const bullets = bulletsFor(segment.sentences, title);
    // Quiz scenes carry the intact question first, then each option, then
    // an optional trailing "Answer: ..." sentence as the explanation —
    // the renderer lays them out as question/options/answer cards.
    const quizBullets = ((): string[] | undefined => {
      const followUps = segment.sentences.slice(1);
      const shortOptions = followUps.filter((s) => wordCount(s) <= 12);
      const isQ = /\?\s*$/.test(firstSentence.trim()) || (/^(which|what|who|whom|whose|why|how|when|where)\b/i.test(firstSentence.trim()) && shortOptions.length >= 2);
      if (!isQ || shortOptions.length < 2) return undefined;
      const out = [trimDanglingWords(clip(firstSentence, 160))];
      for (const option of shortOptions) {
        const cleaned = trimDanglingWords(clip(option, 120));
        if (cleaned && !out.includes(cleaned)) out.push(cleaned);
        if (out.length >= 6) break;
      }
      const answerSentence = followUps.find((s) => /^(answer|correct answer|explanation)\b|الإجابة/i.test(s.trim()));
      if (answerSentence && out.length < 6) {
        const cleaned = trimDanglingWords(clip(answerSentence, 160));
        if (cleaned && !out.includes(cleaned)) out.push(cleaned);
      }
      return out.length >= 3 ? out : undefined;
    })();
    const isFirst = index === 0;
    const isLast = index === segments.length - 1;
    const segmentText = segment.sentences.join(" ");
    // A single passing mention ("comparing X requires...") must not turn a
    // whole segment into a comparison diagram: require the marker in the
    // opening sentence or at least twice in the segment.
    const comparisonRe = /\b(vs\.?|versus|compar\w+|contrast\w*|differ\w+|unlike|whereas|difference between)\b/gi;
    const comparisonHits = (segmentText.match(comparisonRe) || []).length;
    const isComparison = comparisonHits >= 2 || /\b(vs\.?|versus|compar\w+|contrast\w*|differ\w+|unlike|whereas|difference between)\b/i.test(firstSentence) || /مقارنة|بينما|على عكس|الفرق بين|يختلف عن/u.test(segmentText);
    const yearCount = (segmentText.match(/\b(?:1[0-9]{3}|20[0-9]{2})s?\b/g) || []).length;
    const isTimeline = yearCount >= 2;
    const isCauseEffect = /\b(because|therefore|consequently|as a result|leads to|causes?|caused by|due to)\b/i.test(segmentText) || /بسبب|نتيجة|يؤدي إلى|لذلك/u.test(segmentText);
    const classificationRe = /\b(types? of|kinds? of|categories|classified|classification|hierarchy|levels? of|tiers?)\b|\btypes?\s*:|\b(?:two|three|four|five|six|\d+)\s+types?\b/gi;
    const classificationHits = (segmentText.match(classificationRe) || []).length;
    // Strong hierarchy vocabulary in the opening sentences is deliberate
    // structure, not a passing mention — surface it even when it appears
    // once, while a late single mention (bullet 3+) must not trigger.
    const firstTwoSentences = segment.sentences.slice(0, 2).join(" ");
    const isHierarchyStrong = /\b(hierarchy|levels of|highest formal|formal level|tiers?)\b/i.test(firstTwoSentences)
      || /هرمية|مستويات|المستوى الأعلى/u.test(firstTwoSentences);
    const isClassification = classificationHits >= 2
      || isHierarchyStrong
      || /\b(types? of|kinds? of|categories|classified|classification|hierarchy|levels? of|tiers?)\b/i.test(firstSentence)
      || /\btypes?\s*:/i.test(firstSentence)
      || /أنواع|تصنيف|أقسام|هرمية|مستويات/u.test(segmentText);
    const isProcess = PROCESS_MARKERS.test(segmentText);
    const isDefinition = DEFINITION_MARKERS.test(segmentText);
    const isExample = /\b(for example|such as|for instance)\b/i.test(segmentText) || /على سبيل المثال|مثال على/u.test(segmentText);
    // Quiz/question scenes: a Wh-question opening (or "...?") followed by
    // short option-like sentences. Routed to a cards diagram (question +
    // options) or a hero-title scene carrying the intact question — never
    // a generic split-media/text card that truncates the question.
    const shortFollowUps = segment.sentences.slice(1).filter((s) => wordCount(s) <= 12).length;
    const isQuestion = /\?\s*$/.test(firstSentence.trim())
      || (/^(which|what|who|whom|whose|why|how|when|where)\b/i.test(firstSentence.trim()) && shortFollowUps >= 2);
    const questionOptions = isQuestion && shortFollowUps >= 2;
    // Loose definitions: short copula-opening statements ("A folktale is
    // traditionally passed down...") are definitions even without an
    // explicit "means/defined as" marker (common in quiz/literature text).
    const isDefinitionLoose = isDefinition
      || (/^(a|an|the)\s+[\p{L}\s-]{2,40}?\s+(is|are|was|were|means|refers|remains|becomes|changes|represents|describes|consists|involves|includes)\b/iu.test(firstSentence.trim()) && wordCount(firstSentence) <= 22);
    // Examples that enumerate several items read as a sequence: diagram
    // them as a flowchart instead of a single stock image. Segments are
    // often split before classification, so two example sentences in one
    // scene already qualify (a lone example stays a media scene).
    const enumeratedSentences = segment.sentences.filter((s) => /^\s*(\d+[.)]|[-•*])\s+/.test(s)).length;
    const exampleSentenceCount = segment.sentences.filter((s) => /\b(for example|such as|for instance)\b/i.test(s) || /على سبيل المثال|مثال على/u.test(s)).length;
    const isExampleSequence = isExample && (exampleSentenceCount >= 2 || enumeratedSentences >= 2 || (segment.sentences.length >= 3 && exampleSentenceCount >= 1));
    // Vocabulary/glossary segments: most sentences read "term = meaning" or
    // "term: meaning" (word lists). Each becomes a term card with its own
    // picture downstream (director/Bridge fetch per-term stock images).
    const vocabMatches = segment.sentences
      .map((s) => {
        const m = s.replace(/[.!?؟]+$/, "").trim().match(/^([\p{L}][\p{L}\s-]{1,40}?)\s*(?:=|:|—|-)\s*(.{3,90})$/u);
        return m ? { term: m[1].trim(), meaning: m[2].trim() } : null;
      })
      .filter((t): t is { term: string; meaning: string } => Boolean(t));
    const isVocabulary = vocabMatches.length >= 3 && vocabMatches.length >= Math.ceil(segment.sentences.length * 0.6);
    const isDiagram = isComparison || isTimeline || isCauseEffect || isClassification || isProcess || questionOptions || isExampleSequence || isVocabulary;
    const avgBulletWords = bullets.length
      ? bullets.reduce((sum, b) => sum + b.split(/\s+/).filter(Boolean).length, 0) / bullets.length
      : 0;
    const diagramTypeFor: LocalStoryboardScene["diagramType"] = isComparison
      ? "comparison"
      : isTimeline
        ? "timeline"
        : isHierarchyStrong
          ? (bullets.filter((b) => b.includes("/")).length >= 2 ? "hierarchy" : "cards")
          : isClassification
            ? (bullets.length >= 4 && avgBulletWords <= 8 ? "matrix" : "cards")
            : isVocabulary
              ? "vocabulary"
              : questionOptions
                ? "quiz"
                : "flowchart";

    // A classification opening (e.g. "economies are classified into four
    // types...") is shown as its diagram even in first position; other
    // openings keep the hero-title treatment.
    const firstAsDiagram = isFirst && isClassification && !isComparison;
    // Strong visuals (comparison/timeline/question+options) keep their
    // diagram even in last position instead of collapsing to a recap.
    const strongVisual = isComparison || isTimeline || questionOptions;
    const kind: LocalStoryboardScene["kind"] = isFirst && !firstAsDiagram ? "title" : isLast && !strongVisual ? "text" : isDiagram ? "diagram" : isQuestion ? "title" : isDefinitionLoose ? "caption" : isExample ? "image" : "text";
    const layout: LocalStoryboardScene["layout"] = isFirst && !firstAsDiagram
      ? "hero-title"
      : isLast && !isFirst && !strongVisual
        ? "recap-checklist"
        : isDiagram || firstAsDiagram
          ? "diagram-visual"
          : isQuestion
            ? "hero-title"
            : isDefinitionLoose
              ? "quote-spotlight"
              : "split-media";

    const backgroundFor = isFirst ? "navy" : isComparison ? "purple" : isTimeline ? "teal" : isDefinitionLoose ? "paper" : isExample ? "teal" : isDiagram ? backgrounds[index % 3] : isLast ? "dark" : backgrounds[index % backgrounds.length];
    const sceneBullets = quizBullets ?? (diagramTypeFor === "vocabulary" ? vocabMatches.slice(0, 6).map((t) => `${t.term}: ${t.meaning}`) : bullets);
    const sceneTerms = diagramTypeFor === "vocabulary" ? vocabMatches.slice(0, 6) : undefined;
    const visualCues = buildAutoCues({
      narration: description,
      title,
      bullets: sceneBullets,
      terms: sceneTerms,
      diagramType: diagramTypeFor
    });

    return {
      title,
      duration: formatDuration(wordCount(description) / 2.2 + 1),
      kind,
      layout,
      ...(kind === "diagram" ? { diagramType: diagramTypeFor } : {}),
      visualText: isQuestion ? clip(firstSentence, 120) : segment.heading ? clip(segment.heading, 120) : titleFromSentence(firstSentence, title),
      description,
      bullets: sceneBullets,
      ...(sceneTerms ? { terms: sceneTerms } : {}),
      ...(visualCues.length ? { visualCues } : {}),
      background: backgroundFor,
      transition: transitions[index % transitions.length],
      mediaQuery: mediaQueryFor(title, firstSentence),
      // Living examples read better as moving stock video than as a still
      // photo; diagrams/text keep images (media is optional for them).
      preferredMedia: (isExample && kind === "image" ? "video" : "image") as "image" | "video"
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
