import { NextRequest, NextResponse } from "next/server";
import { allowAiRequest, clientIp } from "@/lib/ai-rate-limit";
import { generateWithFallback, lectureProviderOrder } from "@/lib/ai-provider";
import { buildLocalSlides } from "@/lib/local-content";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(request: NextRequest) {
  try {
    if (!allowAiRequest(`slides:${clientIp(request)}`, 10)) return NextResponse.json({ error: "Slides limit reached for this connection. Please wait a minute and try again." }, { status: 429 });
    let body: any;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
    }
    const source = typeof body?.text === "string" ? body.text.trim() : "";
    const language = body?.language === "Arabic" ? "Arabic" : body?.language === "English" ? "English" : body?.language === "French" ? "French" : "the same language as the source";
    if (source.length < 80) return NextResponse.json({ error: "Improve the lecture before creating slides." }, { status: 400 });
    if (source.length > 120000) return NextResponse.json({ error: "The lecture exceeds the 120,000-character slide planning limit." }, { status: 413 });
    const system = `You are an expert instructional presentation designer. Convert the improved lecture into a clear teaching slide deck in ${language}. Return ONLY valid JSON: {"slides":[{"title":"...","subtitle":"...","bullets":["..."],"speakerNotes":"...","visual":"..."}]}. Create 6-14 slides as appropriate: title, objectives, logically sequenced explanation, summary and review. Each slide has 2-5 concise bullets. Speaker notes should explain naturally, not repeat bullets. visual suggests a suitable diagram/comparison/process/timeline, not an image claim. Preserve facts; never invent unsupported information.`;
    let result: Awaited<ReturnType<typeof generateWithFallback>>;
    try {
    result = await generateWithFallback({ system, user: source, temperature: 0.2, json: true, timeoutMs: 35_000, deadlineAt: Date.now() + 105_000, providerOrder: lectureProviderOrder() });
    const raw = result.text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed?.slides)) throw new Error("The AI slide plan has an invalid structure.");
    const slides = parsed.slides.slice(0, 20).map((s: any) => ({
      title: String(s?.title || "Untitled slide").slice(0, 180),
      subtitle: String(s?.subtitle || "").slice(0, 240),
      bullets: Array.isArray(s?.bullets) ? s.bullets.slice(0, 6).map((x: unknown) => String(x).slice(0, 500)) : [],
      speakerNotes: String(s?.speakerNotes || "").slice(0, 1800),
      visual: String(s?.visual || "").slice(0, 300)
    })).filter((s: any) => s.bullets.length);
    if (slides.length < 2) throw new Error("The AI did not produce enough valid slides.");
    return NextResponse.json({ slides, provider: result.provider, model: result.model });
    } catch (providerError) {
      const message = providerError instanceof Error ? providerError.message : "AI provider unavailable";
      console.warn("AI slide planning unavailable; using local slides:", message);
      const localSlides = buildLocalSlides(source);
      if (localSlides.length < 2) throw providerError;
      return NextResponse.json({
        slides: localSlides.map((s) => ({ title: s.title, subtitle: s.subtitle ?? "", bullets: s.bullets, speakerNotes: s.speakerNotes, visual: s.visual })),
        provider: "Local deterministic planner",
        model: "local-slides-v1",
        warnings: [`AI slide planning was unavailable (${message}); slides were planned locally from the source sentences instead.`]
      });
    }
  } catch (error) {
    console.error("Slide generation failed:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Slide generation failed." }, { status: 502 });
  }
}
