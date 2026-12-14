export type AIResult = { text: string; provider: "Groq" | "Gemini" | "Grok"; model: string };

export type ProviderName = "groq" | "gemini" | "grok";

type GenerateOptions = {
  system: string;
  user: string;
  temperature?: number;
  json?: boolean;
  timeoutMs?: number;
  providerOrder?: ProviderName[];
};

type ProviderConfig = {
  name: AIResult["provider"];
  key?: string;
  model: string;
};

const PROVIDER_NAMES: ProviderName[] = ["groq", "gemini", "grok"];

function parseProviderOrder(value: string | undefined): ProviderName[] {
  return (value || "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter((item): item is ProviderName => PROVIDER_NAMES.includes(item as ProviderName));
}

/**
 * Provider order for lecture analysis and segmentation (chunk analysis,
 * storyboard/director planning, beautify, slides, study pack):
 * Grok first, then the configured AI_PROVIDER_ORDER chain, then any
 * remaining providers. Grok stays first even if the env order changes,
 * while every other configured provider remains an automatic fallback.
 */
export function lectureProviderOrder(): ProviderName[] {
  const configured = parseProviderOrder(process.env.AI_PROVIDER_ORDER);
  return [...new Set<ProviderName>(["grok", ...configured, ...PROVIDER_NAMES])];
}

function providers(order?: ProviderName[]): ProviderConfig[] {
  const available: Record<string, ProviderConfig> = {
    groq: { name: "Groq", key: process.env.GROQ_API_KEY, model: process.env.GROQ_MODEL || "llama-3.1-8b-instant" },
    gemini: { name: "Gemini", key: process.env.GEMINI_API_KEY, model: process.env.GEMINI_MODEL || "gemini-3.8-flash" },
    grok: { name: "Grok", key: process.env.GROK_API_KEY || process.env.XAI_API_KEY, model: process.env.GROK_MODEL || process.env.XAI_MODEL || "grok-3" }
  };
  const envOrder = parseProviderOrder(process.env.AI_PROVIDER_ORDER);
  const resolvedOrder: ProviderName[] = order?.length ? order : (envOrder.length ? envOrder : ["grok", "groq", "gemini"]);
  return resolvedOrder.map((name) => available[name]).filter((item): item is ProviderConfig => Boolean(item?.key));
}

async function callOpenAICompatible(provider: ProviderConfig, options: GenerateOptions): Promise<string> {
  const endpoint = provider.name === "Groq"
    ? "https://api.groq.com/openai/v1/chat/completions"
    : "https://api.x.ai/v1/chat/completions";
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${provider.key}` },
    body: JSON.stringify({
      model: provider.model,
      temperature: options.temperature ?? 0.2,
      ...(options.json ? { response_format: { type: "json_object" } } : {}),
      messages: [
        { role: "system", content: options.system },
        { role: "user", content: options.user }
      ]
    }),
    signal: AbortSignal.timeout(options.timeoutMs ?? 90_000)
  });
  const data = await response.json().catch(() => null);
  const errorObject = (data as any)?.error;
  const errorText = typeof errorObject === "string" ? errorObject : errorObject?.message || (data as any)?.message || (data as any)?.detail;
  if (!response.ok) throw new Error(typeof errorText === "string" && errorText ? errorText.slice(0, 240) : `${provider.name} returned HTTP ${response.status}.`);
  const text = data?.choices?.[0]?.message?.content;
  if (typeof text !== "string" || !text.trim()) throw new Error(`${provider.name} returned an empty response.`);
  return text.trim();
}

async function callGemini(provider: ProviderConfig, options: GenerateOptions): Promise<string> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(provider.model)}:generateContent`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": provider.key || "" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: options.system }] },
      contents: [{ role: "user", parts: [{ text: options.user }] }],
      generationConfig: {
        temperature: options.temperature ?? 0.2,
        maxOutputTokens: 8192,
        ...(options.json ? { responseMimeType: "application/json" } : {})
      }
    }),
    signal: AbortSignal.timeout(options.timeoutMs ?? 90_000)
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error?.message || `Gemini returned HTTP ${response.status}.`);
  const text = data?.candidates?.[0]?.content?.parts
    ?.map((part: { text?: string }) => typeof part.text === "string" ? part.text : "")
    .join("").trim();
  if (!text) throw new Error("Gemini returned an empty response or stopped before producing text.");
  return text;
}

/**
 * Tries configured providers in order. Keys remain server-side. The default
 * order prioritizes free-tier providers and only falls back to Grok when set.
 */
export async function generateWithFallback(options: GenerateOptions): Promise<AIResult> {
  const configured = providers(options.providerOrder);
  if (!configured.length) {
    throw new Error("No AI provider is configured. Add GROQ_API_KEY or GEMINI_API_KEY; XAI_API_KEY is also supported as a fallback.");
  }

  const failures: string[] = [];
  for (const provider of configured) {
    try {
      const text = provider.name === "Gemini"
        ? await callGemini(provider, options)
        : await callOpenAICompatible(provider, options);
      return { text, provider: provider.name, model: provider.model };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown provider error";
      failures.push(`${provider.name}: ${message.slice(0, 240)}`);
    }
  }
  throw new Error("All configured AI providers failed. " + failures.join(" | "));
}
