import { NextResponse } from "next/server";
import { generateWithFallback } from "@/lib/ai-provider";

export const runtime = "nodejs";
export const maxDuration = 120;

type Section = { index: number; heading: string; text: string };

function makeSections(source: string): Section[] {
  const blocks = source.split(/\n(?=\s*(?:#{1,4}\s+|(?:chapter|unit|section|lesson)\s+\d+\b))/i);
  const sections: Section[] = [];
  for (const block of blocks) {
    const value = block.trim();
    if (!value) continue;
    const first = value.split("\n", 1)[0].replace(/^#{1,4}\s*/, "").trim();
    sections.push({ index: sections.length, heading: first.slice(0, 180) || `Section ${sections.length + 1}`, text: value.slice(0, 7000) });
    if (sections.length >= 80) break;
  }
  return sections;
}

function tokens(value: string): string[] {
  return (value.toLocaleLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || []).filter(x => x.length > 2);
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null) as { text?: unknown; question?: unknown; history?: unknown } | null;
    const source = typeof body?.text === "string" ? body.text.trim().slice(0, 80000) : "";
    const question = typeof body?.question === "string" ? body.question.trim().slice(0, 2000) : "";
    if (source.length < 100) return NextResponse.json({ error: "Provide at least 100 characters of lecture text." }, { status: 400 });
    if (question.length < 3) return NextResponse.json({ error: "Write a question about the lecture." }, { status: 400 });

    const sections = makeSections(source);
    const query = new Set(tokens(question));
    const ranked = sections.map(section => {
      const words = tokens(section.text);
      const counts = new Map<string, number>();
      for (const word of words) counts.set(word, (counts.get(word) || 0) + 1);
      let score = 0;
      for (const term of query) score += Math.log1p(counts.get(term) || 0) * (1 + Math.log(1 + sections.length / (1 + sections.filter(s => tokens(s.text).includes(term)).length)));
      if (section.heading.toLocaleLowerCase().includes(question.toLocaleLowerCase())) score += 4;
      return { section, score };
    }).sort((a, b) => b.score - a.score);

    const selected = ranked.slice(0, Math.min(10, ranked.length)).sort((a, b) => a.section.index - b.section.index);
    const context = selected.map(({ section }) => ({ sectionIndex: section.index, heading: section.heading, text: section.text.slice(0, 2200) }));
    const history = Array.isArray(body?.history) ? body.history.slice(-6).map((item: any) => ({
      role: item?.role === "assistant" ? "assistant" : "user",
      content: typeof item?.content === "string" ? item.content.slice(0, 1200) : ""
    })).filter((item: any) => item.content) : [];

    const result = await generateWithFallback({
      temperature: 0.2,
      json: true,
      timeoutMs: 110000,
      system: [
        "You are a careful academic tutor answering questions about one supplied lecture.",
        "Use only the lecture excerpts. If the answer is absent or unclear, say so plainly instead of guessing.",
        "Explain clearly in the language most suitable to the user's question. Keep technical terms accurate.",
        "Return JSON with exactly: answer (string), sources (array of {sectionIndex: integer, quote: string}).",
        "Every source quote must be copied exactly and continuously from the corresponding excerpt text. Include 1 to 3 short quotations when evidence exists. Never fabricate a quotation.",
        "Conversation history is context for follow-up questions, not evidence. Cite only the lecture excerpts."
      ].join(" "),
      user: "LECTURE EXCERPTS:\n" + JSON.stringify(context) + "\n\nRECENT CONVERSATION:\n" + JSON.stringify(history) + "\n\nQUESTION:\n" + question
    });

    const parsed = JSON.parse(result.text.replace(/^\u0060\u0060\u0060(?:json)?\s*/i, "").replace(/\s*\u0060\u0060\u0060$/, ""));
    const answer = typeof parsed.answer === "string" ? parsed.answer.trim().slice(0, 7000) : "";
    const sources = Array.isArray(parsed.sources) ? parsed.sources.slice(0, 3).flatMap((item: any) => {
      const index = Number(item?.sectionIndex);
      const quote = typeof item?.quote === "string" ? item.quote.trim().slice(0, 500) : "";
      const section = context.find(s => s.sectionIndex === index);
      return section && quote.length >= 12 && section.text.toLocaleLowerCase().includes(quote.toLocaleLowerCase())
        ? [{ sectionIndex: index, heading: section.heading, quote }]
        : [];
    }) : [];
    if (!answer) throw new Error("The tutor returned an empty answer.");
    return NextResponse.json({ answer, sources, provider: result.provider, model: result.model });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Lecture assistant failed." }, { status: 500 });
  }
}
