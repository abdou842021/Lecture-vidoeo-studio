import { NextRequest, NextResponse } from "next/server";
import { allowAiRequest, clientIp } from "@/lib/ai-rate-limit";
import { generateWithFallback, lectureProviderOrder } from "@/lib/ai-provider";
import { buildLocalBeautified } from "@/lib/local-content";
import { buildBeautifyHtmlDocument } from "@/lib/beautify-html";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(request: NextRequest) {
  try {
    if (!allowAiRequest(`beautify:${clientIp(request)}`, 10)) return NextResponse.json({ error: "Beautify limit reached for this connection. Please wait a minute and try again." }, { status: 429 });
    let body: any;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
    }
    const source = typeof body?.text === "string" ? body.text.trim() : "";
    const allowedLanguages = new Set(["same", "English", "Arabic", "French"]);
    const allowedStyles = new Set(["study", "lesson", "revision", "simple"]);
    const language = typeof body?.language === "string" && allowedLanguages.has(body.language) ? body.language : "same";
    const style = typeof body?.style === "string" && allowedStyles.has(body.style) ? body.style : "study";
    if (source.length < 80) return NextResponse.json({ error: "Upload a readable lecture containing at least 80 characters first." }, { status: 400 });
    if (source.length > 120000) return NextResponse.json({ error: "This lecture is too long for one beautification pass. Split it into smaller sections (maximum 120,000 characters)." }, { status: 413 });

    const languageRule = language === "same" ? "Write in the same language as the source." : "Write in " + language + ".";
    const styleRule = style === "simple"
      ? "Rewrite in very simple, easy language for beginners: short sentences (about 12 words maximum), everyday words, explain unavoidable technical terms briefly in parentheses, keep every key fact, and shorten the text without losing meaning."
      : style === "revision"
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
      "- Use meaningful Markdown headings, short paragraphs, bullets, and numbered steps.\n" +
      "- Keep the document easy to scan on a phone. Avoid decorative symbols and unnecessary preambles.\n" +
      "- End with Key terms, Essential takeaways, and Points to verify sections.\n" +
      "Return only the improved document in Markdown.";
    let result: Awaited<ReturnType<typeof generateWithFallback>>;
    try {
    result = await generateWithFallback({ system, user: source, temperature: 0.15, timeoutMs: 35_000, deadlineAt: Date.now() + 105_000, providerOrder: lectureProviderOrder() });
    if (!result.text) throw new Error("The AI returned an empty document.");
    return NextResponse.json({ improved: result.text, html: buildBeautifyHtmlDocument(result.text), provider: result.provider, model: result.model, sourceCharacters: source.length });
    } catch (providerError) {
      const message = providerError instanceof Error ? providerError.message : "AI provider unavailable";
      console.warn("AI beautification unavailable; using local beautifier:", message);
      const improvedText = buildLocalBeautified(source, style);
      return NextResponse.json({
        improved: improvedText,
        html: buildBeautifyHtmlDocument(improvedText),
        provider: "Local deterministic beautifier",
        model: "local-beautify-v1",
        sourceCharacters: source.length,
        warnings: [`AI beautification was unavailable (${message}); the document was restructured locally from the source text instead.`]
      });
    }
  } catch (error) {
    console.error("Lecture beautification failed:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Lecture beautification failed." }, { status: 502 });
  }
}
