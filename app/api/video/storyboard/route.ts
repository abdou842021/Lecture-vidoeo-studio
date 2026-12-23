import { NextRequest, NextResponse } from "next/server";
import { allowAiRequest, clientIp } from "@/lib/ai-rate-limit";
import { generateWithFallback, lectureProviderOrder } from "@/lib/ai-provider";
import { buildLocalStoryboard } from "@/lib/local-storyboard";

export const runtime = "nodejs";
export const maxDuration = 90;

const allowedKinds = new Set(["title", "text", "diagram", "image", "video", "caption"]);
const allowedDiagramTypes = new Set(["flowchart", "comparison", "timeline", "cards", "concept-map", "table", "chart", "hierarchy", "venn", "matrix", "quiz", "vocabulary", "pyramid", "steps", "waveform"]);
const allowedCaptionStyles = new Set(["pill", "big", "tiktok"]);
const allowedMediaFilters = new Set(["none", "vivid", "cinematic", "noir", "warm", "cool", "mono"]);

export async function POST(request: NextRequest) {
  try {
    if (!allowAiRequest(`storyboard:${clientIp(request)}`, 10)) return NextResponse.json({ error: "Storyboard limit reached for this connection. Please wait a minute and try again." }, { status: 429 });
    const body = await request.json();
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (text.length < 250) return NextResponse.json({ error: "The lecture text is too short to build a reliable storyboard." }, { status: 400 });
    if (text.length > 100000) return NextResponse.json({ error: "This storyboard request is limited to 100,000 characters. Split the lecture into sections." }, { status: 413 });

    const wordTotal = text.split(/\s+/).filter(Boolean).length;
    const targetScenes = Math.max(6, Math.min(24, Math.ceil(wordTotal / 220) || 6));

    // Resolve the output language from the source itself: "auto" must never
    // be passed to the model literally (that silently produced English
    // storyboards for Arabic lectures).
    const requestedLanguage = String(body.language || "auto").trim().toLowerCase();
    const detectArabic = (value: string) => {
      const arabic = (value.match(/[\u0600-\u06FF]/g) || []).length;
      const latin = (value.match(/[A-Za-z]/g) || []).length;
      return arabic >= 20 && arabic >= latin * 0.5;
    };
    const sourceIsArabic = requestedLanguage === "ar" || requestedLanguage === "arabic"
      ? true
      : requestedLanguage === "auto" || !requestedLanguage || requestedLanguage === "same"
        ? detectArabic(text)
        : false;
    const outputLanguage = requestedLanguage === "en" || requestedLanguage === "english"
      ? "English"
      : sourceIsArabic
        ? "Arabic"
        : requestedLanguage && requestedLanguage !== "auto" && requestedLanguage !== "same"
          ? String(body.language)
          : "the same language as the source lecture";
    const sentencesTotal = ((text.match(/[^.!?؟؛。\n]+[.!?؟؛。]?/g) ?? []) as string[])
      .map((s: string) => s.replace(/\s+/g, " ").trim())
      .filter((s: string) => s.split(/\s+/).filter(Boolean).length >= 3).length;
    const languageMeta = { language: sourceIsArabic ? "ar" : "en", rtl: sourceIsArabic, coverage: { sentencesTotal } };

    // Attach each planned scene to its best-matching source sentence so the
    // plan is reviewable against the lecture before any voice/render spend.
    const sourceSentences = (text.match(/[^.!?؟؛。\n]+[.!?؟؛。]?/g) ?? [])
      .map((s: string) => s.replace(/\s+/g, " ").trim())
      .filter((s: string) => s.split(/\s+/).filter(Boolean).length >= 3);
    const attachSourceRefs = <T extends { title: string; visualText: string; description: string }>(list: T[]): Array<T & { sourceRef?: string }> =>
      list.map((scene) => {
        const haystack = `${scene.title} ${scene.visualText} ${scene.description}`.toLowerCase();
        let best: string | undefined;
        let bestScore = 0;
        for (const sentence of sourceSentences) {
          const words = new Set<string>((sentence.toLowerCase().match(/[\p{L}\p{N}-]+/gu) ?? []).filter((w: string) => w.length >= 5));
          let score = 0;
          words.forEach((w) => { if (haystack.includes(w)) score += 1; });
          if (score > bestScore) { bestScore = score; best = sentence; }
        }
        return bestScore > 0 && best ? { ...scene, sourceRef: best.slice(0, 400) } : scene;
      });

    const localFallback = (message: string) => {
      const local = buildLocalStoryboard(text, { targetScenes });
      const localScenes = local.scenes.map((scene) => ({
        title: scene.title,
        duration: scene.duration,
        kind: scene.kind,
        ...(scene.diagramType ? { diagramType: scene.diagramType } : {}),
        ...(scene.bullets?.length ? { bullets: scene.bullets } : {}),
        ...(scene.terms?.length ? { terms: scene.terms } : {}),
        visualText: scene.visualText,
        description: scene.description,
        background: scene.background,
        transition: scene.transition
      })).filter((scene) => scene.description.trim() && scene.visualText.trim());
      if (localScenes.length < 3) throw new Error(message);
      return NextResponse.json({
        scenes: attachSourceRefs(localScenes),
        provider: "Local deterministic planner",
        model: "local-storyboard-v1",
        ...languageMeta,
        warnings: [`AI storyboard planning was unavailable (${message}); scenes were planned locally from the source sentences instead. Add or restore GROQ_API_KEY/GEMINI_API_KEY for AI-planned storyboards.`]
      });
    };

    let result: Awaited<ReturnType<typeof generateWithFallback>>;
    try {
      result = await generateWithFallback({
      temperature: 0.25,
      timeoutMs: 25_000,
      json: true,
      providerOrder: lectureProviderOrder(),
      system: "You are an expert educational video instructional designer. Convert the supplied lecture into a coherent, teachable storyboard. Preserve source facts and terminology; do not invent details. Explain concepts rather than merely copying paragraphs. Write EVERY title, visualText and description in " + outputLanguage + " — never translate the lecture into a different language. Return a JSON object with a scenes array of exactly " + targetScenes + " scenes covering the whole lecture (do not compress it into fewer scenes). Every scene must have: title (short), duration (mm:ss, 8 to 60 seconds), kind (one of title,text,diagram,image,video,caption), visualText (concise on-screen headline), description (clear explanatory narration notes grounded in the lecture), background (navy,blue,light,dark,paper,teal,purple,board), transition (fade,slide,zoom,wipe,flip,push,none), diagramType (optional for diagram scenes: flowchart,comparison,timeline,cards,concept-map,table,chart,hierarchy,venn,matrix,quiz,vocabulary,pyramid,steps,waveform), bullets (optional short on-screen points for diagram scenes), captionStyle (optional: pill,big,tiktok), mediaFilter (optional: none,vivid,cinematic,noir,warm,cool,mono). Begin with a learning question/objective, divide the lecture into logical concepts, include process/relationship diagrams where useful, and end with a recap. Keep each scene focused on one idea with one visual moment: reveal the key element exactly when the narration reaches it (cause before effect, steps in order, term before definition, result after the action).",
      user: "Create a storyboard from this lecture. Output language: " + outputLanguage + "\n\nLECTURE:\n" + text
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "AI provider unavailable";
      return localFallback(message);
    }
    const parsed = JSON.parse(result.text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
    if (!Array.isArray(parsed.scenes)) throw new Error("The AI response did not contain a scenes array.");
    const scenes = parsed.scenes.slice(0, 28).map((scene: any, index: number) => {
      const duration = typeof scene.duration === "string" && /^\d{1,2}:\d{2}$/.test(scene.duration) && Number(scene.duration.split(":")[1]) < 60 ? scene.duration : "00:18";
      const background = ["navy", "blue", "light", "dark", "paper", "teal", "purple", "board"].includes(scene.background) ? scene.background : "navy";
      const transition = ["fade", "slide", "zoom", "wipe", "flip", "push", "none"].includes(scene.transition) ? scene.transition : "fade";
      const kind = allowedKinds.has(scene.kind) ? scene.kind : "text";
      const diagramType = allowedDiagramTypes.has(String(scene.diagramType)) ? String(scene.diagramType) : undefined;
      const bullets = Array.isArray(scene.bullets) ? scene.bullets.map((b: unknown) => String(b).trim().slice(0, 240)).filter(Boolean).slice(0, ["table", "chart", "quiz", "vocabulary"].includes(String(diagramType)) ? 6 : 4) : [];
      const captionStyle = allowedCaptionStyles.has(String(scene.captionStyle)) ? String(scene.captionStyle) : undefined;
      const mediaFilter = allowedMediaFilters.has(String(scene.mediaFilter)) ? String(scene.mediaFilter) : undefined;
      return {
        title: String(scene.title || "Section " + (index + 1)).slice(0, 100),
        duration,
        kind,
        ...(diagramType ? { diagramType } : {}),
        ...(bullets.length ? { bullets } : {}),
        visualText: String(scene.visualText || scene.title || "").slice(0, 220),
        description: String(scene.description || "").slice(0, 1800),
        background,
        transition,
        ...(captionStyle ? { captionStyle } : {}),
        ...(mediaFilter ? { mediaFilter } : {})
      };
    }).filter((scene: any) => scene.description.trim() && scene.visualText.trim());
    if (scenes.length < 3) return localFallback("The AI generated too few usable scenes.");
    return NextResponse.json({ scenes: attachSourceRefs(scenes), provider: result.provider, model: result.model, ...languageMeta });
  } catch (error) {
    console.error("Storyboard generation failed:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Storyboard generation failed." }, { status: 502 });
  }
}
