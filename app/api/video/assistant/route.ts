import { NextRequest, NextResponse } from "next/server";
import { allowAiRequest, clientIp } from "@/lib/ai-rate-limit";
import { generateWithFallback } from "@/lib/ai-provider";
import { countNarrationWords, normalizeVisualCues } from "@/lib/visual-cues";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 90;

const ALLOWED_KINDS = new Set(["title", "text", "diagram", "image", "video", "audio", "caption"]);
const ALLOWED_DIAGRAM_TYPES = new Set(["flowchart", "comparison", "timeline", "cards", "concept-map", "table", "chart", "hierarchy", "venn", "matrix", "quiz", "vocabulary", "pyramid", "steps", "waveform"]);
const ALLOWED_BACKGROUNDS = new Set(["navy", "blue", "light", "dark", "paper", "teal", "purple", "board"]);
const ALLOWED_TRANSITIONS = new Set(["fade", "slide", "zoom", "wipe", "flip", "push", "none"]);
const ALLOWED_MEDIA_MOTIONS = new Set(["none", "zoom-in", "zoom-out", "pan-left", "pan-right", "float"]);
const ALLOWED_CAPTION_STYLES = new Set(["pill", "big", "tiktok"]);
const ALLOWED_MEDIA_FILTERS = new Set(["none", "vivid", "cinematic", "noir", "warm", "cool", "mono"]);

export async function POST(request: NextRequest) {
  try {
    if (!allowAiRequest(`assistant:${clientIp(request)}`, 20)) return NextResponse.json({ error: "Assistant limit reached for this connection. Please wait a minute and try again." }, { status: 429 });
    const body = await request.json();
    const instruction = typeof body?.instruction === "string" ? body.instruction.trim() : "";
    const scenes = Array.isArray(body?.scenes) ? body.scenes : [];
    const selectedSceneId = body?.selectedSceneId;
    const projectName = typeof body?.projectName === "string" ? body.projectName : "Lecture Project";

    if (instruction.length < 3 || instruction.length > 2000) {
      return NextResponse.json({ error: "Write a clear instruction (3 to 2,000 characters)." }, { status: 400 });
    }
    if (!scenes.length || scenes.length > 80) {
      return NextResponse.json({ error: "Provide between 1 and 80 scenes for assistant review." }, { status: 400 });
    }

    const compactScenes = scenes.map((s: any, idx: number) => ({
      index: idx + 1,
      id: s.id,
      title: String(s.title || ""),
      kind: String(s.kind || "text"),
      diagramType: s.diagramType,
      duration: String(s.duration || "00:15"),
      visualText: String(s.visualText || ""),
      description: String(s.description || ""),
      background: String(s.background || "navy"),
      transition: String(s.transition || "fade"),
      accentColor: typeof s.accentColor === "string" ? s.accentColor : undefined,
      mediaMotion: typeof s.mediaMotion === "string" ? s.mediaMotion : undefined,
      captionStyle: typeof s.captionStyle === "string" ? s.captionStyle : undefined,
      mediaFilter: typeof s.mediaFilter === "string" ? s.mediaFilter : undefined,
      visualCues: Array.isArray(s.visualCues) ? s.visualCues : undefined,
      hasMedia: Boolean(s.assetUrl),
      hasVoice: Boolean(s.ttsAudioUrl || s.ttsAudioId)
    }));

    const result = await generateWithFallback({
      temperature: 0.25,
      json: true,
      system:
        "You are an intelligent educational video co-pilot inside Lecture-to-Lesson Studio. " +
        "The user will ask you to refine a selected scene or the whole project (e.g., clarify, shorten on-screen text, add a diagram, split a scene into two, add an example, improve transitions, or review flow). " +
        "Respond in the same language as the user's instruction. " +
        "Return ONLY valid JSON with: " +
        "explanation (clear summary of what you recommend changing), " +
        "scope ('scene' if only modifying/splitting the selected scene, or 'project' if reordering/improving multiple scenes), " +
        "proposedScenes (array of the COMPLETE updated scene list preserving existing IDs where unchanged, and assigning new unique numeric IDs if splitting/adding scenes). " +
        "Preserve existing media/audio properties (do not drop scenes unnecessarily). Preserve or update visualCues (word-timed cues: {type: highlight|arrow|zoom|fade_in|underline, target, startWord, endWord}) so they match the updated description words. Each scene object must have: id, title, kind (title|text|diagram|image|video|audio|caption), diagramType (optional: flowchart|comparison|timeline|cards|concept-map|table|chart|hierarchy|venn|matrix|quiz|vocabulary|pyramid|steps|waveform), duration (mm:ss), visualText, description, background (navy|blue|light|dark|paper|teal|purple|board), transition (fade|slide|zoom|wipe|flip|push|none), and preserve accentColor (hex like #dc2626) and mediaMotion (none|zoom-in|zoom-out|pan-left|pan-right|float) when present in the current scenes. You may also set captionStyle (pill|big|tiktok) and mediaFilter (none|vivid|cinematic|noir|warm|cool|mono) on media scenes when the instruction asks for a different look; otherwise preserve the current values.",
      user:
        `Project: ${projectName}\nSelected scene ID: ${String(selectedSceneId ?? "")}\nUser instruction: ${instruction}\n\nCurrent scenes:\n${JSON.stringify(compactScenes)}`
    });

    const cleaned = result.text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
    const parsed = JSON.parse(cleaned) as {
      explanation?: string;
      scope?: string;
      proposedScenes?: Array<Record<string, any>>;
    };

    if (!Array.isArray(parsed.proposedScenes) || parsed.proposedScenes.length === 0) {
      throw new Error("The assistant did not return proposed scenes.");
    }

    const existingById = new Map<number, any>(scenes.map((s: any) => [Number(s.id), s]));
    const usedIds = new Set<number>();
    let nextNewId = Math.max(Date.now(), ...scenes.map((s: any) => Number(s.id) || 0)) + 1;

    const mergedScenes = parsed.proposedScenes.slice(0, 80).map((item: any, idx: number) => {
      const candidateId = Number(item?.id);
      const orig = Number.isSafeInteger(candidateId) ? existingById.get(candidateId) : undefined;
      let id = Number.isSafeInteger(candidateId) && !usedIds.has(candidateId) ? candidateId : nextNewId++;
      usedIds.add(id);

      const kind = ALLOWED_KINDS.has(String(item?.kind)) ? String(item.kind) : (orig?.kind ?? "text");
      const diagramType = ALLOWED_DIAGRAM_TYPES.has(String(item?.diagramType))
        ? String(item.diagramType)
        : orig?.diagramType;
      const background = ALLOWED_BACKGROUNDS.has(String(item?.background))
        ? String(item.background)
        : (orig?.background ?? "navy");
      const transition = ALLOWED_TRANSITIONS.has(String(item?.transition))
        ? String(item.transition)
        : (orig?.transition ?? "fade");
      const duration = typeof item?.duration === "string" && /^\d{1,4}:\d{2}$/.test(item.duration)
        ? item.duration
        : (orig?.duration ?? "00:15");
      const accentColor = typeof item?.accentColor === "string" && /^#[0-9a-f]{6}$/i.test(item.accentColor)
        ? item.accentColor
        : (typeof orig?.accentColor === "string" && /^#[0-9a-f]{6}$/i.test(orig.accentColor) ? orig.accentColor : undefined);
      const mediaMotion = ALLOWED_MEDIA_MOTIONS.has(String(item?.mediaMotion))
        ? String(item.mediaMotion)
        : (ALLOWED_MEDIA_MOTIONS.has(String(orig?.mediaMotion)) ? String(orig.mediaMotion) : undefined);
      const captionStyle = ALLOWED_CAPTION_STYLES.has(String(item?.captionStyle))
        ? String(item.captionStyle)
        : (ALLOWED_CAPTION_STYLES.has(String(orig?.captionStyle)) ? String(orig.captionStyle) : undefined);
      const mediaFilter = ALLOWED_MEDIA_FILTERS.has(String(item?.mediaFilter))
        ? String(item.mediaFilter)
        : (ALLOWED_MEDIA_FILTERS.has(String(orig?.mediaFilter)) ? String(orig.mediaFilter) : undefined);

      const terms = Array.isArray(item?.terms)
        ? item.terms.slice(0, 6).map((t: any) => ({ term: String(typeof t === "string" ? t : t?.term || "").trim().slice(0, 80), ...(t?.meaning ? { meaning: String(t.meaning).trim().slice(0, 200) } : {}), ...(typeof t?.imageUrl === "string" && t.imageUrl ? { imageUrl: t.imageUrl.slice(0, 2000) } : {}) })).filter((t: any) => t.term)
        : (Array.isArray(orig?.terms) ? orig.terms : undefined);
      const updatedDescription = String(item?.description ?? orig?.description ?? "");
      const cueWordCount = countNarrationWords(updatedDescription);
      const visualCues = Array.isArray(item?.visualCues)
        ? normalizeVisualCues(item.visualCues, cueWordCount)
        : (Array.isArray(orig?.visualCues) ? normalizeVisualCues(orig.visualCues, cueWordCount) : undefined);

      return {
        ...(orig ?? {}),
        ...(terms?.length ? { terms } : {}),
        ...(visualCues?.length ? { visualCues } : {}),
        id,
        title: String(item?.title || orig?.title || `Scene ${idx + 1}`).slice(0, 200),
        kind,
        ...(diagramType ? { diagramType } : {}),
        duration,
        visualText: String(item?.visualText ?? orig?.visualText ?? "").slice(0, 1500),
        description: updatedDescription.slice(0, 4000),
        background,
        transition,
        ...(accentColor ? { accentColor } : {}),
        ...(mediaMotion ? { mediaMotion } : {}),
        ...(captionStyle ? { captionStyle } : {}),
        ...(mediaFilter ? { mediaFilter } : {})
      };
    });

    return NextResponse.json({
      explanation: String(parsed.explanation || "Proposed scene updates are ready for your review."),
      scope: parsed.scope === "project" ? "project" : "scene",
      proposedScenes: mergedScenes,
      provider: result.provider,
      model: result.model
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Assistant request failed." },
      { status: 502 }
    );
  }
}
