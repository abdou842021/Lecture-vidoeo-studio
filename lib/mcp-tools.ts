import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

/**
 * Shared Lecture Video Studio MCP tool definitions (18 tools), used by the
 * remote HTTP endpoint at /api/mcp so ChatGPT Apps/Connectors (and any MCP
 * client) can drive the studio exactly like the stdio server in
 * mcp-server/index.mjs does. Handlers call the same-origin Bridge REST API
 * with the server-configured key; the caller authenticates at the transport
 * layer (see app/api/mcp/route.ts).
 */
export function createLectureMcpServer(opts: { baseUrl: string; bridgeKey: string; toolBudgetMs?: number }) {
  const BASE_URL = opts.baseUrl.replace(/\/+$/, "");
  // Hosted HTTP endpoint only: a per-request wall-clock budget aligned to
  // the platform maxDuration (minus margin). The stdio server passes no
  // budget and honors full-length waits locally.
  const budgetDeadline = opts.toolBudgetMs ? Date.now() + opts.toolBudgetMs : null;

  async function bridgeFetch(pathname: string, options: { method?: string; body?: unknown; timeoutMs?: number } = {}) {
    let timeoutMs = options.timeoutMs ?? 180_000;
    if (budgetDeadline) timeoutMs = Math.max(1_000, Math.min(timeoutMs, budgetDeadline - Date.now()));
    const response = await fetch(`${BASE_URL}${pathname}`, {
      method: options.method || "GET",
      headers: {
        Authorization: `Bearer ${opts.bridgeKey}`,
        ...(options.body ? { "Content-Type": "application/json" } : {})
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: AbortSignal.timeout(timeoutMs)
    });
    const text = await response.text();
    let parsed: any = null;
    try { parsed = text ? JSON.parse(text) : null; } catch { parsed = null; }
    if (!response.ok) {
      const detail = parsed?.error || text.slice(0, 500) || response.statusText;
      throw new Error(`Lecture Studio bridge ${options.method || "GET"} ${pathname} failed (HTTP ${response.status}): ${detail}`);
    }
    return parsed;
  }

  function textResult(value: unknown) {
    return {
      content: [{ type: "text" as const, text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }]
    };
  }

  function absoluteUrl(maybePath: unknown): string | null {
    if (!maybePath || typeof maybePath !== "string") return null;
    return maybePath.startsWith("http://") || maybePath.startsWith("https://") ? maybePath : `${BASE_URL}${maybePath}`;
  }

  function sleep(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function waitForRender(renderId: string, waitSeconds: number) {
    const requestedMs = Math.max(0, waitSeconds) * 1000;
    const cappedMs = budgetDeadline ? Math.min(requestedMs, Math.max(0, budgetDeadline - Date.now())) : requestedMs;
    const truncated = cappedMs < requestedMs;
    const deadline = Date.now() + cappedMs;
    let last: any = null;
    while (Date.now() <= deadline) {
      last = await bridgeFetch(`/api/bridge/render/${renderId}`);
      if (["completed", "failed", "cancelled"].includes(last.status)) break;
      if (Date.now() >= deadline) break;
      await sleep(5000);
    }
    if (last) {
      last.downloadUrl = absoluteUrl(last.downloadUrl);
      if (truncated && !["completed", "failed", "cancelled"].includes(last.status)) {
        last.waitTruncated = true;
        last.note = `Hosted wait budget exhausted after ${Math.round(cappedMs / 1000)}s; render continues server-side — poll studio_render_status with renderId ${renderId}.`;
      }
    }
    return last;
  }

  const server = new McpServer({
    name: "lecture-video-studio",
    version: "1.2.0"
  });

  server.registerTool(
    "studio_status",
    {
      description: "Inspect Lecture Video Studio: configured AI providers (lecture work tries Grok first), free media sources, TTS voices, local fallbacks and bridge operations.",
      inputSchema: {}
    },
    async () => textResult(await bridgeFetch("/api/bridge/capabilities"))
  );

  server.registerTool(
    "studio_list_projects",
    {
      description: "List saved bridge projects (id, name, timestamps, scene count).",
      inputSchema: {}
    },
    async () => textResult(await bridgeFetch("/api/bridge/projects"))
  );

  server.registerTool(
    "studio_inspect_project",
    {
      description: "Read a saved bridge project in full (must be inspected before editing it).",
      inputSchema: { projectId: z.string().min(1).describe("Bridge project UUID") }
    },
    async ({ projectId }) => textResult(await bridgeFetch(`/api/bridge/projects/${encodeURIComponent(projectId)}`))
  );

  server.registerTool(
    "studio_review_project",
    {
      description: "Deterministic quality review (score 0-100, passed flag, summary counts, issues with suggestions). Provide projectId for a saved project or scenes for an unsaved one.",
      inputSchema: {
        projectId: z.string().min(1).optional().describe("Saved bridge project UUID"),
        scenes: z.array(z.unknown()).optional().describe("Unsaved scenes to review")
      }
    },
    async ({ projectId, scenes }) => {
      if (projectId) return textResult(await bridgeFetch(`/api/bridge/projects/${encodeURIComponent(projectId)}/review`));
      if (Array.isArray(scenes)) return textResult(await bridgeFetch("/api/bridge/quality-review", { method: "POST", body: { scenes } }));
      throw new Error("Provide either projectId or scenes.");
    }
  );

  server.registerTool(
    "studio_create_video",
    {
      description: "Create a complete educational video project from a prompt, from lectureText (analyzed and segmented - Grok first when configured, local deterministic planning otherwise), or from explicit scenes. Auto-attaches free stock media and synced neural voiceover unless disabled.",
      inputSchema: {
        prompt: z.string().optional().describe("Video command/topic (prompt-only creation requires an AI provider)"),
        lectureText: z.string().optional().describe("Full lecture/script text to convert into scenes"),
        name: z.string().optional().describe("Project name (explicit-scenes mode)"),
        scenes: z.array(z.unknown()).optional().describe("Explicit scenes instead of generation"),
        language: z.string().optional().describe("auto, ar, en, or fr"),
        voice: z.string().optional().describe("auto or a neural voice ID"),
        rate: z.string().optional().describe("Speech rate such as +0% (explicit-scenes mode)"),
        sceneCount: z.number().int().min(4).max(20).optional(),
        autoMedia: z.boolean().optional().default(true),
        autoVoice: z.boolean().optional().default(true),
        useAiImages: z.boolean().optional().default(false),
        showCaptions: z.boolean().optional().default(true),
        twoHostDialogue: z.boolean().optional().describe("Two-host conversational narration with alternating voices (NotebookLM-style Audio Overview)")
      }
    },
    async (args) => textResult(await bridgeFetch("/api/bridge/projects", { method: "POST", body: args, timeoutMs: 600_000 }))
  );

  server.registerTool(
    "studio_batch_create",
    {
      description: "Create up to 10 video projects in one batch (sequential). Each item takes prompt or lectureText like studio_create_video; returns per-item projectId/studioUrl or error.",
      inputSchema: {
        items: z.array(z.object({
          prompt: z.string().optional(),
          lectureText: z.string().optional(),
          language: z.string().optional(),
          voice: z.string().optional(),
          sceneCount: z.number().int().min(4).max(20).optional(),
          autoMedia: z.boolean().optional(),
          useAiImages: z.boolean().optional(),
          autoVoice: z.boolean().optional(),
          showCaptions: z.boolean().optional()
        })).min(1).max(10)
      }
    },
    async ({ items }) => textResult(await bridgeFetch("/api/bridge/batch", { method: "POST", body: { items }, timeoutMs: 900_000 }))
  );

  server.registerTool(
    "studio_update_project",
    {
      description: "Update a saved project: rename, replace scenes (full render-validated replacement), toggle captions, change aspect ratio or music volume. Invalid payloads are rejected and nothing is stored.",
      inputSchema: {
        projectId: z.string().min(1),
        name: z.string().optional(),
        scenes: z.array(z.unknown()).optional().describe("Complete replacement scene list"),
        showCaptions: z.boolean().optional(),
        aspectRatio: z.enum(["16:9", "9:16", "1:1"]).optional(),
        musicVolume: z.number().min(0).max(1).optional()
      }
    },
    async ({ projectId, ...patch }) =>
      textResult(await bridgeFetch(`/api/bridge/projects/${encodeURIComponent(projectId)}`, { method: "PATCH", body: patch }))
  );

  server.registerTool(
    "studio_delete_project",
    {
      description: "Delete a saved bridge project. Destructive: confirm must be exactly true.",
      inputSchema: {
        projectId: z.string().min(1),
        confirm: z.boolean().optional().describe("Must be true to actually delete")
      }
    },
    async ({ projectId, confirm }) => {
      if (confirm !== true) throw new Error("Refusing to delete without confirm=true. Inspect the project first, then call again with confirm: true.");
      return textResult(await bridgeFetch(`/api/bridge/projects/${encodeURIComponent(projectId)}`, { method: "DELETE" }));
    }
  );

  server.registerTool(
    "studio_search_media",
    {
      description: "Search free stock photos/videos (Wikimedia Commons, Openverse keyless; Pexels/Pixabay/Unsplash when configured) with license metadata.",
      inputSchema: { query: z.string().min(2).max(100) }
    },
    async ({ query }) => textResult(await bridgeFetch("/api/bridge/media/search", { method: "POST", body: { query } }))
  );

  server.registerTool(
    "studio_generate_image",
    {
      description: "Generate an AI image with Cloudflare Workers AI. Requires Cloudflare credentials on the studio server; otherwise use studio_search_media.",
      inputSchema: { prompt: z.string().min(8).max(1800) }
    },
    async ({ prompt }) => textResult(await bridgeFetch("/api/bridge/media/generate-image", { method: "POST", body: { prompt } }))
  );

  server.registerTool(
    "studio_generate_voice",
    {
      description: "Generate standalone neural voiceover audio with word-timed captions. Returns a stored audio URL, or base64 preview data when preview=true.",
      inputSchema: {
        text: z.string().min(1).max(30000),
        voice: z.string().optional(),
        rate: z.string().optional(),
        pitch: z.string().optional(),
        preview: z.boolean().optional()
      }
    },
    async (args) => textResult(await bridgeFetch("/api/bridge/tts", { method: "POST", body: args, timeoutMs: 600_000 }))
  );

  server.registerTool(
    "studio_render_video",
    {
      description: "Start MP4 rendering for a saved project (projectId) OR an ephemeral project payload (project with schemaVersion 1 and scenes) — provide exactly one. showCaptions optionally overrides captions for this render only. Optionally wait up to waitSeconds for completion (the hosted endpoint caps waits to its per-request budget and returns waitTruncated; keep polling studio_render_status) and return the final status plus an absolute download URL.",
      inputSchema: {
        projectId: z.string().min(1).optional(),
        project: z.record(z.string(), z.unknown()).optional().describe("Ephemeral full project payload (schemaVersion 1 + scenes); alternatively pass projectId of a saved project"),
        showCaptions: z.boolean().optional().describe("Per-render caption override; defaults to the project's own setting"),
        waitSeconds: z.number().int().min(0).max(900).optional().default(0)
      }
    },
    async ({ projectId, project, showCaptions, waitSeconds = 0 }) => {
      if (Boolean(projectId) === Boolean(project)) {
        throw new Error("Provide exactly one of projectId (saved project) or project (ephemeral payload).");
      }
      const body = project
        ? { project, ...(showCaptions !== undefined ? { showCaptions } : {}) }
        : { projectId, ...(showCaptions !== undefined ? { showCaptions } : {}) };
      const job = await bridgeFetch("/api/bridge/render", { method: "POST", body });
      if (!waitSeconds) {
        return textResult({ ...job, downloadUrl: absoluteUrl(job.downloadUrl) });
      }
      const final = await waitForRender(job.id, waitSeconds);
      return textResult(final ?? job);
    }
  );

  server.registerTool(
    "studio_render_status",
    {
      description: "Check an MP4 render job's progress/status and download URL.",
      inputSchema: { renderId: z.string().min(1) }
    },
    async ({ renderId }) => {
      const job = await bridgeFetch(`/api/bridge/render/${encodeURIComponent(renderId)}`);
      return textResult({ ...job, downloadUrl: absoluteUrl(job.downloadUrl) });
    }
  );

  server.registerTool(
    "studio_cancel_render",
    {
      description: "Cancel a running MP4 render job.",
      inputSchema: { renderId: z.string().min(1) }
    },
    async ({ renderId }) =>
      textResult(await bridgeFetch(`/api/bridge/render/${encodeURIComponent(renderId)}/cancel`, { method: "POST" }))
  );

  server.registerTool(
    "studio_recent_logs",
    {
      description: "Read recent AI Bridge audit events (project created/updated/deleted, renders started/cancelled, voiceovers and images generated). Secrets are never logged.",
      inputSchema: { limit: z.number().int().min(1).max(500).optional().default(100) }
    },
    async ({ limit = 100 }) => textResult(await bridgeFetch(`/api/bridge/logs?limit=${limit}`))
  );

  server.registerTool(
    "studio_health",
    {
      description: "Check that the Lecture Studio host is reachable and healthy. No bridge key is needed for this liveness probe.",
      inputSchema: {}
    },
    async () => {
      const response = await fetch(`${BASE_URL}/api/health`, { signal: AbortSignal.timeout(15_000) });
      const text = await response.text();
      let parsed: any = null;
      try { parsed = text ? JSON.parse(text) : null; } catch { parsed = null; }
      if (!response.ok) throw new Error(`Health check failed (HTTP ${response.status}): ${text.slice(0, 300)}`);
      return textResult({ baseUrl: BASE_URL, ...(parsed || { status: "ok" }) });
    }
  );

  server.registerTool(
    "studio_update_scene",
    {
      description: "Edit one scene in an existing project without resending the whole project. Fetches the project, merges `patch` into the scene matched by sceneId or sceneIndex, validates through PATCH, and returns the updated scene.",
      inputSchema: {
        projectId: z.string().min(1),
        sceneId: z.union([z.string(), z.number()]).optional(),
        sceneIndex: z.number().int().min(0).max(119).optional(),
        patch: z.record(z.string(), z.unknown())
      }
    },
    async ({ projectId, sceneId, sceneIndex, patch }) => {
      const record = await bridgeFetch(`/api/bridge/projects/${encodeURIComponent(projectId)}`);
      const scenes = Array.isArray(record?.project?.scenes) ? record.project.scenes : [];
      if (!scenes.length) throw new Error("This project has no scenes.");
      let index = -1;
      if (sceneId !== undefined) index = scenes.findIndex((scene: any) => String(scene.id) === String(sceneId));
      if (index < 0 && sceneIndex !== undefined) index = sceneIndex;
      if (index < 0 || index >= scenes.length) {
        throw new Error(`Scene not found. Provide a valid sceneId or sceneIndex between 0 and ${scenes.length - 1}.`);
      }
      const merged = scenes.map((scene: any, sceneIdx: number) => sceneIdx === index ? { ...scene, ...patch } : scene);
      const updated = await bridgeFetch(`/api/bridge/projects/${encodeURIComponent(projectId)}`, {
        method: "PATCH",
        body: { scenes: merged }
      });
      return textResult({
        projectId,
        sceneIndex: index,
        sceneId: updated.project.scenes[index]?.id,
        scenesCount: updated.scenesCount,
        scene: updated.project.scenes[index]
      });
    }
  );

  server.registerTool(
    "studio_produce_from_lecture",
    {
      description: "Autonomous workflow: create a video project from lecture text (analysis/segmentation: Grok first when configured, local deterministic planning otherwise; free stock media and neural voiceover), run the deterministic quality review, and optionally render and wait for the MP4. Returns projectId, studioUrl, review report and render status.",
      inputSchema: {
        lectureText: z.string().min(40),
        language: z.string().optional(),
        voice: z.string().optional(),
        sceneCount: z.number().int().min(4).max(20).optional(),
        autoMedia: z.boolean().optional().default(true),
        autoVoice: z.boolean().optional().default(true),
        showCaptions: z.boolean().optional().describe("Captions on/off for the created project (and its render)"),
        twoHostDialogue: z.boolean().optional().describe("Two-host conversational narration with alternating voices"),
        render: z.boolean().optional().default(false),
        waitSeconds: z.number().int().min(0).max(900).optional().default(180)
      }
    },
    async ({ lectureText, render = false, waitSeconds = 180, showCaptions, ...createArgs }) => {
      const steps: string[] = [];
      const created = await bridgeFetch("/api/bridge/projects", {
        method: "POST",
        body: { lectureText, ...createArgs, ...(showCaptions !== undefined ? { showCaptions } : {}) },
        timeoutMs: 600_000
      });
      steps.push("created project from lecture");
      const projectId = created.projectId;

      let review = null;
      try {
        review = await bridgeFetch(`/api/bridge/projects/${encodeURIComponent(projectId)}/review`);
        steps.push("ran quality review");
      } catch (error) {
        steps.push(`quality review failed: ${error instanceof Error ? error.message : String(error)}`);
      }

      let renderResult = null;
      if (render) {
        const job = await bridgeFetch("/api/bridge/render", {
          method: "POST",
          body: { projectId, ...(showCaptions !== undefined ? { showCaptions } : {}) }
        });
        steps.push("started MP4 render");
        renderResult = waitSeconds > 0 ? await waitForRender(job.id, waitSeconds) : { ...job, downloadUrl: absoluteUrl(job.downloadUrl) };
        steps.push(`render ${renderResult?.status || "started"}`);
      }

      return textResult({
        projectId,
        studioUrl: absoluteUrl(created.studioUrl?.startsWith("http") ? created.studioUrl : `/?bridgeProject=${projectId}&token=${created.viewToken}`),
        name: created.name,
        provider: created.provider,
        scenesCount: created.scenesCount,
        warnings: created.warnings ?? [],
        review,
        render: renderResult,
        steps
      });
    }
  );

  return server;
}
