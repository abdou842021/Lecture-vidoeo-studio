import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 120;

async function callGrok(apiKey: string, model: string, system: string, text: string) {
  const response = await fetch("https://api.x.ai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + apiKey },
    body: JSON.stringify({ model, temperature: 0.15, messages: [{ role: "system", content: system }, { role: "user", content: text }] }),
    signal: AbortSignal.timeout(100_000)
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error?.message || "The AI provider returned HTTP " + response.status + ".");
  if (!data || !Array.isArray(data.choices)) throw new Error("The AI provider returned an unreadable response.");
  return String(data?.choices?.[0]?.message?.content || "").trim();
}

export async function POST(request: NextRequest) {
  try {
    const apiKey = process.env.XAI_API_KEY;
    if (!apiKey) return NextResponse.json({ error: "Grok is not connected. Add XAI_API_KEY to the server environment and redeploy." }, { status: 503 });
    const body = await request.json();
    const source = typeof body?.text === "string" ? body.text.trim() : "";
    const allowedLanguages = new Set(["same", "English", "Arabic"]);
    const allowedStyles = new Set(["study", "lesson", "revision"]);
    const language = typeof body?.language === "string" && allowedLanguages.has(body.language) ? body.language : "same";
    const style = typeof body?.style === "string" && allowedStyles.has(body.style) ? body.style : "study";
    if (source.length < 80) return NextResponse.json({ error: "Upload a readable lecture containing at least 80 characters first." }, { status: 400 });
    if (source.length > 120_000) return NextResponse.json({ error: "This lecture is too long for one beautification pass. Split it into smaller sections (maximum 120,000 characters)." }, { status: 413 });

    const languageRule = language === "same" ? "Write in the same language as the source." : "Write in " + language + ".";
    const styleRule = style === "revision"
      ? "Create concise revision notes with key ideas, definitions, numbered processes, and a final quick-review list."
      : style === "lesson"
        ? "Reorganize as a teachable lesson with a clear introduction, logical sections, explanations, examples, and a conclusion."
        : "Create polished study notes with a clear hierarchy, concise explanations, definitions, examples, and key takeaways.";

    const system = "You are a meticulous academic editor and instructional designer. Transform the supplied lecture into a polished, readable study document. " + languageRule + " " + styleRule + "\n" +
      "Strict fidelity rules:\n" +
      "- Preserve every important claim, qualification, technical term, definition, formula, date, example, and relationship found in the source.\n" +
      "- Do not invent facts, examples, references, or explanations that are not supported by the source. If clarification is needed, label it Needs verification.\n" +
      "- Remove only obvious repetition and extraction noise; never silently remove substantive information.\n" +
      "- Correct clear spelling and grammar errors without changing meaning.\n" +
      "- Use meaningful Markdown headings, short paragraphs, bullets, numbered steps, and tables only when they genuinely improve comparison.\n" +
      "- Keep the document easy to scan on a phone. Avoid decorative symbols and unnecessary preambles.\n" +
      "- End with Key terms, Essential takeaways, and Points to verify sections.\n" +
      "Return only the improved document in Markdown.";

    const model = process.env.XAI_MODEL || "grok-3-mini";
    // Keep the provider request bounded and reject malformed upstream responses cleanly.
    const improved = await callGrok(apiKey, model, system, source);
    if (!improved) throw new Error("The AI returned an empty document.");
    return NextResponse.json({ improved, model, sourceCharacters: source.length });
  } catch (error) {
    console.error("Lecture beautification failed:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Lecture beautification failed." }, { status: 500 });
  }
}
