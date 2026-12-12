import { withSupabase } from "npm:@supabase/server";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

const authenticatedHandler = withSupabase({ auth: "user" }, async (req, _ctx) => {
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) {
    return json({
      error: "AI analysis is not configured yet. Add GEMINI_API_KEY to Supabase Edge Function secrets.",
      code: "AI_PROVIDER_NOT_CONFIGURED",
    }, 503);
  }

  let body: { text?: unknown; language?: unknown; maxScenes?: unknown; teachingLevel?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Request body must be valid JSON." }, 400);
  }

  const sourceText = typeof body.text === "string" ? body.text.trim() : "";
  if (sourceText.length < 80) {
    return json({ error: "Provide at least 80 characters of extracted lecture text." }, 400);
  }
  if (sourceText.length > 80000) {
    return json({ error: "The extracted text is too long for one analysis request. Split the lecture into sections." }, 413);
  }

  const language = body.language === "ar" ? "Arabic" : "English";
  const maxScenes = Math.max(3, Math.min(20, Number(body.maxScenes) || 10));
  const teachingLevel = typeof body.teachingLevel === "string" ? body.teachingLevel.slice(0, 80) : "general learners";
  const model = Deno.env.get("GEMINI_MODEL") || "gemini-3.8-flash";

  const prompt = `You are an expert instructional designer and subject-matter analyst. Analyze the supplied lecture source; do not merely summarize or paraphrase it.

Return ONLY valid JSON with this exact top-level structure:
{
  "analysis": {
    "centralIdea": "string",
    "learningObjectives": ["string"],
    "keyConcepts": [{"term":"string","explanation":"string"}],
    "logicalStructure": ["string"],
    "difficultPoints": ["string"],
    "misconceptions": ["string"],
    "sourceGaps": ["string"]
  },
  "scenes": [{
    "title":"string",
    "purpose":"string",
    "narration":"string",
    "bullets":["string"],
    "caption":"string",
    "visualType":"title|bullets|diagram|illustration|quote",
    "visualBrief":"string",
    "durationSeconds":30
  }],
  "diagrams": [{
    "title":"string",
    "purpose":"string",
    "nodes":[{"id":"short_id","label":"string"}],
    "edges":[{"from":"short_id","to":"short_id","label":"string"}]
  }]
}

Rules:
- Write all output in ${language}. Audience: ${teachingLevel}.
- Build at most ${maxScenes} coherent teaching scenes in a logical sequence: hook, explanation, examples, connections, recap where appropriate.
- Explain ideas in natural teacher-like narration; do not write slide fragments as narration.
- Use only facts supported by the source. Put uncertain or missing information in sourceGaps instead of inventing it.
- Extract real concepts, relationships, processes, comparisons and cause/effect links.
- Generate 1-4 useful diagrams only when the source supports them. Diagram nodes and edges must represent actual relationships in the source, not decoration.
- Each diagram edge must reference node IDs that exist in that diagram.
- Use concise captions and visual briefs that a later graphics renderer can follow.
- Keep scene durations between 10 and 90 seconds.
- If the source is too short or unclear, state that in sourceGaps and create fewer scenes.
- Do not claim that an image, audio, or video file has been generated; return a storyboard specification only.

LECTURE SOURCE:
${sourceText}`;

  let upstream: Response;
  try {
    upstream = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
        }),
      },
    );
  } catch {
    return json({ error: "Could not reach the AI provider. Try again later.", code: "AI_PROVIDER_UNREACHABLE" }, 502);
  }

  if (!upstream.ok) {
    const detail = await upstream.text();
    console.error("Gemini analysis request failed:", upstream.status, detail.slice(0, 1200));
    return json({
      error: upstream.status === 429
        ? "The AI provider rate limit was reached. Wait before trying again."
        : "The AI provider rejected the analysis request. Check the key, model and provider quota.",
      code: "AI_PROVIDER_ERROR",
    }, upstream.status === 429 ? 429 : 502);
  }

  const payload = await upstream.json();
  const raw = payload?.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text || "").join("") || "";
  if (!raw) return json({ error: "The AI provider returned an empty analysis.", code: "EMPTY_AI_RESPONSE" }, 502);

  let result: Record<string, unknown>;
  try {
    result = JSON.parse(raw);
  } catch {
    console.error("Gemini returned invalid JSON:", raw.slice(0, 1600));
    return json({ error: "The AI response could not be validated as structured storyboard data.", code: "INVALID_AI_JSON" }, 502);
  }

  const scenes = Array.isArray(result.scenes) ? result.scenes.slice(0, maxScenes) : [];
  if (!result.analysis || scenes.length === 0) {
    return json({ error: "The AI response did not contain a usable analysis and storyboard.", code: "INVALID_STORYBOARD" }, 502);
  }

  const normalizedScenes = scenes.map((rawScene: unknown, index: number) => {
    const scene = asRecord(rawScene);
    const visualType = typeof scene.visualType === "string" ? scene.visualType : "";
    return ({
    id: crypto.randomUUID(),
    position: index,
    title: String(scene.title || `Scene ${index + 1}`).slice(0, 180),
    purpose: String(scene.purpose || ""),
    script: String(scene.narration || ""),
    bullets: Array.isArray(scene.bullets) ? scene.bullets.map(String).slice(0, 8) : [],
    caption: String(scene.caption || ""),
    layout: visualType === "illustration" ? "image" : ["title", "bullets", "diagram", "image", "quote"].includes(visualType) ? visualType : "bullets",
    visualBrief: String(scene.visualBrief || ""),
    durationMs: Math.max(10000, Math.min(90000, Number(scene.durationSeconds) * 1000 || 30000)),
    });
  });

  const diagrams = Array.isArray(result.diagrams) ? result.diagrams.slice(0, 4).map((rawDiagram: unknown) => {
    const diagram = asRecord(rawDiagram);
    const nodes = Array.isArray(diagram.nodes) ? diagram.nodes.slice(0, 20) : [];
    const normalizedNodes = nodes.map(asRecord);
    const ids = new Set(normalizedNodes.map((node) => String(node.id ?? "")));
    const edges = Array.isArray(diagram.edges)
      ? diagram.edges.map(asRecord).filter((edge) => ids.has(String(edge.from ?? "")) && ids.has(String(edge.to ?? ""))).slice(0, 30)
      : [];
    return {
      id: crypto.randomUUID(),
      title: String(diagram.title || "Concept map").slice(0, 160),
      purpose: String(diagram.purpose || ""),
      nodes: normalizedNodes.map((node) => ({ id: String(node.id ?? "").slice(0, 40), label: String(node.label ?? "").slice(0, 160) })),
      edges: edges.map((edge) => ({ from: String(edge.from), to: String(edge.to), label: String(edge.label ?? "").slice(0, 120) })),
    };
  }) : [];

  return json({
    ok: true,
    model,
    analysis: result.analysis,
    scenes: normalizedScenes,
    diagrams,
    generatedAt: new Date().toISOString(),
    note: "This is AI-generated analysis and storyboard data. Graphics, narration audio and MP4 rendering are separate pipeline stages.",
  });
});

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  return authenticatedHandler(req);
});
