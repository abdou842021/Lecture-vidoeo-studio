import { generateWithFallback } from "@/lib/ai-provider";
import { saveTtsAudio, type TtsCaptionCue } from "@/lib/asset-store";
import { findBestStockMedia, generateCloudflareImage, isCloudflareImageConfigured } from "@/lib/media-matcher";
import { synthesizeSpeech } from "@/lib/tts";

export type ProducedSceneKind = "title" | "text" | "diagram" | "image" | "video" | "caption";
export type ProducedSceneLayout =
  | "hero-title"
  | "split-media"
  | "fullscreen-cinematic"
  | "diagram-visual"
  | "quote-spotlight"
  | "recap-checklist";
export type ProducedTransition = "fade" | "slide" | "zoom" | "wipe" | "none";

export type ProducedScene = {
  id: number;
  title: string;
  duration: string;
  kind: ProducedSceneKind;
  layout?: ProducedSceneLayout;
  diagramType?: "flowchart" | "comparison" | "timeline" | "cards";
  diagram?: { nodes: { id: string; label: string; x?: number; y?: number }[]; edges: { from: string; to: string; label?: string }[] };
  cues?: { atMs: number; kind: "show-title" | "show-bullet" | "highlight-node" | "show-caption"; target?: string; text?: string }[];
  grammarVisual?: { stage: "title" | "usage" | "formula" | "affirmative" | "negative" | "question" | "spelling" | "keywords" | "practice"; translations: string[]; answer?: { english: string; arabic: string; revealAtMs: number } };
  visualText: string;
  bullets?: string[];
  description: string;
  background: "navy" | "blue" | "light" | "dark";
  accentColor?: string;
  transition: ProducedTransition;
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
  captions?: TtsCaptionCue[];
};

export type AutoProduceOptions = {
  prompt?: string;
  lectureText?: string;
  language?: string;
  teachingAudience?: string;
  voice?: string;
  rate?: string;
  sceneCount?: number;
  autoMedia?: boolean;
  useAiImages?: boolean;
  aspectRatio?: "16:9" | "9:16" | "1:1";
  autoVoice?: boolean;
};

export type DirectorAnalysis = {
  centralIdea: string;
  learnerLevel: string;
  learningObjectives: string[];
  prerequisites: string[];
  keyConcepts: Array<{ term: string; explanation: string }>;
  likelyMisconceptions: string[];
  sourceGaps: string[];
};

export type AutoProduceResult = {
  projectName: string;
  summary: string;
  analysis: DirectorAnalysis;
  scenes: ProducedScene[];
  provider: string;
  model: string;
  totalSeconds: number;
  warnings: string[];
};

const CHUNK_SIZE = 18_000;
const MAX_CHUNKS = 12;
const ALLOWED_KINDS = new Set<ProducedSceneKind>(["title", "text", "diagram", "image", "video", "caption"]);
const ALLOWED_LAYOUTS = new Set<ProducedSceneLayout>(["hero-title", "split-media", "fullscreen-cinematic", "diagram-visual", "quote-spotlight", "recap-checklist"]);
const ALLOWED_BACKGROUNDS = new Set(["navy", "blue", "light", "dark"]);
const ALLOWED_TRANSITIONS = new Set<ProducedTransition>(["fade", "slide", "zoom", "wipe", "none"]);

function formatDuration(totalSeconds: number): string {
  const safe = Math.max(3, Math.round(totalSeconds));
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}

function estimateReadingSeconds(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(5, Math.min(45, Math.round(words / 2.2) + 1));
}

async function runPool<T>(items: T[], concurrency: number, worker: (item: T, index: number) => Promise<void>) {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      await worker(items[idx], idx);
    }
  });
  await Promise.all(runners);
}

async function summarizeLongLecture(text: string, warnings: string[]): Promise<{ condensed: string; provider: string }> {
  if (text.length <= CHUNK_SIZE) return { condensed: text, provider: "" };

  const chunks: string[] = [];
  for (let i = 0; i < text.length && chunks.length < MAX_CHUNKS; i += CHUNK_SIZE) {
    chunks.push(text.slice(i, i + CHUNK_SIZE));
  }
  if (text.length > CHUNK_SIZE * MAX_CHUNKS) {
    warnings.push("The lecture exceeded 216,000 characters; only the first 12 sections were processed.");
  }

  const notes: string[] = [];
  let lastProvider = "";
  for (let i = 0; i < chunks.length; i += 1) {
    const res = await generateWithFallback({
      temperature: 0.2,
      system:
        "You are an expert academic lecture analyst. Extract all key concepts, definitions, formulas, examples, and logical flow from this excerpt in the same language as the source. Do not invent information.",
      user: `Lecture part ${i + 1} of ${chunks.length}:\n\n${chunks[i]}`
    });
    notes.push(`Part ${i + 1}:\n${res.text}`);
    lastProvider = res.provider;
  }

  return { condensed: notes.join("\n\n"), provider: lastProvider };
}

export async function produceVideoFromPromptOrLecture(options: AutoProduceOptions): Promise<AutoProduceResult> {
  const prompt = (options.prompt ?? "").trim();
  const lectureText = (options.lectureText ?? "").trim();
  if (!prompt && lectureText.length < 40) {
    throw new Error("Provide either a video prompt/command or lecture text (at least 40 characters).");
  }

  const warnings: string[] = [];
  const requestedCount = Math.max(4, Math.min(20, Number(options.sceneCount) || (lectureText ? 10 : 7)));
  const teachingAudience = String(options.teachingAudience ?? "").trim().slice(0, 80);
  const audienceHint = teachingAudience || "general learners (infer the appropriate level from the source)";
  const languageHint = options.language && options.language !== "auto"
    ? options.language
    : /[\u0600-\u06FF]/.test(prompt + " " + lectureText)
      ? "Arabic"
      : "same language as user input";

  let sourceBlock = "";
  if (lectureText) {
    const summarized = await summarizeLongLecture(lectureText, warnings);
    sourceBlock = `LECTURE CONTENT TO COVER COMPLETELY:\n${summarized.condensed}`;
    if (prompt) {
      sourceBlock = `USER DIRECTION:\n${prompt}\n\n${sourceBlock}`;
    }
  } else {
    sourceBlock = `USER VIDEO COMMAND:\n${prompt}`;
  }

  const systemPrompt =
    "You are an expert AI Video Director (Canva-style educational video creator). " +
    "Turn the user's command or lecture into a tightly synchronized, engaging educational video project where every scene's visual, bullet steps, and spoken narration match closely. " +
    "Preserve facts accurately when lecture material is provided. Before planning scenes, identify the central idea, learner level, learning objectives, prerequisite knowledge, key terms, logical teaching sequence, difficult points, likely misconceptions, and any gaps or ambiguities in the source. Do not invent facts to fill gaps; explain uncertainty in the project summary or warnings. " +
    "Teach rather than merely summarize: each scene must have one clear learning purpose, narration that explains why/how, concise on-screen text, and a visual that genuinely clarifies the concept. Use definitions for terminology, step sequences for procedures, comparison layouts for contrasts, cause-and-effect diagrams only when the source supports causality, worked examples grounded in the lecture, retrieval questions, and a final recap. " +
    "Keep diagrams semantically meaningful: labels must be short, relationships must be accurate, and avoid decorative diagrams that add no information. Maintain progression from simple to complex and avoid repeating the same point across adjacent scenes. " +
    "Preserve facts accurately when lecture material is provided. Write clear, natural spoken narration (without robotic lists or symbols) for each scene. " +
    "Return ONLY valid JSON with keys: " +
    "projectName (concise title), summary (1-2 sentence overview), analysis (object with centralIdea, learnerLevel, learningObjectives array, prerequisites array, keyConcepts array of {term, explanation}, likelyMisconceptions array, and sourceGaps array), and scenes (array of " + requestedCount + " objects). " +
    "Keep analysis grounded only in the supplied lecture; if the source does not support an answer, use an empty array or state the gap instead of inventing details. " +
    "Each scene MUST have: " +
    "title (short label), " +
    "kind (one of: image, video, diagram, text, title), " +
    "layout (one of: hero-title, split-media, fullscreen-cinematic, diagram-visual, quote-spotlight, recap-checklist), " +
    "diagramType (optional if diagram: flowchart, comparison, timeline, cards), " +
    "diagram (optional semantic graph: nodes [{id,label,x,y}] and edges [{from,to,label}]; use only source-supported relationships), " +
    "cues (optional timed visual events [{atMs,kind,target,text}] using show-title, show-bullet, highlight-node, show-caption), " +
    "grammarVisual (optional for language lessons: {stage, translations, answer:{english,arabic,revealAtMs}}; stages title, usage, formula, affirmative, negative, question, spelling, keywords, practice), " +
    "visualText (short impactful on-screen headline, max 10 words), " +
    "bullets (array of 2 to 3 short key points shown progressively on screen in sync with the speech), " +
    "description (full natural spoken narration script for this scene in " + languageHint + ", 18 to 45 words, smooth spoken sentences), " +
    "mediaQuery (2 to 4 concise ENGLISH keywords for searching stock photos or video clips — ALWAYS in English even if narration is Arabic), " +
    "imagePrompt (brief English visual prompt for AI illustration if needed), " +
    "preferredMedia ('image' or 'video'), " +
    "background (one of: navy, blue, light, dark), " +
    "transition (one of: fade, slide, zoom, wipe). " +
    "Start with hero-title, alternate split-media / diagram-visual / quote-spotlight for visual variety, and end with recap-checklist.";

  const aiResult = await generateWithFallback({
    temperature: 0.3,
    json: true,
    timeoutMs: 110_000,
    system: systemPrompt,
    user: `Target language for on-screen text & spoken narration: ${languageHint}.\nTarget learner audience: ${audienceHint}. Adapt vocabulary, explanation depth, pacing, and examples to this audience while preserving factual accuracy.\nTarget scene count: ${requestedCount}.\n\n${sourceBlock}`
  });

  const cleanedJson = aiResult.text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  const parsed = JSON.parse(cleanedJson) as {
    projectName?: string;
    summary?: string;
    analysis?: {
      centralIdea?: unknown;
      learnerLevel?: unknown;
      learningObjectives?: unknown;
      prerequisites?: unknown;
      keyConcepts?: unknown;
      likelyMisconceptions?: unknown;
      sourceGaps?: unknown;
    };
    scenes?: Array<Record<string, unknown>>;
  };

  if (!Array.isArray(parsed.scenes) || parsed.scenes.length < 2) {
    throw new Error("The AI did not produce enough usable scenes.");
  }

  const baseId = Date.now();
  type DraftScene = ProducedScene & { preferredMedia: "image" | "video"; imagePrompt?: string };

  const draftScenes: DraftScene[] = parsed.scenes.slice(0, 24).map((raw, idx) => {
    const rawKind = String(raw.kind || "image") as ProducedSceneKind;
    const kind: ProducedSceneKind = ALLOWED_KINDS.has(rawKind) ? rawKind : "image";
    const rawLayout = String(raw.layout || "") as ProducedSceneLayout;
    const layout: ProducedSceneLayout = ALLOWED_LAYOUTS.has(rawLayout)
      ? rawLayout
      : idx === 0 ? "hero-title" : kind === "diagram" ? "diagram-visual" : "split-media";
    const diagramType = ["flowchart", "comparison", "timeline", "cards"].includes(String(raw.diagramType))
      ? (String(raw.diagramType) as ProducedScene["diagramType"])
      : undefined;
    const bg = ALLOWED_BACKGROUNDS.has(String(raw.background)) ? (String(raw.background) as ProducedScene["background"]) : "navy";
    const tr = ALLOWED_TRANSITIONS.has(String(raw.transition) as ProducedTransition)
      ? (String(raw.transition) as ProducedTransition)
      : "fade";
    const description = String(raw.description || raw.visualText || "").trim().slice(0, 1800);
    const visualText = String(raw.visualText || raw.title || "").trim().slice(0, 220);
    const bullets = Array.isArray(raw.bullets)
      ? raw.bullets.map((b) => String(b).trim()).filter(Boolean).slice(0, 4)
      : undefined;
    const rawGraph = raw.diagram && typeof raw.diagram === "object" && !Array.isArray(raw.diagram) ? raw.diagram as Record<string, unknown> : null;
    const graphNodes = Array.isArray(rawGraph?.nodes) ? rawGraph.nodes.slice(0, 12).flatMap((value) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) return [];
      const node = value as Record<string, unknown>;
      const id = String(node.id ?? "").trim().slice(0, 40), label = String(node.label ?? "").trim().slice(0, 160);
      if (!id || !label) return [];
      const x = Number(node.x), y = Number(node.y);
      return [{ id, label, ...(Number.isFinite(x) ? { x: Math.max(0, Math.min(100, x)) } : {}), ...(Number.isFinite(y) ? { y: Math.max(0, Math.min(100, y)) } : {}) }];
    }) : [];
    const uniqueNodes = graphNodes.filter((node, index) => graphNodes.findIndex((other) => other.id === node.id) === index);
    const nodeIds = new Set(uniqueNodes.map((node) => node.id));
    const edges = Array.isArray(rawGraph?.edges) ? rawGraph.edges.slice(0, 16).flatMap((value) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) return [];
      const edge = value as Record<string, unknown>, from = String(edge.from ?? ""), to = String(edge.to ?? "");
      if (!nodeIds.has(from) || !nodeIds.has(to)) return [];
      const label = String(edge.label ?? "").trim().slice(0, 120);
      return [{ from, to, ...(label ? { label } : {}) }];
    }) : [];
    const diagram = uniqueNodes.length >= 2 ? { nodes: uniqueNodes, edges } : undefined;
    const cues = Array.isArray(raw.cues) ? raw.cues.slice(0, 100).flatMap((value) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) return [];
      const cue = value as Record<string, unknown>, atMs = Number(cue.atMs);
      const kind = String(cue.kind ?? "");
      if (!Number.isFinite(atMs) || atMs < 0 || !["show-title", "show-bullet", "highlight-node", "show-caption"].includes(kind)) return [];
      return [{ atMs, kind: kind as "show-title" | "show-bullet" | "highlight-node" | "show-caption", ...(cue.target ? { target: String(cue.target).slice(0, 80) } : {}), ...(cue.text ? { text: String(cue.text).slice(0, 300) } : {}) }];
    }).sort((a, b) => a.atMs - b.atMs) : undefined;
    const rawGrammar = raw.grammarVisual && typeof raw.grammarVisual === "object" && !Array.isArray(raw.grammarVisual) ? raw.grammarVisual as Record<string, unknown> : null;
    const grammarStages = ["title", "usage", "formula", "affirmative", "negative", "question", "spelling", "keywords", "practice"];
    const grammarStage = String(rawGrammar?.stage ?? "");
    const grammarTranslations = Array.isArray(rawGrammar?.translations) ? rawGrammar.translations.map((value) => String(value).slice(0, 300)).slice(0, 12) : [];
    const rawAnswer = rawGrammar?.answer && typeof rawGrammar.answer === "object" && !Array.isArray(rawGrammar.answer) ? rawGrammar.answer as Record<string, unknown> : null;
    const revealAtMs = Number(rawAnswer?.revealAtMs);
    const grammarVisual = grammarStages.includes(grammarStage) ? { stage: grammarStage as NonNullable<ProducedScene["grammarVisual"]>["stage"], translations: grammarTranslations, ...(rawAnswer ? { answer: { english: String(rawAnswer.english ?? "").slice(0, 500), arabic: String(rawAnswer.arabic ?? "").slice(0, 500), revealAtMs: Number.isFinite(revealAtMs) ? Math.max(0, revealAtMs) : 0 } } : {}) } : undefined;
    const title = String(raw.title || `Scene ${idx + 1}`).trim().slice(0, 100);
    const mediaQuery = String(raw.mediaQuery || title).trim().slice(0, 100);
    const imagePrompt = typeof raw.imagePrompt === "string" ? raw.imagePrompt.trim().slice(0, 800) : undefined;
    const preferredMedia: "image" | "video" = raw.preferredMedia === "video" || kind === "video" ? "video" : "image";

    return {
      id: baseId + idx,
      title,
      duration: formatDuration(estimateReadingSeconds(description || visualText)),
      kind,
      layout,
      ...(diagramType ? { diagramType } : {}),
      ...(diagram ? { diagram } : {}),
      ...(cues?.length ? { cues } : {}),
      ...(grammarVisual ? { grammarVisual } : {}),
      visualText,
      ...(bullets?.length ? { bullets } : {}),
      description,
      background: bg,
      transition: tr,
      mediaQuery,
      preferredMedia,
      imagePrompt
    };
  }).filter((s) => s.visualText.length > 0 && s.description.length > 0);

  if (draftScenes.length < 2) {
    throw new Error("Generated scenes were empty after validation.");
  }

  const autoMedia = options.autoMedia !== false;
  const useAiImages = Boolean(options.useAiImages) && isCloudflareImageConfigured();
  if (options.useAiImages && !isCloudflareImageConfigured()) {
    warnings.push("Cloudflare Workers AI is not configured; using free stock media instead.");
  }

  if (autoMedia || useAiImages) {
    const usedUrls = new Set<string>();
    await runPool(draftScenes, 3, async (scene) => {
      if (scene.kind === "diagram" && !useAiImages) return;
      try {
        if (useAiImages && scene.imagePrompt && scene.preferredMedia !== "video") {
          const generated = await generateCloudflareImage(scene.imagePrompt, options.aspectRatio ?? "16:9");
          scene.kind = "image";
          scene.generatedImageId = generated.imageId;
          scene.assetUrl = `/api/media/generated/${generated.imageId}`;
          scene.assetName = `${scene.title} (AI)`;
          scene.assetProvider = "Cloudflare Workers AI";
          return;
        }
        if (autoMedia && scene.mediaQuery) {
          const matched = await findBestStockMedia({
            query: scene.mediaQuery,
            preferredKind: scene.preferredMedia,
            aspectRatio: options.aspectRatio ?? "16:9",
            usedUrls
          });
          if (matched) {
            scene.kind = matched.kind;
            if (scene.layout === "hero-title" || scene.layout === "diagram-visual" || scene.layout === "recap-checklist") {
              // Keep layout but allow background/split media
            } else {
              scene.layout = "split-media";
            }
            scene.assetName = matched.title;
            scene.assetUrl = matched.mediaUrl;
            scene.assetSourceUrl = matched.sourceUrl;
            scene.assetProvider = matched.provider;
            scene.assetLicense = matched.license;
            scene.assetLicenseUrl = matched.licenseUrl;
            scene.assetAuthor = matched.author;
          }
        }
      } catch (err) {
        warnings.push(`Media matching skipped for "${scene.title}": ${err instanceof Error ? err.message : "unavailable"}`);
      }
    });
  }

  const autoVoice = options.autoVoice !== false;
  if (autoVoice) {
    let ttsFailures = 0;
    await runPool(draftScenes, 2, async (scene) => {
      try {
        const tts = await synthesizeSpeech({
          text: scene.description,
          voice: options.voice || "auto",
          rate: options.rate || "+0%"
        });
        const stored = await saveTtsAudio(tts.audio, {
          voice: tts.voice,
          durationSeconds: tts.durationSeconds,
          captions: tts.captions,
          mimeType: tts.mimeType
        });
        scene.ttsAudioId = stored.id;
        scene.ttsAudioUrl = `/api/video/tts/${stored.id}`;
        scene.ttsVoice = stored.voice;
        scene.audioDurationSec = stored.durationSeconds;
        scene.captions = stored.captions;
        // Exact sync with spoken duration (TTS audio already includes natural 0.3s breathing padding).
        scene.duration = formatDuration(Math.ceil(stored.durationSeconds));
      } catch (err) {
        ttsFailures += 1;
        if (ttsFailures === 1) {
          warnings.push(
            `Automatic voice synthesis failed (${err instanceof Error ? err.message : "error"}); estimated timings were kept.`
          );
        }
      }
    });
  }

  const cleanScenes: ProducedScene[] = draftScenes.map(({ preferredMedia: _pm, imagePrompt: _ip, ...rest }) => rest);
  const totalSeconds = cleanScenes.reduce((sum, s) => {
    const [m, sec] = s.duration.split(":").map(Number);
    return sum + m * 60 + sec;
  }, 0);

  const cleanList = (value: unknown, limit = 8): string[] => Array.isArray(value)
    ? value.map((item) => String(item).trim().slice(0, 300)).filter(Boolean).slice(0, limit)
    : [];
  const rawConcepts = Array.isArray(parsed.analysis?.keyConcepts) ? parsed.analysis.keyConcepts : [];
  const analysis: DirectorAnalysis = {
    centralIdea: String(parsed.analysis?.centralIdea || parsed.summary || parsed.projectName || "").trim().slice(0, 400),
    learnerLevel: String(parsed.analysis?.learnerLevel || "Not specified").trim().slice(0, 120),
    learningObjectives: cleanList(parsed.analysis?.learningObjectives),
    prerequisites: cleanList(parsed.analysis?.prerequisites),
    keyConcepts: rawConcepts.slice(0, 12).flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const record = item as Record<string, unknown>;
      const term = String(record.term || "").trim().slice(0, 120);
      const explanation = String(record.explanation || "").trim().slice(0, 300);
      return term ? [{ term, explanation }] : [];
    }),
    likelyMisconceptions: cleanList(parsed.analysis?.likelyMisconceptions),
    sourceGaps: cleanList(parsed.analysis?.sourceGaps),
  };

  return {
    projectName: String(parsed.projectName || "AI Lecture Video").trim().slice(0, 140),
    summary: String(parsed.summary || "").trim().slice(0, 500),
    analysis,
    scenes: cleanScenes,
    provider: aiResult.provider,
    model: aiResult.model,
    totalSeconds,
    warnings
  };
}
