export type AIResult = { text: string; provider: "Groq" | "Gemini" | "Grok" | "OpenRouter" | "Local LLM"; model: string };

export type ProviderName = "groq" | "gemini" | "grok" | "openrouter" | "local";

type GenerateOptions = {
  system: string;
  user: string;
  temperature?: number;
  json?: boolean;
  timeoutMs?: number;
  maxTokens?: number;
  providerOrder?: ProviderName[];
  // Wall-clock deadline (epoch ms): every attempt/retry is capped to the
  // remaining budget so a route's provider loop can never overrun its
  // platform maxDuration and get killed mid-response (local fallbacks
  // then take over instead of a platform 504).
  deadlineAt?: number;
};

type ProviderConfig = {
  name: AIResult["provider"];
  key?: string;
  model: string;
  baseUrl?: string;
};

// "local" is an OpenAI-compatible local LLM server (Ollama, LM Studio,
// llama.cpp) reachable from the machine running this app — free, no key,
// no credits. It is last in the default chain: remote free tiers first,
// local model as the no-balance fallback, deterministic planner after that.
const PROVIDER_NAMES: ProviderName[] = ["groq", "gemini", "grok", "openrouter", "local"];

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
  const localBase = (process.env.LOCAL_LLM_BASE_URL || "").trim().replace(/\/+$/, "");
  const available: Record<string, ProviderConfig> = {
    groq: { name: "Groq", key: process.env.GROQ_API_KEY, model: process.env.GROQ_MODEL || "openai/gpt-oss-120b" },
    gemini: { name: "Gemini", key: process.env.GEMINI_API_KEY, model: process.env.GEMINI_MODEL || "gemini-3.8-flash" },
    grok: { name: "Grok", key: process.env.GROK_API_KEY || process.env.XAI_API_KEY, model: process.env.GROK_MODEL || process.env.XAI_MODEL || "grok-3" },
    // Presence of LOCAL_LLM_BASE_URL enables the local provider (key is a
    // sentinel so the configured-filter keeps it). Examples:
    // Ollama http://localhost:11434 · LM Studio http://localhost:1234 ·
    // llama.cpp http://localhost:8080. Only reachable when the app runs on
    // the same machine (or LAN) as the model server.
    local: localBase
      ? { name: "Local LLM", key: "local", model: process.env.LOCAL_LLM_MODEL || "llama3.1", baseUrl: localBase }
      : { name: "Local LLM", model: process.env.LOCAL_LLM_MODEL || "llama3.1" },
    // BYOK via OpenRouter: one key, many models (free variants are tightly
    // capped — 50 req/day — so treat it as a planning fallback, not bulk).
    openrouter: {
      name: "OpenRouter",
      key: process.env.OPENROUTER_API_KEY,
      model: process.env.OPENROUTER_MODEL || "deepseek/deepseek-chat-v3.1:free",
      baseUrl: (process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1").replace(/\/+$/, "")
    }
  };
  const envOrder = parseProviderOrder(process.env.AI_PROVIDER_ORDER);
  const resolvedOrder: ProviderName[] = order?.length ? order : (envOrder.length ? envOrder : ["grok", "groq", "gemini", "openrouter", "local"]);
  return resolvedOrder.map((name) => available[name]).filter((item): item is ProviderConfig => Boolean(item?.key));
}

function openAiBase(baseUrl: string): string {
  const trimmed = baseUrl.replace(/\/+$/, "");
  return trimmed.endsWith("/v1") ? trimmed : `${trimmed}/v1`;
}

async function callOpenAICompatible(provider: ProviderConfig, options: GenerateOptions): Promise<string> {
  const endpoint = provider.name === "Local LLM" || provider.name === "OpenRouter"
    ? `${openAiBase(provider.baseUrl || (provider.name === "OpenRouter" ? "https://openrouter.ai/api/v1" : "http://localhost:11434"))}/chat/completions`
    : provider.name === "Groq"
      ? "https://api.groq.com/openai/v1/chat/completions"
      : "https://api.x.ai/v1/chat/completions";
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${provider.key}` },
    body: JSON.stringify({
      model: provider.model,
      temperature: options.temperature ?? 0.2,
      ...(options.json ? { response_format: { type: "json_object" } } : {}),
      ...(options.maxTokens ? { max_tokens: options.maxTokens } : {}),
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
        maxOutputTokens: Math.min(options.maxTokens ?? 8192, 8192),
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
    throw new Error("No AI provider is configured. Add GROQ_API_KEY or GEMINI_API_KEY, or run a local model (Ollama/LM Studio) and set LOCAL_LLM_BASE_URL + LOCAL_LLM_MODEL for free local AI.");
  }

  const failures: string[] = [];
  const cleanMessage = (message: string) => {
    const cleaned = message.replace(/\borg_[A-Za-z0-9]+/g, "org").replace(/\s+/g, " ").trim();
    if (cleaned.length <= 240) return cleaned;
    const cut = cleaned.slice(0, 240);
    return cut.slice(0, Math.max(0, cut.lastIndexOf(" "))).trim();
  };
  const remainingMs = () => options.deadlineAt ? options.deadlineAt - Date.now() : Number.POSITIVE_INFINITY;
  const attemptOptions = (): GenerateOptions => ({
    ...options,
    timeoutMs: Math.min(options.timeoutMs ?? 90_000, Math.max(1, remainingMs()))
  });
  for (const provider of configured) {
    if (remainingMs() <= 0) {
      failures.push("route deadline exceeded before trying remaining providers");
      break;
    }
    const attempt = () => provider.name === "Gemini"
      ? callGemini(provider, attemptOptions())
      : callOpenAICompatible(provider, attemptOptions());
    try {
      const text = await attempt();
      return { text, provider: provider.name, model: provider.model };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown provider error";
      // Rate limits (Groq TPM bursts, Gemini demand spikes) are often
      // transient: the provider usually states its own retry delay. Honour
      // it once (capped) before moving on, instead of abandoning the
      // provider on the first 429.
      const waitMatch = /try again in ([\d.]+)\s*s/i.exec(message);
      const retryable = waitMatch || (/rate limit|too many requests|high demand|resource_exhausted/i.test(message) ? null : undefined);
      if (retryable !== undefined) {
        const waitMs = Math.min(12, waitMatch ? Number.parseFloat(waitMatch[1]) || 3 : 3) * 1000 + 400;
        if (waitMs > remainingMs()) {
          failures.push(`${provider.name}: deadline exceeded during rate-limit retry`);
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, waitMs));
        try {
          const text = await attempt();
          return { text, provider: provider.name, model: provider.model };
        } catch (retryError) {
          const retryMessage = retryError instanceof Error ? retryError.message : "Unknown provider error";
          failures.push(`${provider.name}: ${cleanMessage(retryMessage)}`);
          continue;
        }
      }
      failures.push(`${provider.name}: ${cleanMessage(message)}`);
    }
  }
  throw new Error("All configured AI providers failed. " + failures.join(" | "));
}
