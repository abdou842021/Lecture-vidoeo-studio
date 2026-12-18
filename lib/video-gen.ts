import { saveGeneratedVideo } from "@/lib/asset-store";

/**
 * Optional AI video-clip generation (text-to-video), env-gated:
 *   VIDEO_GEN_API_URL   Base URL of an OpenAI-compatible video API
 *                       (POST {base}/v1/videos/generations, GET {base}/v1/videos/{id})
 *   VIDEO_GEN_API_KEY   Bearer key for that provider
 *   VIDEO_GEN_MODEL     Model id (default "wan2.1-t2v")
 * Without configuration every call is a no-op and stock media remains the
 * only source — the studio never depends on this tier.
 */
export function isVideoGenConfigured(): boolean {
  return Boolean((process.env.VIDEO_GEN_API_URL || "").trim() && (process.env.VIDEO_GEN_API_KEY || "").trim());
}

function baseUrl(): string {
  return (process.env.VIDEO_GEN_API_URL || "").trim().replace(/\/+$/, "");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function pickVideoUrl(payload: any): string | null {
  const candidates = [
    payload?.video_url,
    payload?.url,
    payload?.output?.url,
    payload?.output?.video_url,
    payload?.result?.url,
    payload?.result?.video_url
  ];
  for (const c of candidates) {
    if (typeof c === "string" && /^https?:\/\//i.test(c)) return c;
  }
  return null;
}

export async function generateSceneVideoClip(rawPrompt: string): Promise<{ videoId: string; url: string } | null> {
  if (!isVideoGenConfigured()) return null;
  const prompt = rawPrompt.replace(/\s+/g, " ").trim().slice(0, 1800);
  if (prompt.length < 8) return null;
  const key = (process.env.VIDEO_GEN_API_KEY || "").trim();
  const model = (process.env.VIDEO_GEN_MODEL || "wan2.1-t2v").trim();
  try {
    const created = await fetch(`${baseUrl()}/v1/videos/generations`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model, prompt, duration: 5 }),
      signal: AbortSignal.timeout(60_000)
    });
    if (!created.ok) {
      console.warn("Video generation create failed:", created.status);
      return null;
    }
    const payload: any = await created.json().catch(() => null);
    let url = pickVideoUrl(payload);
    if (!url) {
      const taskId = payload?.id || payload?.task_id || payload?.request_id;
      if (!taskId) return null;
      const deadline = Date.now() + 180_000;
      while (Date.now() < deadline) {
        await sleep(5000);
        const poll = await fetch(`${baseUrl()}/v1/videos/${encodeURIComponent(String(taskId))}`, {
          headers: { Authorization: `Bearer ${key}` },
          signal: AbortSignal.timeout(30_000)
        }).catch(() => null);
        if (!poll?.ok) continue;
        const p: any = await poll.json().catch(() => null);
        const status = String(p?.status || p?.state || "").toLowerCase();
        url = pickVideoUrl(p);
        if (["failed", "error", "cancelled", "canceled"].includes(status)) return null;
        if (url && (["completed", "succeeded", "success", "done"].includes(status) || !status)) break;
      }
    }
    if (!url) return null;
    const download = await fetch(url, { signal: AbortSignal.timeout(120_000) });
    if (!download.ok) return null;
    const buffer = Buffer.from(await download.arrayBuffer());
    if (!buffer.byteLength || buffer.byteLength > 64 * 1024 * 1024) return null;
    const videoId = await saveGeneratedVideo(buffer);
    return { videoId, url: `/api/media/generated-video/${videoId}` };
  } catch {
    return null;
  }
}
