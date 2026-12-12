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

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders });

type Diagram = {
  title: string;
  purpose: string;
  nodes: { id: string; label: string }[];
  edges: { from: string; to: string; label: string }[];
};

const handler = withSupabase({ auth: "user" }, async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const apiKey = Deno.env.get("GROK_API_KEY");
  if (!apiKey) {
    return json({
      error: "Grok is not configured. Add GROK_API_KEY to Supabase Edge Function secrets before using this provider.",
      code: "GROK_NOT_CONFIGURED",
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
    return json({ error: "Provide at least 80 characters of lecture text." }, 400);
  }
  if (sourceText.length > 80000) {
    return json({ error: "The lecture text is too long for one request. Split it into sections." }, 413);
  }

  const language = body.language === "ar" ? "Arabic" : "English";
  const maxScenes = Math.max(3, Math.min(16, Number(body.maxScenes) || 8));
  const teachingLevel = typeof body.teachingLevel === "string"
    ? body.teachingLevel.trim().slice(0, 80) || "general learners"
    : "general learners";
  const model = Deno.env.get("GROK_MODEL") || "grok-4.7";

  const systemPrompt = `You are Grok acting as the lead instructional designer and educational video director for Lecture Studio.
Analyze the lecture as a teacher and subject-matter expert. Do not simply shorten or paraphrase it.
Return one valid JSON object and no markdown fences, using exactly this structure:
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

Instructional requirements:
- Write all generated content in ${language}; intended audience: ${teachingLevel}.
- Create no more than ${maxScenes} coherent scenes. Start with a meaningful hook when suitable, teach concepts in a logical sequence, use examples, connect ideas, and conclude with a concise recap.
- Write narration as a natural teacher explaining ideas aloud. Do not produce a list of slide fragments or merely read bullet points.
- Preserve the source's meaning. Do not invent facts, examples, dates, quotations, statistics, or causal claims. Put missing or ambiguous information in sourceGaps.
- Extract the lecture's actual structure, key concepts, definitions, comparisons, processes, and cause-and-effect relationships.
- Produce up to four diagrams only when they genuinely clarify the source. Use concise node labels and meaningful labelled edges. Every edge must reference existing node IDs.
- Each visualBrief should describe a concrete visual composition suitable for a later graphics renderer (layout, objects, labels, relationships, and visual hierarchy).
- Keep scene durations between 10 and 90 seconds.
- If the source is unclear, explain the limitation and create fewer scenes.
- Return a storyboard and diagram specification only. Do not claim that images, audio, or video have already been generated.`;

  let response: Response;
  try {
    response = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: `Analyze this lecture source:\n\n${sourceText}` },
        ],
        response_format: { type: "json_object" },
        temperature: 0.2,
        max_tokens: 12000,
      }),
    });
  } catch {
    return json({ error: "Could not reach the Grok API. Try again later.", code: "GROK_UNREACHABLE" }, 502);
  }

  if (!response.ok) {
    const detail = await response.text();
    console.error("Grok lecture analysis failed:", response.status, detail.slice(0, 1000));
    return json({
      error: response.status === 401 || response.status === 403
        ? "Grok rejected the API key. Check the key and its API access."
        : response.status === 429
          ? "Grok rate limit or account quota reached. Try again later."
          : "Grok could not complete the lecture analysis. Check model access and account quota.",
      code: "GROK_API_ERROR",
    }, response.status === 429 ? 429 : 502);
  }

  let payload: { choices?: { message?: { content?: string | null } }[] };
  try {
    payload = await response.json();
  } catch {
    return json({ error: "Grok returned an unreadable response.", code: "GROK_INVALID_RESPONSE" }, 502);
  }

  const raw = payload.choices?.[0]?.message?.content?.trim() ?? "";
  if (!raw) return json({ error: "Grok returned an empty analysis.", code: "EMPTY_GROK_RESPONSE" }, 502);

  let result: Record<string, unknown>;
  try {
    result = JSON.parse(raw);
  } catch {
    console.error("Grok returned invalid JSON:", raw.slice(0, 1200));
    return json({ error: "Grok's response was not valid structured JSON. Try again.", code: "INVALID_GROK_JSON" }, 502);
  }

  const analysis = result.analysis && typeof result.analysis === "object"
    ? result.analysis as Record<string, unknown>
    : null;
  const scenes = Array.isArray(result.scenes) ? result.scenes.slice(0, maxScenes) : [];
  if (!analysis || scenes.length === 0) {
    return json({ error: "Grok did not return a usable analysis and storyboard.", code: "INVALID_STORYBOARD" }, 502);
  }

  const normalizedScenes = scenes.map((rawScene: unknown, index: number) => {
    const scene = asRecord(rawScene);
    const visualType = typeof scene.visualType === "string" ? scene.visualType : "";
    return ({
    id: crypto.randomUUID(),
    position: index,
    title: String(scene.title || `Scene ${index + 1}`).slice(0, 180),
    purpose: String(scene.purpose || "").slice(0, 500),
    script: String(scene.narration || "").slice(0, 12000),
    bullets: Array.isArray(scene.bullets) ? scene.bullets.map(String).slice(0, 8) : [],
    caption: String(scene.caption || "").slice(0, 500),
    layout: visualType === "illustration" ? "image"
      : ["title", "bullets", "diagram", "image", "quote"].includes(visualType) ? visualType : "bullets",
    visualBrief: String(scene.visualBrief || "").slice(0, 1800),
    durationMs: Math.max(10000, Math.min(90000, Number(scene.durationSeconds) * 1000 || 30000)),
    });
  });

  const diagrams: Diagram[] = Array.isArray(result.diagrams)
    ? result.diagrams.slice(0, 4).map((rawDiagram: unknown) => {
      const diagram = asRecord(rawDiagram);
      const nodes = Array.isArray(diagram.nodes) ? diagram.nodes.slice(0, 24) : [];
      const safeNodes = nodes.map(asRecord).map((node) => ({
        id: String(node.id ?? "").slice(0, 40),
        label: String(node.label ?? "").slice(0, 160),
      })).filter((node) => node.id && node.label);
      const ids = new Set(safeNodes.map((node: { id: string }) => node.id));
      const edges = Array.isArray(diagram.edges) ? diagram.edges : [];
      return {
        id: crypto.randomUUID(),
        title: String(diagram.title || "Concept map").slice(0, 160),
        purpose: String(diagram.purpose || "").slice(0, 500),
        nodes: safeNodes,
        edges: edges.map(asRecord).filter((edge) => ids.has(String(edge.from)) && ids.has(String(edge.to)))
          .slice(0, 36)
          .map((edge) => ({
            from: String(edge.from),
            to: String(edge.to),
            label: String(edge.label ?? "").slice(0, 120),
          })),
      };
    })
    : [];

  return json({
    ok: true,
    provider: "xai",
    model,
    analysis: {
      centralIdea: String(analysis.centralIdea || ""),
      learningObjectives: Array.isArray(analysis.learningObjectives) ? analysis.learningObjectives.map(String).slice(0, 12) : [],
      keyConcepts: Array.isArray(analysis.keyConcepts) ? analysis.keyConcepts.slice(0, 24).map(asRecord).map((item) => ({
        term: String(item.term ?? "").slice(0, 160),
        explanation: String(item.explanation ?? "").slice(0, 700),
      })) : [],
      logicalStructure: Array.isArray(analysis.logicalStructure) ? analysis.logicalStructure.map(String).slice(0, 16) : [],
      difficultPoints: Array.isArray(analysis.difficultPoints) ? analysis.difficultPoints.map(String).slice(0, 16) : [],
      misconceptions: Array.isArray(analysis.misconceptions) ? analysis.misconceptions.map(String).slice(0, 16) : [],
      sourceGaps: Array.isArray(analysis.sourceGaps) ? analysis.sourceGaps.map(String).slice(0, 16) : [],
    },
    scenes: normalizedScenes,
    diagrams,
    generatedAt: new Date().toISOString(),
    note: "Grok generated the analysis, storyboard, narration scripts and diagram specifications. Graphic rendering, voice generation and MP4 rendering remain separate stages.",
  });
});

Deno.serve((req: Request) =>
  req.method === "OPTIONS"
    ? new Response("ok", { headers: corsHeaders })
    : handler(req)
);
