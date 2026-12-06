import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 120;

const CHUNK_SIZE = 18_000;
const MAX_CHUNKS = 12;

async function askGrok(apiKey: string, model: string, system: string, content: string) {
  const response = await fetch("https://api.x.ai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      messages: [{ role: "system", content: system }, { role: "user", content }]
    }),
    signal: AbortSignal.timeout(90_000)
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error?.message || `Grok API returned ${response.status}`);
  return String(data?.choices?.[0]?.message?.content || "").trim();
}

export async function POST(request: NextRequest) {
  try {
    const apiKey = process.env.XAI_API_KEY;
    if (!apiKey) return NextResponse.json({ error: "Grok is not connected yet. Add XAI_API_KEY to the server environment variables, then redeploy." }, { status: 503 });

    const body = await request.json();
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (text.length < 100) return NextResponse.json({ error: "The extracted document text is too short to analyze." }, { status: 400 });

    const chunks: string[] = [];
    for (let i = 0; i < text.length; i += CHUNK_SIZE) chunks.push(text.slice(i, i + CHUNK_SIZE));
    if (chunks.length > MAX_CHUNKS) return NextResponse.json({ error: "This lecture is very large. Split it into smaller parts (up to about 216,000 characters per analysis) to preserve analysis quality." }, { status: 413 });

    const model = process.env.XAI_MODEL || "grok-3-mini";
    const chunkSystem = "You are an expert academic lecture analyst. Summarize only information present in the supplied excerpt. Preserve technical terms, definitions, examples, argument relationships, and any uncertainty. Do not invent missing context. Return concise structured notes in the same language as the source.";
    const notes: string[] = [];
    for (let i = 0; i < chunks.length; i++) {
      const note = await askGrok(apiKey, model, chunkSystem, `Lecture excerpt ${i + 1} of ${chunks.length}:\n\n${chunks[i]}`);
      notes.push(note);
    }

    const finalSystem = `You are a meticulous instructional designer and educational video scriptwriter. Use only the supplied extracted lecture notes. Do not invent facts, quotations, statistics, or references. If a point is unclear or the source extraction appears incomplete, explicitly flag it. Reply in the same language as the lecture. Produce a practical analysis with these headings: (1) Accurate executive summary, (2) Lecture structure and section flow, (3) Core concepts and definitions, (4) Learning objectives, (5) Important examples and evidence, (6) Suggested diagrams and visual explanations, (7) A clear explanatory video script that teaches rather than merely reads the source, (8) Points requiring human verification. Keep technical terminology faithful to the source.`;
    const analysis = await askGrok(apiKey, model, finalSystem, notes.map((note, i) => `Part ${i + 1}:\n${note}`).join("\n\n"));
    if (!analysis) throw new Error("The AI returned an empty analysis.");
    return NextResponse.json({ analysis, model, chunks: chunks.length });
  } catch (error) {
    console.error("Lecture analysis failed:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Lecture analysis failed." }, { status: 500 });
  }
}
