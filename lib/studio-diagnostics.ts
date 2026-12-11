export type DiagnosticState = "ready" | "missing" | "blocked" | "error";
export type DiagnosticItem = { id: string; label: string; state: DiagnosticState; detail: string };
export function classifyProbeStatus(status?: number): DiagnosticState {
  if (status === 400 || (status !== undefined && status >= 200 && status < 300)) return "ready";
  if (status === 404 || status === 503) return "missing";
  if (status === 401 || status === 403) return "blocked";
  return "error";
}
export function inspectServerConfiguration(env: NodeJS.ProcessEnv = process.env): DiagnosticItem[] {
  const groq = Boolean(env.GROQ_API_KEY);
  const gemini = Boolean(env.GEMINI_API_KEY);
  const grok = Boolean(env.GROK_API_KEY || env.XAI_API_KEY);
  return [
    { id: "ai-groq", label: "Groq AI", state: groq ? "ready" : "missing", detail: groq ? "Server key is configured; live provider access has not been tested." : "GROQ_API_KEY is not configured." },
    { id: "ai-gemini", label: "Gemini AI", state: gemini ? "ready" : "missing", detail: gemini ? "Server key is configured; live provider access has not been tested." : "GEMINI_API_KEY is not configured." },
    { id: "ai-grok", label: "Grok AI", state: grok ? "ready" : "missing", detail: grok ? "Server key is configured; live provider access has not been tested." : "GROK_API_KEY or XAI_API_KEY is not configured." },
    { id: "render-data", label: "Persistent render storage", state: env.RENDER_DATA_DIR ? "ready" : "missing", detail: env.RENDER_DATA_DIR ? "RENDER_DATA_DIR is set; write access is not verified by this configuration check." : "RENDER_DATA_DIR is not set. Temporary storage may be lost when the host restarts." },
    { id: "node-runtime", label: "Server runtime", state: "ready", detail: "Node.js server routes are available." }
  ];
}
