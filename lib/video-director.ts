import { generateWithFallback, lectureProviderOrder } from "@/lib/ai-provider";
import { buildLocalStoryboard } from "@/lib/local-storyboard";
import { saveTtsAudio, type TtsCaptionCue } from "@/lib/asset-store";
import { findBestStockMedia, generateCloudflareImage, isCloudflareImageConfigured } from "@/lib/media-matcher";
import { imageFocusFromUrl } from "@/lib/focal-point";
import { generateSceneVideoClip, isVideoGenConfigured } from "@/lib/video-gen";
import { dialogueVoicePair, synthesizeSpeech } from "@/lib/tts";
import { buildAutoCues, countNarrationWords, normalizeVisualCues, type VisualCue } from "./visual-cues.ts";

export type ProducedSceneKind = "title" | "text" | "diagram" | "image" | "video" | "caption";
export type ProducedSceneLayout =
  | "hero-title"
  | "split-media"
  | "fullscreen-cinematic"
  | "diagram-visual"
  | "quote-spotlight"
  | "recap-checklist";
export type ProducedTransition = "fade" | "slide" | "zoom" | "wipe" | "flip" | "push" | "none";

export type ProducedScene = {
  id: number;
  title: string;
  duration: string;
  kind: ProducedSceneKind;
  layout?: ProducedSceneLayout;
  diagramType?: "flowchart" | "comparison" | "timeline" | "cards" | "concept-map" | "table" | "chart" | "hierarchy" | "venn" | "matrix" | "quiz" | "vocabulary" | "pyramid" | "steps" | "waveform";
  terms?: Array<{ term: string; meaning?: string; imageUrl?: string; imageTitle?: string }>;
  visualText: string;
  bullets?: string[];
  description: string;
  background: "navy" | "blue" | "light" | "dark" | "paper" | "teal" | "purple" | "board";
  accentColor?: string;
  transition: ProducedTransition;
  mediaQuery?: string;
  mediaMotion?: "none" | "zoom-in" | "zoom-out" | "pan-left" | "pan-right" | "float";
  captionKaraoke?: boolean;
  captionStyle?: "pill" | "big" | "tiktok";
  mediaFilter?: "none" | "vivid" | "cinematic" | "noir" | "warm" | "cool" | "mono";
  assetName?: string;
  assetUrl?: string;
  assetSourceUrl?: string;
  assetProvider?: string;
  assetLicense?: string;
  assetLicenseUrl?: string;
  assetAuthor?: string;
  mediaFocusX?: number;
  mediaFocusY?: number;
  generatedImageId?: string;
  ttsAudioId?: string;
  ttsAudioUrl?: string;
  ttsVoice?: string;
  narrationVoice?: string;
  audioDurationSec?: number;
  captions?: TtsCaptionCue[];
  visualCues?: VisualCue[];
  /** Source sentence(s) this scene teaches, for coverage review in the editor. */
  sourceRef?: string;
};

export type AutoProduceOptions = {
  prompt?: string;
  lectureText?: string;
  language?: string;
  voice?: string;
  rate?: string;
  pitch?: string;
  sceneCount?: number;
  autoMedia?: boolean;
  useAiImages?: boolean;
  autoVoice?: boolean;
  twoHostDialogue?: boolean;
  motionStyle?: "calm" | "dynamic" | "bold";
};

export type AutoProduceResult = {
  projectName: string;
  summary: string;
  scenes: ProducedScene[];
  provider: string;
  model: string;
  totalSeconds: number;
  warnings: string[];
  language: "ar" | "en";
  rtl: boolean;
  coverage?: { sentencesTotal: number; sentencesUncovered: number; supplementedScenes: number; uncoveredSentences?: string[] };
};

const CHUNK_SIZE = 18_000;
const MAX_CHUNKS = 12;
const ALLOWED_KINDS = new Set<ProducedSceneKind>(["title", "text", "diagram", "image", "video", "caption"]);
const ALLOWED_LAYOUTS = new Set<ProducedSceneLayout>(["hero-title", "split-media", "fullscreen-cinematic", "diagram-visual", "quote-spotlight", "recap-checklist"]);
const ALLOWED_BACKGROUNDS = new Set(["navy", "blue", "light", "dark", "paper", "teal", "purple", "board"]);
const ALLOWED_TRANSITIONS = new Set<ProducedTransition>(["fade", "slide", "zoom", "wipe", "flip", "push", "none"]);
const ALLOWED_CAPTION_STYLES = new Set<NonNullable<ProducedScene["captionStyle"]>>(["pill", "big", "tiktok"]);
const ALLOWED_MEDIA_FILTERS = new Set<NonNullable<ProducedScene["mediaFilter"]>>(["none", "vivid", "cinematic", "noir", "warm", "cool", "mono"]);

function formatDuration(totalSeconds: number): string {
  const safe = Math.max(3, Math.round(totalSeconds));
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}

function estimateReadingSeconds(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(5, Math.min(75, Math.round(words / 2.2) + 1));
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

async function summarizeLongLecture(text: string, warnings: string[], deadlineMs: number): Promise<{ condensed: string; provider: string }> {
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
  try {
    const summarizeDeadline = deadlineMs;
    for (let i = 0; i < chunks.length; i += 1) {
      if (Date.now() > summarizeDeadline) throw new Error("AI summarization deadline exceeded; falling back to local planning.");
      const res = await generateWithFallback({
        temperature: 0.2,
        providerOrder: lectureProviderOrder(),
        system:
          "You are an expert academic lecture analyst. Extract all key concepts, definitions, formulas, examples, and logical flow from this excerpt in the same language as the source. Do not invent information.",
        user: `Lecture part ${i + 1} of ${chunks.length}:\n\n${chunks[i]}`
      });
      notes.push(`Part ${i + 1}:\n${res.text}`);
      lastProvider = res.provider;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "AI provider unavailable";
    warnings.push(`AI chunk summarization was unavailable (${message}); the raw lecture text is planned locally from its source sentences instead.`);
    return { condensed: text.slice(0, CHUNK_SIZE * MAX_CHUNKS), provider: "" };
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
  // Scale scene count with lecture length: short lectures get fewer, fuller
  // scenes (a 300-word lecture in 10+ scenes feels fragmented); long
  // lectures get proportionally more so nothing is compressed away. An
  // explicit caller choice always wins.
  let requestedCount: number;
  if (Number(options.sceneCount)) {
    requestedCount = Math.max(4, Math.min(40, Number(options.sceneCount)));
  } else if (lectureText) {
    const lectureWords = lectureText.split(/\s+/).filter(Boolean).length;
    requestedCount = Math.max(8, Math.min(40, Math.ceil(lectureWords / 200)));
  } else {
    requestedCount = 7;
  }
  const produceStartedAt = Date.now();
  // English-first source priority: an English lecture always produces an
  // English script/narration regardless of the prompt language. Arabic is
  // used when the lecture itself is Arabic (or for an Arabic prompt-only
  // command). An explicit UI language choice still overrides everything.
  // Majority heuristic (same as the storyboard route): a quoted Arabic
  // term inside an otherwise English lecture must not flip the output
  // language — Arabic only when Arabic script is substantial in the text.
  const lectureIsArabic = (() => {
    const arabic = (lectureText.match(/[\u0600-\u06FF]/g) || []).length;
    const latin = (lectureText.match(/[A-Za-z]/g) || []).length;
    return arabic >= 20 && arabic >= latin * 0.5;
  })();
  const languageHint = options.language && options.language !== "auto"
    ? options.language
    : lectureText
      ? (lectureIsArabic ? "Arabic" : "English")
      : /[\u0600-\u06FF]/.test(prompt) ? "Arabic" : "English";

  let sourceBlock = "";
  if (lectureText) {
    const summarized = await summarizeLongLecture(lectureText, warnings, produceStartedAt + 45_000);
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
    "Preserve facts accurately when lecture material is provided. Never invent facts, numbers, factors, examples, or quotations that are not in the source; if unsure, omit instead of guessing. Write clear, natural spoken narration (without robotic lists or symbols) for each scene. " +
    "TEACHER PRESENCE (mandatory style): write every description as a warm teacher speaking WITH the viewer, never as text being read aloud. Greet the viewer in scene 1; announce each transition in the target language (Now let us move to... / Next, notice that...); direct attention before key points (Pay attention to this important point...); ask the viewer a quick question about once per video and follow it with a [pause: 1s] or [pause: 2s] tag before giving the answer; encourage the viewer when they answer correctly. In Arabic narration use the same moves in Arabic (هيّا بنا ننتقل الآن، لاحظوا معي، ركّزوا على هذه النقطة، ماذا تتوقعون؟، أحسنتم). Keep sentences short and spoken; use [pause: Xs] tags (1-3s) only at natural thinking moments; never read the on-screen bullets verbatim — the narration guides and explains, the screen shows. " +
    (options.twoHostDialogue ? "TWO-HOST DIALOGUE MODE: write the narration as a friendly conversation between two hosts who alternate every scene — host one introduces, asks and reacts, host two explains and answers; keep one coherent lesson in order, address each other naturally, and never break character or mention scenes/templates. " : "") +
    "Return ONLY valid JSON with keys: " +
    "projectName (concise title), summary (1-2 sentence overview), and scenes (array of " + requestedCount + " objects). " +
    "Each scene MUST have: " +
    "title (short label), " +
    "kind (one of: image, video, diagram, text, title), " +
    "layout (one of: hero-title, split-media, fullscreen-cinematic, diagram-visual, quote-spotlight, recap-checklist), " +
    "diagramType (optional if diagram: flowchart, comparison (max 4 points), timeline, cards (max 4 bullets), concept-map, table (bullets as rows with | cell separators, max 6 rows), chart (bullets as 'Label: value', max 6 items), hierarchy (bullets as paths 'Root / Child / Leaf'), pyramid (bullets are pyramid levels from apex/top first to base/last, max 5, most important at the apex), steps (sequential chain of max 5 linked steps in order), waveform (audio-style bars animating with the narration progress; bullets are short key phrases shown as chips), venn (2-3 overlapping sets + shared idea in subtitle), matrix (2x2 quadrants from 4 bullets), quiz (bullets: [full question, option, option, option, option, 'Answer: correct option — short explanation']), vocabulary (word-list scenes: fill terms array with {term, meaning} per word — each term gets its own picture card; bullets mirror 'term: meaning')), " +
    "visualText (short impactful on-screen headline, max 10 words — written in " + languageHint + ", never in English when the narration language is Arabic), " +
    "bullets (array of 2 to 3 short key points shown progressively on screen in sync with the speech), " +
    "description (full natural spoken narration script for this scene in " + languageHint + ", 18 to 45 words, smooth spoken sentences written as teacher speech to the viewer — open with the scene's transition or attention cue, include the video's one quick question with its [pause: 1s]/[pause: 2s] tag in the scene where it belongs, and never read the bullets verbatim), " +
    "mediaQuery (2 to 4 concise ENGLISH keywords naming CONCRETE VISUAL SUBJECTS — people, places, objects, activities — for searching stock photos or video clips; ALWAYS in English even if narration is Arabic; never instructional phrases like 'using already' or 'negative sentence'), " +
    "imagePrompt (brief English visual prompt for AI illustration if needed), " +
    "preferredMedia ('video' for concrete real-world actions/examples that benefit from motion, otherwise 'image'), " +
    "background (one of: navy, blue, light, dark, paper, teal, purple, board), " +
    "transition (one of: fade, slide, zoom, wipe, flip, push, none), " +
    "visualCues (optional, up to 4 per scene: array of {type: highlight|arrow|zoom|fade_in|underline, target: title|subtitle|bullet:0|bullet:1|bullet:2|term:0|term:1|term:2|media, startWord: 0-based index, endWord: 0-based index} — word indices into THIS scene's description, timed to the exact spoken word(s) being explained; highlight key terms/numbers, underline rules/formulas, zoom the media or result, arrow to point at the key element; never add a cue unrelated to a spoken word). " +
    "captionStyle (optional, one of: pill, big, tiktok — tiktok for punchy short-form word-pop emphasis, big for standard karaoke lessons, pill for subtle captions; omit to default to big), " +
    "mediaFilter (optional, one of: none, vivid, cinematic, noir, warm, cool, mono — match the mood of the media; omit for none) only when the scene carries real media. " +
    "Start with hero-title, alternate split-media / diagram-visual / quote-spotlight for visual variety, and end with recap-checklist." +
    " Classify each segment first (term/definition, grammar rule, comparison, classification, process, cause-effect, experiment, example, timeline, scientific concept) and choose the matching layout and diagramType: definitions and terms -> quote-spotlight caption with the term as visualText; comparisons -> diagram-visual comparison; processes and cause-effect -> diagram-visual flowchart; experiments -> diagram-visual flowchart with bullets Question / Do / Observe / Conclude; dated sequences -> diagram-visual timeline; classifications -> matrix (4 bullets) or hierarchy; examples -> split-media image with a concrete English mediaQuery; scientific concepts -> concept-map or split-media; layered importance or priority -> pyramid (apex first); ordered procedures where the sequence itself matters -> steps chain; transitions: flip for a contrast or turning-point reveal, push when the next scene continues the same movement. Give each scene ONE visual moment that carries the meaning: reveal the key element exactly when the narration reaches it (cause before effect, steps in order, term before its definition, result after the action) and keep everything else calm — motion must explain, not decorate. Choose background by content: paper cream for terms/definitions, purple for comparisons, teal for examples/timelines, navy or blue for processes, dark for hooks and recaps, board whiteboard style for worked grammar examples.";

  let providerName = "";
  let modelName = "";
  let parsed: { projectName?: string; summary?: string; scenes?: Array<Record<string, unknown>> };
  const parseDirectorJson = (text: string) => {
    const cleanedJson = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
    // Tolerate prose wrapped around the JSON object.
    const start = cleanedJson.indexOf("{");
    const end = cleanedJson.lastIndexOf("}");
    const candidate = start >= 0 && end > start ? cleanedJson.slice(start, end + 1) : cleanedJson;
    return JSON.parse(candidate) as {
      projectName?: string;
      summary?: string;
      scenes?: Array<Record<string, unknown>>;
    };
  };

  try {
    const directUser = `Target language for on-screen text & spoken narration: ${languageHint}.\nTarget scene count: ${requestedCount}.\n\n${sourceBlock}`;
    let aiResult = await generateWithFallback({
      temperature: 0.3,
      json: true,
      timeoutMs: 30_000,
      maxTokens: 10_000,
      providerOrder: lectureProviderOrder(),
      system: systemPrompt,
      user: directUser
    });
    providerName = aiResult.provider;
    modelName = aiResult.model;
    try {
      parsed = parseDirectorJson(aiResult.text);
    } catch (parseError) {
      // Strict provider JSON mode occasionally rejects a long multi-scene
      // payload ("Failed to validate JSON") even though the same model
      // answers shorter prompts fine. Retry once in plain mode (still well
      // inside the production budget) before degrading locally.
      if (Date.now() - produceStartedAt > 50_000) throw parseError;
      aiResult = await generateWithFallback({
        temperature: 0.3,
        json: false,
        timeoutMs: 30_000,
        maxTokens: 10_000,
        providerOrder: lectureProviderOrder(),
        system: systemPrompt,
        user: directUser
      });
      providerName = aiResult.provider;
      modelName = aiResult.model;
      parsed = parseDirectorJson(aiResult.text);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "AI provider unavailable";
    // Prompt-as-script: a long written explanation/script plans locally from
    // its own sentences when no AI key is available, instead of failing.
    const fallbackText = lectureText || (prompt.length >= 250 ? prompt : "");
    if (!fallbackText) throw error;
    warnings.push(`AI directing was unavailable (${message}); scenes were planned with the local deterministic planner from the source sentences (media matching and free neural voiceover still apply). Add or restore GROQ_API_KEY/GEMINI_API_KEY for AI scripting.`);
    const local = buildLocalStoryboard(fallbackText, { targetScenes: requestedCount });
    parsed = {
      projectName: local.projectName,
      summary: local.summary,
      scenes: local.scenes as unknown as Array<Record<string, unknown>>
    };
    providerName = "Local deterministic planner";
    modelName = "local-storyboard-v1";
  }

  if (!Array.isArray(parsed.scenes) || parsed.scenes.length < 2) {
    // Same degradation contract as a provider exception: whenever source
    // text exists, plan locally from its sentences instead of failing the
    // whole production because the AI returned too few usable scenes.
    const fallbackText = lectureText || (prompt.length >= 250 ? prompt : "");
    if (!fallbackText) throw new Error("The AI did not produce enough usable scenes.");
    warnings.push("AI directing returned too few usable scenes; scenes were planned with the local deterministic planner from the source sentences instead (media matching and free neural voiceover still apply).");
    const local = buildLocalStoryboard(fallbackText, { targetScenes: requestedCount });
    parsed = {
      projectName: local.projectName,
      summary: local.summary,
      scenes: local.scenes as unknown as Array<Record<string, unknown>>
    };
    providerName = "Local deterministic planner";
    modelName = "local-storyboard-v1";
  }

  const baseId = Date.now();
  type DraftScene = ProducedScene & { preferredMedia: "image" | "video"; imagePrompt?: string };

  // Defensive coercion layer (inspired by template-registry pipelines):
  // LLM planner output is unreliable, so common template aliases map to our
  // canonical diagram types and every repair is counted for the warning.
  const DIAGRAM_ALIASES: Record<string, string> = {
    bullet_list: "cards", figure_display: "cards", list: "cards", flashcard_list: "cards",
    donut_chart: "chart", bar_chart: "chart", line_chart: "chart", pie_chart: "chart", big_number: "chart",
    comparison_split: "comparison", data_table: "table", heatmap: "matrix",
    flow: "flowchart", process: "flowchart", timeline_map: "timeline", venn_diagram: "venn", mindmap: "concept-map"
  };
  let repairCount = 0;
  // Single source for motion-style media motion, reused when media matching
  // later turns a text/title scene into an image/video scene.
  const mediaMotionForIndex = (index: number): NonNullable<ProducedScene["mediaMotion"]> => {
    const motionStyle = options.motionStyle || "dynamic";
    return motionStyle === "calm" ? "none" : index === 0 ? "float" : motionStyle === "bold" ? (index % 2 === 0 ? "pan-left" : "zoom-in") : "zoom-in";
  };
  const toDraftScenes = (list: Array<Record<string, unknown>>): DraftScene[] => list.slice(0, 48).map((raw, idx) => {
    const rawKind = String(raw.kind || "image") as ProducedSceneKind;
    const kind: ProducedSceneKind = ALLOWED_KINDS.has(rawKind) ? rawKind : (repairCount++, "image");
    const rawLayout = String(raw.layout || "") as ProducedSceneLayout;
    const layout: ProducedSceneLayout = ALLOWED_LAYOUTS.has(rawLayout)
      ? rawLayout
      : (raw.layout ? repairCount++ : 0, idx === 0 ? "hero-title" : kind === "diagram" ? "diagram-visual" : "split-media");
    const rawDiagramInput = String(raw.diagramType || "").trim().toLowerCase();
    const rawDiagram = rawDiagramInput.replace(/[\s-]+/g, "_");
    // Canonical names are hyphenated (concept-map) while alias keys are
    // underscored (bullet_list): resolve aliases first, then restore the
    // hyphen form so prompt-conformant "concept-map" output survives.
    const canonicalDiagram = DIAGRAM_ALIASES[rawDiagram] || rawDiagram.replace(/_/g, "-");
    if (canonicalDiagram !== rawDiagramInput && rawDiagram) repairCount += 1;
    const diagramType = ["flowchart", "comparison", "timeline", "cards", "concept-map", "table", "chart", "hierarchy", "venn", "matrix", "quiz", "vocabulary", "pyramid", "steps", "waveform"].includes(canonicalDiagram)
      ? (canonicalDiagram as ProducedScene["diagramType"])
      : (rawDiagram ? repairCount++ : undefined, undefined);
    const bg = ALLOWED_BACKGROUNDS.has(String(raw.background)) ? (String(raw.background) as ProducedScene["background"]) : (raw.background ? repairCount++ : 0, "navy" as ProducedScene["background"]);
    const tr = ALLOWED_TRANSITIONS.has(String(raw.transition) as ProducedTransition)
      ? (String(raw.transition) as ProducedTransition)
      : (raw.transition ? repairCount++ : 0, "fade" as ProducedTransition);
    const motionStyle = options.motionStyle || "dynamic";
    const styledTransition: ProducedTransition = motionStyle === "calm" ? "fade" : motionStyle === "bold" ? (tr === "fade" ? "zoom" : tr) : tr;
    const styledMediaMotion: ProducedScene["mediaMotion"] = kind === "image" || kind === "video"
      ? mediaMotionForIndex(idx)
      : undefined;
    const description = String(raw.description || raw.visualText || "").trim().slice(0, 1800);
    const visualText = String(raw.visualText || raw.title || "").trim().slice(0, 220);
    // Renderer capacity: most diagrams show the first 4 bullets, while
    // table/chart renderers show up to 6 — cap per type so AI output is
    // never silently truncated below what the render can display.
    const bulletCap = diagramType === "table" || diagramType === "chart" || diagramType === "quiz" || diagramType === "vocabulary" ? 6 : 4;
    const bullets = Array.isArray(raw.bullets)
      ? raw.bullets.map((b) => String(b).trim()).filter(Boolean).slice(0, bulletCap)
      : undefined;
    const accentColor = typeof raw.accentColor === "string" && /^#[0-9a-f]{6}$/i.test(raw.accentColor) ? raw.accentColor : undefined;
    const captionStyle = ALLOWED_CAPTION_STYLES.has(String(raw.captionStyle) as NonNullable<ProducedScene["captionStyle"]>)
      ? (String(raw.captionStyle) as NonNullable<ProducedScene["captionStyle"]>)
      : "big" as const;
    const mediaFilter = ALLOWED_MEDIA_FILTERS.has(String(raw.mediaFilter) as NonNullable<ProducedScene["mediaFilter"]>)
      ? (String(raw.mediaFilter) as NonNullable<ProducedScene["mediaFilter"]>)
      : undefined;
    const terms = Array.isArray(raw.terms)
      ? raw.terms.slice(0, 6)
          .map((t: any) => (typeof t === "string"
            ? { term: t.trim().slice(0, 60) }
            : {
                term: String(t?.term || "").trim().slice(0, 60),
                ...(t?.meaning ? { meaning: String(t.meaning).trim().slice(0, 160) } : {}),
                ...(typeof t?.imageUrl === "string" && t.imageUrl ? { imageUrl: t.imageUrl.slice(0, 2000) } : {}),
                ...(typeof t?.imageTitle === "string" && t.imageTitle.trim() ? { imageTitle: t.imageTitle.trim().slice(0, 300) } : {})
              }))
          .filter((t: { term: string }) => t.term)
      : undefined;
    const title = String(raw.title || `Scene ${idx + 1}`).trim().slice(0, 100);
    const mediaQuery = String(raw.mediaQuery || title).trim().slice(0, 100);
    const imagePrompt = typeof raw.imagePrompt === "string" ? raw.imagePrompt.trim().slice(0, 800) : undefined;
    const preferredMedia: "image" | "video" = raw.preferredMedia === "video" || kind === "video" ? "video" : "image";
    const narrationWordCount = countNarrationWords(description);
    const explicitCues = normalizeVisualCues(raw.visualCues, narrationWordCount);
    const visualCues = explicitCues.length
      ? explicitCues
      : normalizeVisualCues(
          buildAutoCues({
            narration: description,
            title,
            bullets: bullets ?? [],
            terms: terms?.length ? terms : undefined,
            diagramType
          }),
          narrationWordCount
        );

    return {
      id: baseId + idx,
      title,
      duration: formatDuration(estimateReadingSeconds(description || visualText)),
      kind,
      layout,
      ...(diagramType ? { diagramType } : {}),
      ...(terms?.length ? { terms } : {}),
      visualText,
      ...(bullets?.length ? { bullets } : {}),
      ...(visualCues.length ? { visualCues } : {}),
      description,
      background: bg,
      transition: styledTransition,
      ...(accentColor ? { accentColor } : {}),
      mediaQuery,
      mediaMotion: styledMediaMotion,
      captionStyle,
      ...(mediaFilter ? { mediaFilter } : {}),
      preferredMedia,
      imagePrompt
    };
  }).filter((s) => s.visualText.length > 0 && s.description.length > 0);

  let draftScenes: DraftScene[] = toDraftScenes(parsed.scenes ?? []);

  if (draftScenes.length < 2) {
    const fallbackText = lectureText || (prompt.length >= 250 ? prompt : "");
    if (!fallbackText) throw new Error("Generated scenes were empty after validation.");
    warnings.push("AI directing produced too few usable scenes after validation; scenes were planned with the local deterministic planner from the source sentences instead (media matching and free neural voiceover still apply).");
    const local = buildLocalStoryboard(fallbackText, { targetScenes: requestedCount });
    parsed = {
      projectName: local.projectName,
      summary: local.summary,
      scenes: local.scenes as unknown as Array<Record<string, unknown>>
    };
    providerName = "Local deterministic planner";
    modelName = "local-storyboard-v1";
    draftScenes = toDraftScenes(parsed.scenes ?? []);
    if (draftScenes.length < 2) throw new Error("Generated scenes were empty after validation.");
  }

  // Coverage completion: an AI script can silently compress or truncate a
  // lecture (fewer scenes than requested, final sections missing). Audit
  // source-sentence coverage and plan any uncovered sentences locally so a
  // "complete" video never quietly drops part of the lecture. Judgement uses
  // each sentence's RARE words (low document frequency): generic science
  // vocabulary appearing in other scenes must not mark a unique sentence
  // (e.g. the drought/stomata one) as covered.
  let coverageInfo: { sentencesTotal: number; sentencesUncovered: number; supplementedScenes: number; uncoveredSentences?: string[] } | undefined;
  const lectureSentences = lectureText
    ? (lectureText.match(/[^.!?؟؛。\n]+[.!?؟؛。]?/g) ?? [])
      .map((s) => s.replace(/\s+/g, " ").trim())
      .filter((s) => s.split(/\s+/).filter(Boolean).length >= 3)
    : [];
  if (lectureText && providerName === "Local deterministic planner") {
    coverageInfo = { sentencesTotal: lectureSentences.length, sentencesUncovered: 0, supplementedScenes: 0, uncoveredSentences: [] };
  }
  if (lectureText && providerName !== "Local deterministic planner") {
    const coverageStopWords = new Set([
      "the", "and", "that", "with", "from", "this", "which", "where", "when", "while", "about", "after", "before", "because", "through", "between", "other", "more", "most", "some", "such", "only", "also", "very", "just", "into", "over", "under", "than", "then", "them", "they", "their", "there", "these", "those", "have", "has", "had", "been", "being", "will", "would", "could", "should",
      "في", "من", "إلى", "على", "أن", "إن", "ما", "لا", "لم", "لن", "هو", "هي", "كان", "يكون", "هذا", "هذه", "ذلك", "التي", "الذي", "مع", "عند", "بعد", "قبل", "عن", "بين", "غير", "أو", "ثم"
    ]);
    const sentenceWords = lectureSentences.map((sentence) =>
      [...new Set((sentence.toLowerCase().match(/[\p{L}\p{N}-]+/gu) ?? []).filter((w) => w.length >= 5 && !coverageStopWords.has(w)))]);
    const documentFrequency = new Map<string, number>();
    for (const words of sentenceWords) for (const word of words) documentFrequency.set(word, (documentFrequency.get(word) || 0) + 1);
    const haystack = draftScenes
      .map((s) => `${s.title} ${s.visualText} ${s.description} ${(s.bullets || []).join(" ")}`)
      .join(" ")
      .toLowerCase();
    const wordPresent = (w: string) =>
      haystack.includes(w) || haystack.includes(`${w}s`) || (w.endsWith("s") && haystack.includes(w.slice(0, -1)));
    const uncoveredIndexes: number[] = [];
    const seenUncoveredSentences = new Set<string>();
    sentenceWords.forEach((words, sentenceIndex) => {
      if (words.length < 3) return;
      // A sentence repeated verbatim in the source (merged lectures often
      // repeat sections) must be supplemented once, not once per copy.
      const sentenceKey = (lectureSentences[sentenceIndex] || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
      if (sentenceKey && seenUncoveredSentences.has(sentenceKey)) return;
      const keyWords = words.filter((w) => (documentFrequency.get(w) || 0) <= 2);
      const uncovered = keyWords.length >= 2
        ? keyWords.filter(wordPresent).length < Math.ceil(keyWords.length * 0.4)
        : words.filter(wordPresent).length < Math.max(3, Math.ceil(words.length * 0.5));
      if (uncovered) {
        uncoveredIndexes.push(sentenceIndex);
        if (sentenceKey) seenUncoveredSentences.add(sentenceKey);
      }
    });
    coverageInfo = {
      sentencesTotal: lectureSentences.length,
      sentencesUncovered: uncoveredIndexes.length,
      supplementedScenes: 0,
      uncoveredSentences: uncoveredIndexes.slice(0, 12).map((i) => lectureSentences[i].slice(0, 220))
    };
    if (uncoveredIndexes.length >= 1 && draftScenes.length < 48) {
      // Group uncovered sentences into contiguous runs (source order kept
      // within the supplement block appended below).
      const runs: number[][] = [];
      for (const idx of uncoveredIndexes) {
        const lastRun = runs[runs.length - 1];
        if (lastRun && idx - lastRun[lastRun.length - 1] <= 2) lastRun.push(idx);
        else runs.push([idx]);
      }
      let inserted = 0;
      const supplements: DraftScene[] = [];
      for (const run of runs) {
        if (draftScenes.length + supplements.length >= 48) break;
        const runText = run.map((i) => lectureSentences[i]).join(" ");
        const local = buildLocalStoryboard(runText, {
          targetScenes: Math.min(12, Math.max(1, Math.ceil(run.length / 3)))
        });
        const extra = toDraftScenes(local.scenes as unknown as Array<Record<string, unknown>>)
          .slice(0, 48 - draftScenes.length - supplements.length);
        for (const scene of extra) {
          scene.sourceRef = runText.slice(0, 600);
          // Completion scenes are verbatim source text: their planner
          // mediaQuery is built from title words ("classified" -> detective
          // stock) and rarely serves the idea. Keep programmatic visuals.
          scene.mediaQuery = undefined;
          if (scene.layout === "hero-title") scene.layout = scene.kind === "diagram" ? "diagram-visual" : "split-media";
          // Verbatim prose passages are narration, not flowcharts: when the
          // planner typed long source sentences as diagram bullets, present
          // them as a normal text scene instead.
          const bulletWordCounts = (scene.bullets || []).map((b) => b.split(/\s+/).filter(Boolean).length);
          const longestBullet = Math.max(0, ...bulletWordCounts);
          const avgBulletWords = bulletWordCounts.length
            ? bulletWordCounts.reduce((a, b) => a + b, 0) / bulletWordCounts.length
            : 0;
          if (scene.kind === "diagram" && (longestBullet > 10 || avgBulletWords > 7)) {
            scene.kind = "text";
            scene.layout = "split-media";
            delete scene.diagramType;
          }
        }
        supplements.push(...extra);
      }
      if (supplements.length) {
        // Keep the AI narrative's own order intact: supplements (in source
        // order) go after it, just before a closing recap when one exists.
        // Interleaving them mid-flow taught topics before their explanation
        // and stranded the summary before the main content.
        const hasRecapTail = draftScenes[draftScenes.length - 1]?.layout === "recap-checklist";
        const insertAt = hasRecapTail ? draftScenes.length - 1 : draftScenes.length;
        draftScenes.splice(insertAt, 0, ...supplements);
        inserted = supplements.length;
      }
      if (inserted > 0) {
        coverageInfo.supplementedScenes = inserted;
        warnings.push(`Coverage completion: ${uncoveredIndexes.length} source sentence(s) were not covered by the AI script, so ${inserted} additional scene(s) were planned directly from those sentences to avoid dropping lecture content.`);
      }
    }
  }

  draftScenes.forEach((scene, index) => { scene.id = baseId + index; });
  if (repairCount > 0) {
    warnings.push(`${repairCount} scene field(s) from the AI plan were repaired automatically (unknown kind/layout/background/diagram values mapped to safe defaults or canonical template aliases).`);
  }

  // Link every scene to its source sentence(s) so coverage is reviewable in
  // the editor (which lecture lines does this scene teach?). Supplements
  // already carry their exact run; AI/local scenes get the source sentence
  // with the strongest content-word overlap.
  if (lectureText) {
    const allSentences = (lectureText.match(/[^.!?؟؛。\n]+[.!?؟؛。]?/g) ?? [])
      .map((s) => s.replace(/\s+/g, " ").trim())
      .filter((s) => s.split(/\s+/).filter(Boolean).length >= 3);
    const sentenceWordSets = allSentences.map((sentence) =>
      new Set((sentence.toLowerCase().match(/[\p{L}\p{N}-]+/gu) ?? []).filter((w) => w.length >= 5)));
    for (const scene of draftScenes) {
      if (scene.sourceRef) continue;
      const haystack = `${scene.title} ${scene.visualText} ${scene.description} ${(scene.bullets || []).join(" ")}`.toLowerCase();
      let bestIndex = -1;
      let bestScore = 0;
      sentenceWordSets.forEach((words, sentenceIndex) => {
        let score = 0;
        words.forEach((w) => { if (haystack.includes(w)) score += 1; });
        if (score > bestScore) { bestScore = score; bestIndex = sentenceIndex; }
      });
      if (bestIndex >= 0 && bestScore > 0) scene.sourceRef = allSentences[bestIndex].slice(0, 400);
    }
  }

  const autoMedia = options.autoMedia !== false;
  const useAiImages = options.useAiImages !== false && isCloudflareImageConfigured();
  if (options.useAiImages === true && !isCloudflareImageConfigured()) {
    warnings.push("Cloudflare Workers AI is not configured; using free stock media instead.");
  }

  // Deadlines are anchored to production start but extend when the AI phase
  // legitimately consumed the early budget (provider retries/timeouts), so
  // media matching is not starved to zero on slow-but-successful runs.
  const mediaDeadline = Math.min(produceStartedAt + 105_000, Math.max(produceStartedAt + 85_000, Date.now() + 40_000));
  let mediaDeadlineWarned = false;
  if (autoMedia || useAiImages) {
    const usedUrls = new Set<string>();
    await runPool(draftScenes, 4, async (scene, index) => {
      try {
        if (Date.now() > mediaDeadline) {
          if (!mediaDeadlineWarned) { mediaDeadlineWarned = true; warnings.push("Media matching stopped at the time budget; remaining scenes keep their programmatic visuals."); }
          return;
        }
        const generateAiImage = async (promptOverride?: string) => {
          const prompt = (promptOverride || scene.imagePrompt || "").trim();
          if (!prompt) return;
          const generated = await generateCloudflareImage(prompt);
          scene.kind = "image";
          // The draft-time motion was computed for the original kind; a
          // scene that only becomes media now still needs the styled motion
          // (otherwise the renderer default zoom-in overrides calm/bold).
          if (!scene.mediaMotion) scene.mediaMotion = mediaMotionForIndex(index);
          scene.generatedImageId = generated.imageId;
          scene.assetUrl = `/api/media/generated/${generated.imageId}`;
          scene.assetName = `${scene.title} (AI)`;
          scene.assetProvider = "Cloudflare Workers AI";
        };

        // Diagram scenes are programmatic visuals: never replace them with a
        // stock photo. An AI illustration is generated only when explicitly
        // enabled, exactly as before.
        if (scene.kind === "diagram") {
          // Vocabulary cards: fetch a small stock picture per term that
          // lacks one (Arabic terms search via the scene's English query).
          if (scene.diagramType === "vocabulary" && Array.isArray(scene.terms) && autoMedia) {
            for (const term of scene.terms) {
              if (term.imageUrl) continue;
              const termQuery = /[\u0600-\u06FF]/.test(term.term) ? (scene.mediaQuery || term.term) : term.term;
              const m = await findBestStockMedia({ query: termQuery, preferredKind: "image", usedUrls });
              if (m) {
                term.imageUrl = m.mediaUrl;
                term.imageTitle = m.title;
              }
              if (!term.imageUrl && useAiImages) {
                try {
                  const gen = await generateCloudflareImage(term.term);
                  term.imageUrl = `/api/media/generated/${gen.imageId}`;
                } catch { /* keep the letter tile fallback */ }
              }
            }
          }
          if (useAiImages && scene.imagePrompt && scene.preferredMedia !== "video") {
            await generateAiImage();
          }
          return;
        }

        // Per-scene suitability (owner rule: no fixed priority — the best
        // source for THIS scene's meaning wins):
        //  1) fitting free stock (motion scenes want real footage),
        //  2) generated visual (video clip for motion scenes, AI image
        //     otherwise) when stock is absent/unfitting,
        //  3) non-fitting-kind stock as last media fallback.
        let matched = null;
        if (autoMedia && scene.mediaQuery) {
          matched = await findBestStockMedia({
            query: scene.mediaQuery,
            preferredKind: scene.preferredMedia,
            usedUrls
          });
        }
        const attachMatched = async () => {
          if (!matched) return false;
          scene.kind = matched.kind;
          if (!scene.mediaMotion) scene.mediaMotion = mediaMotionForIndex(index);
          if (!(scene.layout === "hero-title" || scene.layout === "diagram-visual" || scene.layout === "recap-checklist")) {
            scene.layout = "split-media";
          }
          scene.assetName = matched.title;
          scene.assetUrl = matched.mediaUrl;
          scene.assetSourceUrl = matched.sourceUrl;
          scene.assetProvider = matched.provider;
          scene.assetLicense = matched.license;
          scene.assetLicenseUrl = matched.licenseUrl;
          scene.assetAuthor = matched.author;
          if (scene.mediaFocusX === undefined && scene.mediaFocusY === undefined) {
            const focusUrl = matched.kind === "video" ? (matched.thumbnailUrl || matched.mediaUrl) : matched.mediaUrl;
            const focus = focusUrl ? await imageFocusFromUrl(focusUrl).catch(() => null) : null;
            if (focus) {
              scene.mediaFocusX = focus.x;
              scene.mediaFocusY = focus.y;
            }
          }
          return true;
        };
        if (matched && (scene.preferredMedia !== "video" || matched.kind === "video")) {
          if (await attachMatched()) return;
        }
        // Moving stock exhausted: for video-preferred scenes, an optional
        // text-to-video clip (env-gated) beats a still AI image.
        if (scene.preferredMedia === "video" && isVideoGenConfigured()) {
          const clip = await generateSceneVideoClip(scene.imagePrompt || scene.mediaQuery || scene.title);
          if (clip) {
            scene.kind = "video";
            if (!scene.mediaMotion) scene.mediaMotion = mediaMotionForIndex(index);
            if (!(scene.layout === "hero-title" || scene.layout === "diagram-visual" || scene.layout === "recap-checklist")) {
              scene.layout = "split-media";
            }
            scene.assetName = "AI generated video clip";
            scene.assetUrl = clip.url;
            return;
          }
        }
        if (useAiImages && scene.preferredMedia !== "video") {
          const aiPrompt = scene.imagePrompt || `${scene.title}. ${scene.visualText}`.trim();
          if (aiPrompt) {
            try {
              await generateAiImage(aiPrompt);
              if (scene.assetUrl) {
                if (!(scene.layout === "hero-title" || scene.layout === "diagram-visual" || scene.layout === "recap-checklist")) scene.layout = "split-media";
                return;
              }
            } catch { /* fall through to last-resort stock */ }
          }
        }
        await attachMatched();
      } catch (err) {
        warnings.push(`Media matching skipped for "${scene.title}": ${err instanceof Error ? err.message : "unavailable"}`);
      }
    });
  }

  const autoVoice = options.autoVoice !== false;
  const voiceDeadline = Math.min(produceStartedAt + 112_000, Math.max(produceStartedAt + 105_000, Date.now() + 35_000));
  let voiceBudgetSkipped = 0;
  if (autoVoice) {
    let ttsFailures = 0;
    let firstTtsError = "";
    let embeddedAudioChars = 0;
    let fileUrlScenes = 0;
    const fallbackVoicesUsed = new Set<string>();
    if (options.twoHostDialogue) {
      const pair = dialogueVoicePair(languageHint);
      draftScenes.forEach((scene, i) => { scene.narrationVoice = pair[i % 2]; });
    }
    await runPool(draftScenes, 2, async (scene) => {
      try {
        if (Date.now() > voiceDeadline) { voiceBudgetSkipped += 1; return; }
        const tts = await synthesizeSpeech({
          text: scene.description,
          voice: scene.narrationVoice || options.voice || "auto",
          rate: options.rate || "+0%",
          ...(options.pitch ? { pitch: options.pitch } : {})
        });
        const stored = await saveTtsAudio(tts.audio, {
          voice: tts.voice,
          durationSeconds: tts.durationSeconds,
          captions: tts.captions,
          mimeType: tts.mimeType,
          engine: tts.engine,
          requestedVoice: scene.narrationVoice || options.voice || "auto"
        });
        scene.ttsAudioId = stored.id;
        const dataUrl = `data:${tts.mimeType};base64,${tts.audio.toString("base64")}`;
        if (embeddedAudioChars + dataUrl.length <= 2_000_000) { embeddedAudioChars += dataUrl.length; scene.ttsAudioUrl = dataUrl; }
        else { scene.ttsAudioUrl = `/api/video/tts/${stored.id}`; fileUrlScenes += 1; }
        scene.ttsVoice = stored.voice;
        if (stored.voice.startsWith("google-translate:")) fallbackVoicesUsed.add(stored.voice);
        scene.audioDurationSec = stored.durationSeconds;
        scene.captions = stored.captions;
        scene.captionKaraoke = true;
        // Exact sync with spoken duration (TTS audio already includes natural 0.3s breathing padding).
        scene.duration = formatDuration(Math.ceil(stored.durationSeconds));
      } catch (err) {
        ttsFailures += 1;
        if (!firstTtsError) firstTtsError = err instanceof Error ? err.message : "error";
      }
    });
    if (ttsFailures > 0) {
      warnings.push(`Automatic voice synthesis failed for ${ttsFailures} of ${draftScenes.length} scenes (${firstTtsError}); estimated timings were kept.`);
    }
    if (voiceBudgetSkipped > 0) {
      warnings.push(`Voice generation stopped at the time budget for ${voiceBudgetSkipped} of ${draftScenes.length} scenes; use "Voice all scenes" in the editor to finish them.`);
    }
    if (fileUrlScenes > 0) {
      warnings.push(`${fileUrlScenes} scene(s) reference server-side narration files that expire quickly and may not load outside this session. Import the project into the editor promptly (it regenerates missing voice automatically), or set BLOB_READ_WRITE_TOKEN for persistent narration storage.`);
    }
    if (fallbackVoicesUsed.size > 0) {
      warnings.push(`Narration uses fallback voice(s) (${[...fallbackVoicesUsed].join(", ")}) because the neural voices could not be reached from this server (Edge Neural blocked / Orpheus terms pending). The editor labels the actual voice per scene; accept Groq Orpheus terms or generate voice on a local host for neural voices.`);
    }
  }

  const cleanScenes: ProducedScene[] = draftScenes.map(({ preferredMedia: _pm, imagePrompt: _ip, ...rest }) => rest);
  const totalSeconds = cleanScenes.reduce((sum, s) => {
    const [m, sec] = s.duration.split(":").map(Number);
    return sum + m * 60 + sec;
  }, 0);

  // The AI summary often states its own intended scene count ("10-scene
  // video") even when fewer scenes survived; reconcile it with reality.
  const actualSceneCount = cleanScenes.length;
  let summary = String(parsed.summary || "").trim().slice(0, 500);
  if (summary) {
    summary = summary
      .replace(/\b\d{1,3}\s*[-‐-―]\s*scene\b/gi, `${actualSceneCount}-scene`)
      .replace(/\b\d{1,3}\s+scenes\b/gi, `${actualSceneCount} scenes`)
      .replace(/\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)[-‐-― ]scenes?\b/gi, `${actualSceneCount}-scene`);
  } else {
    summary = languageHint === "Arabic"
      ? `فيديو تعليمي من ${actualSceneCount} مشاهد.`
      : `A ${actualSceneCount}-scene educational video.`;
  }

  return {
    projectName: String(parsed.projectName || "AI Lecture Video").trim().slice(0, 140),
    summary,
    scenes: cleanScenes,
    provider: providerName,
    model: modelName,
    totalSeconds,
    warnings,
    language: languageHint === "Arabic" ? "ar" : "en",
    rtl: languageHint === "Arabic",
    ...(coverageInfo ? { coverage: coverageInfo } : {})
  };
}
