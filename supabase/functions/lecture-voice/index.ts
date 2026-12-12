import { withSupabase } from "npm:@supabase/server";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers });

const handler = withSupabase({ auth: "user" }, async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) return json({ error: "Add GEMINI_API_KEY to Supabase Edge Function secrets before generating narration." }, 503);

  let body: { text?: unknown; voice?: unknown; style?: unknown };
  try { body = await req.json(); } catch { return json({ error: "Request body must be valid JSON." }, 400); }
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (text.length < 2) return json({ error: "Enter narration text first." }, 400);
  if (text.length > 6000) return json({ error: "Narration is too long for one scene. Split it into shorter scenes." }, 413);

  const voice = typeof body.voice === "string" && /^[A-Za-z0-9_-]{2,40}$/.test(body.voice) ? body.voice : "Kore";
  const style = typeof body.style === "string" ? body.style.slice(0, 500) : "Natural, clear educational narration.";
  let response: Response;
  try {
    response = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        model: "gemini-3.8-flash-tts",
        input: [{
          type: "user_input",
          content: [{
            type: "text",
            text,
            annotations: [{ type: "speech_metadata", style }],
          }],
        }],
        response_format: { type: "audio" },
        generation_config: { speech_config: [{ voice }] },
      }),
    });
  } catch {
    return json({ error: "Could not reach Gemini TTS. Try again later." }, 502);
  }
  if (!response.ok) {
    const detail = await response.text();
    console.error("Gemini TTS failed:", response.status, detail.slice(0, 1000));
    return json({ error: response.status === 429 ? "Gemini TTS rate limit reached. Try again later." : "Gemini TTS rejected the request. Check API access, model availability and quota." }, response.status === 429 ? 429 : 502);
  }

  const result = asRecord(await response.json());
  const outputAudio = asRecord(result.output_audio);
  const steps = Array.isArray(result.steps) ? result.steps.map(asRecord) : [];
  const audioItems = steps
    .filter((step) => step.type === "model_output")
    .flatMap((step) => Array.isArray(step.content) ? step.content.map(asRecord) : [])
    .filter((item) => item.type === "audio");
  const lastAudio = audioItems.at(-1);
  const audioBase64 = typeof outputAudio.data === "string" ? outputAudio.data
    : typeof lastAudio?.data === "string" ? lastAudio.data
    : "";
  if (!audioBase64) {
    console.error("Gemini TTS response contained no audio:", JSON.stringify(result).slice(0, 1200));
    return json({ error: "Gemini returned no audio data." }, 502);
  }
  return json({ ok: true, audioBase64, mimeType: "audio/wav", model: "gemini-3.8-flash-tts" });
});

Deno.serve((req: Request) => req.method === "OPTIONS"
  ? new Response("ok", { headers })
  : handler(req));
