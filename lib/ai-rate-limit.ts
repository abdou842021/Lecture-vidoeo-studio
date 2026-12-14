/**
 * Per-instance IP rate limiter for the expensive public AI routes.
 *
 * The studio UI routes (analyze, beautify, slides, study-pack, storyboard,
 * auto-produce, assistant, extract) are intentionally unauthenticated for
 * same-origin browser use, but on a public deployment anyone could burn
 * the owner's provider quota with repeated calls. These limits mirror the
 * existing per-route patterns (media search, TTS, image generation) and
 * fail soft: legitimate use is a handful of calls per minute, abuse hits
 * 429 quickly. State is per server instance, like the existing limiters.
 */

const buckets = new Map<string, number[]>();

export function clientIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

export function allowAiRequest(key: string, limit: number, windowMs = 60_000): boolean {
  const now = Date.now();
  const recent = (buckets.get(key) ?? []).filter((time) => now - time < windowMs);
  if (recent.length >= limit) {
    buckets.set(key, recent);
    return false;
  }
  recent.push(now);
  buckets.set(key, recent);
  if (buckets.size > 5000) {
    for (const [bucketKey, times] of buckets) {
      if (!times.some((time) => now - time < windowMs)) buckets.delete(bucketKey);
    }
  }
  return true;
}
