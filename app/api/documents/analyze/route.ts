import { NextRequest, NextResponse } from "next/server";
import { guardSameOriginRateLimit } from "@/lib/request-guard";
import { generateWithFallback } from "@/lib/ai-provider";

export const runtime = "nodejs";
export const maxDuration = 120;

const CHUNK_SIZE = 18_000;
const MAX_CHUNKS = 12;

export async function POST(request: NextRequest) {
  const guard = guardSameOriginRateLimit(request, "ai", 30, 60 * 60 * 1000);
  if (guard) return guard;
  try {
    const body = await request.json();
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (text.length < 100) return NextResponse.json({ error: "The extracted document text is too short to analyze." }, { status: 400 });

    const chunks: string[] = [];
    for (let i = 0; i < text.length; i += CHUNK_SIZE) chunks.push(text.slice(i, i + CHUNK_SIZE));
    if (chunks.length > MAX_CHUNKS) return NextResponse.json({ error: "This lecture is very large. Split it into smaller parts (up to about 216,000 characters per analysis) to preserve analysis quality." }, { status: 413 });

    const chunkSystem = "You are an expert academic lecture analyst. Summarize only information present in the supplied excerpt. Preserve technical terms, definitions, examples, argument relationships, and uncertainty. Do not invent missing context. Return concise structured notes in the same language as the source.";
    const notes: string[] = [];
    const usedProviders = new Set<string>();
    for (let i = 0; i < chunks.length; i++) {
      const result = await generateWithFallback({
        system: chunkSystem,
        user: `Lecture excerpt ${i + 1} of ${chunks.length}:\n\n${chunks[i]}`,
        temperature: 0.2
      });
      notes.push(result.text);
      usedProviders.add(result.provider);
    }

    const finalSystem = "You are a meticulous instructional designer and educational video scriptwriter. Use only the supplied extracted lecture notes. Do not invent facts, quotations, statistics, or references. If a point is unclear or source extraction appears incomplete, explicitly flag it. Reply in the same language as the lecture. Produce: (1) accurate executive summary, (2) lecture structure and section flow, (3) core concepts and definitions, (4) learning objectives, (5) important examples and evidence, (6) suggested diagrams and visual explanations, (7) a clear explanatory video script that teaches rather than merely reads the source, (8) points requiring human verification. Keep terminology faithful to the source.";
    const final = await generateWithFallback({
      system: finalSystem,
      user: notes.map((note, i) => `Part ${i + 1}:\n${note}`).join("\n\n"),
      temperature: 0.2
    });
    if (!final.text) throw new Error("The AI returned an empty analysis.");
    usedProviders.add(final.provider);
    return NextResponse.json({ analysis: final.text, provider: final.provider, providers: [...usedProviders], model: final.model, chunks: chunks.length });
  } catch (error) {
    console.error("Lecture analysis failed:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Lecture analysis failed." }, { status: 502 });
  }
}
