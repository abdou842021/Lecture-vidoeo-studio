import { NextRequest, NextResponse } from "next/server";
import { allowAiRequest, clientIp } from "@/lib/ai-rate-limit";
import { generateWithFallback, lectureProviderOrder } from "@/lib/ai-provider";
import { buildLocalStoryboard } from "@/lib/local-storyboard";

export const runtime = "nodejs";
export const maxDuration = 90;

const allowedKinds = new Set(["title", "text", "diagram", "image", "video", "caption"]);

export async function POST(request: NextRequest) {
  try {
    if (!allowAiRequest(`storyboard:${clientIp(request)}`, 10)) return NextResponse.json({ error: "Storyboard limit reached for this connection. Please wait a minute and try again." }, { status: 429 });
    const body = await request.json();
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (text.length < 250) return NextResponse.json({ error: "The lecture text is too short to build a reliable storyboard." }, { status: 400 });
    if (text.length > 100000) return NextResponse.json({ error: "This storyboard request is limited to 100,000 characters. Split the lecture into sections." }, { status: 413 });

    const wordTotal = text.split(/\s+/).filter(Boolean).length;
    const targetScenes = Math.max(6, Math.min(24, Math.ceil(wordTotal / 220) || 6));

    let result: Awaited<ReturnType<typeof generateWithFallback>>;
    try {
      result = await generateWithFallback({
      temperature: 0.25,
      timeoutMs: 25_000,
      json: true,
      providerOrder: lectureProviderOrder(),
      system: "You are an expert educational video instructional designer. Convert the supplied lecture into a coherent, teachable storyboard. Preserve source facts and terminology; do not invent details. Explain concepts rather than merely copying paragraphs. Return a JSON object with a scenes array of exactly " + targetScenes + " scenes covering the whole lecture (do not compress it into fewer scenes). Every scene must have: title (short), duration (mm:ss, 8 to 60 seconds), kind (one of title,text,diagram,image,video,caption), visualText (concise on-screen headline), description (clear explanatory narration notes grounded in the lecture), background (navy,blue,light,dark), transition (fade,slide,zoom,wipe,none). Begin with a learning question/objective, divide the lecture into logical concepts, include process/relationship diagrams where useful, and end with a recap. Keep each scene focused on one idea.",
      user: "Create a storyboard from this lecture. Source language: " + String(body.language || "same as source") + "\n\nLECTURE:\n" + text
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "AI provider unavailable";
      const local = buildLocalStoryboard(text);
      const localScenes = local.scenes.map((scene) => ({
        title: scene.title,
        duration: scene.duration,
        kind: scene.kind,
        visualText: scene.visualText,
        description: scene.description,
        background: scene.background,
        transition: scene.transition
      })).filter((scene) => scene.description.trim() && scene.visualText.trim());
      if (localScenes.length < 3) throw error;
      return NextResponse.json({
        scenes: localScenes,
        provider: "Local deterministic planner",
        model: "local-storyboard-v1",
        warnings: [`AI storyboard planning was unavailable (${message}); scenes were planned locally from the source sentences instead. Add or restore GROQ_API_KEY/GEMINI_API_KEY for AI-planned storyboards.`]
      });
    }
    const parsed = JSON.parse(result.text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
    if (!Array.isArray(parsed.scenes)) throw new Error("The AI response did not contain a scenes array.");
    const scenes = parsed.scenes.slice(0, 28).map((scene: any, index: number) => {
      const duration = typeof scene.duration === "string" && /^\d{1,2}:\d{2}$/.test(scene.duration) && Number(scene.duration.split(":")[1]) < 60 ? scene.duration : "00:18";
      const background = ["navy", "blue", "light", "dark"].includes(scene.background) ? scene.background : "navy";
      const transition = ["fade", "slide", "zoom", "wipe", "none"].includes(scene.transition) ? scene.transition : "fade";
      const kind = allowedKinds.has(scene.kind) ? scene.kind : "text";
      return {
        title: String(scene.title || "Section " + (index + 1)).slice(0, 100),
        duration,
        kind,
        visualText: String(scene.visualText || scene.title || "").slice(0, 220),
        description: String(scene.description || "").slice(0, 1800),
        background,
        transition
      };
    }).filter((scene: any) => scene.description.trim() && scene.visualText.trim());
    if (scenes.length < 3) throw new Error("The AI generated too few usable scenes. Try again with a clearer or longer lecture.");
    return NextResponse.json({ scenes, provider: result.provider, model: result.model });
  } catch (error) {
    console.error("Storyboard generation failed:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Storyboard generation failed." }, { status: 502 });
  }
}
