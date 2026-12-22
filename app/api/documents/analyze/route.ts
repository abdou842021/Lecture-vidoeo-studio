import { NextRequest, NextResponse } from "next/server";
import { allowAiRequest, clientIp } from "@/lib/ai-rate-limit";
import { generateWithFallback, lectureProviderOrder } from "@/lib/ai-provider";
import { buildLocalAnalysis } from "@/lib/local-content";

export const runtime = "nodejs";
export const maxDuration = 120;

const CHUNK_SIZE = 18_000;
const MAX_CHUNKS = 12;

export async function POST(request: NextRequest) {
  try {
    if (!allowAiRequest(`analyze:${clientIp(request)}`, 6)) return NextResponse.json({ error: "Analysis limit reached for this connection. Please wait a minute and try again." }, { status: 429 });
    let body: any;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
    }
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (text.length < 100) return NextResponse.json({ error: "The extracted document text is too short to analyze." }, { status: 400 });

    // Route deadline (maxDuration 120 minus margin): chunk+final provider
    // loops bail into the local fallback instead of a platform kill.
    const deadlineAt = Date.now() + 105_000;
    const chunks: string[] = [];
    for (let i = 0; i < text.length; i += CHUNK_SIZE) chunks.push(text.slice(i, i + CHUNK_SIZE));
    if (chunks.length > MAX_CHUNKS) return NextResponse.json({ error: "This lecture is very large. Split it into smaller parts (up to about 216,000 characters per analysis) to preserve analysis quality." }, { status: 413 });

    try {
    const chunkSystem = "You are an expert academic lecture analyst. Summarize only information present in the supplied excerpt. Preserve technical terms, definitions, examples, argument relationships, and uncertainty. Do not invent missing context. Return concise structured notes in the same language as the source.";
    const notes: string[] = [];
    const usedProviders = new Set<string>();
    let chunkProvider = "";
    let chunkModel = "";
    for (let i = 0; i < chunks.length; i++) {
      const result = await generateWithFallback({
        system: chunkSystem,
        user: `Lecture excerpt ${i + 1} of ${chunks.length}:\n\n${chunks[i]}`,
        temperature: 0.2,
        timeoutMs: 30_000,
        deadlineAt,
        providerOrder: lectureProviderOrder()
      });
      notes.push(result.text);
      usedProviders.add(result.provider);
      chunkProvider = result.provider;
      chunkModel = result.model;
    }

    // Single-chunk lectures: the chunk notes already are a structured
    // analysis. Skipping the second synthesis call halves latency and
    // avoids the long final generation that repeatedly timed out.
    if (chunks.length === 1 && notes[0]?.trim()) {
      return NextResponse.json({ analysis: notes[0].trim(), provider: chunkProvider, providers: [...usedProviders], model: chunkModel, chunks: 1 });
    }

    const finalSystem = "You are a meticulous instructional designer and educational video scriptwriter. Use only the supplied extracted lecture notes. Do not invent facts, quotations, statistics, or references. If a point is unclear or source extraction appears incomplete, explicitly flag it. Reply in the same language as the lecture. Produce: (1) accurate executive summary, (2) lecture structure and section flow, (3) core concepts and definitions, (4) learning objectives, (5) important examples and evidence, (6) suggested diagrams and visual explanations, (7) a clear explanatory video script that teaches rather than merely reads the source, (8) points requiring human verification. Keep terminology faithful to the source.";
    const final = await generateWithFallback({
      system: finalSystem,
      user: notes.map((note, i) => `Part ${i + 1}:\n${note}`).join("\n\n"),
      temperature: 0.2,
      timeoutMs: 60_000,
      deadlineAt,
      providerOrder: lectureProviderOrder()
    });
    if (!final.text) throw new Error("The AI returned an empty analysis.");
    usedProviders.add(final.provider);
    return NextResponse.json({ analysis: final.text, provider: final.provider, providers: [...usedProviders], model: final.model, chunks: chunks.length });
    } catch (providerError) {
      const message = providerError instanceof Error ? providerError.message : "AI provider unavailable";
      console.warn("AI analysis unavailable; using local deterministic analysis:", message);
      return NextResponse.json({
        analysis: buildLocalAnalysis(text),
        provider: "Local deterministic analysis",
        providers: [],
        model: "local-analysis-v1",
        chunks: chunks.length,
        warnings: [`AI analysis was unavailable (${message}); a deterministic local analysis of the source text is returned instead. Add GROQ_API_KEY or GEMINI_API_KEY for full AI analysis.`]
      });
    }
  } catch (error) {
    console.error("Lecture analysis failed:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Lecture analysis failed." }, { status: 502 });
  }
}
