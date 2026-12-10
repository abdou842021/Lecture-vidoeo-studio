import { NextRequest, NextResponse } from "next/server";

type RateBucket = { timestamps: number[] };
declare global {
  // Best-effort per-process protection. Use a shared edge/Redis limiter for multi-instance deployments.
  var __lectureStudioRequestLimits: Map<string, RateBucket> | undefined;
}

function requestIp(request: NextRequest): string {
  return request.headers.get("x-real-ip")?.trim()
    || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    || "unknown";
}

function sameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  const proto = request.headers.get("x-forwarded-proto") || new URL(request.url).protocol.replace(":", "");
  if (!host || !["http", "https"].includes(proto)) return false;
  try {
    return new URL(origin).origin === `${proto}://${host}`;
  } catch {
    return false;
  }
}

/**
 * Rejects cross-origin browser requests and applies a per-IP, per-bucket
 * request budget before expensive parsing, AI, TTS, image or render work.
 * This in-memory limiter is intentionally a first layer, not a distributed
 * security boundary; production multi-instance deployments need shared limits.
 */
export function guardSameOriginRateLimit(
  request: NextRequest,
  bucket: string,
  limit: number,
  windowMs: number
): NextResponse | null {
  if (!sameOrigin(request)) {
    return NextResponse.json(
      { error: "Cross-origin requests are not allowed." },
      { status: 403 }
    );
  }

  const limits = globalThis.__lectureStudioRequestLimits ??= new Map<string, RateBucket>();
  const now = Date.now();
  const key = `${bucket}:${requestIp(request)}`;
  const recent = (limits.get(key)?.timestamps ?? []).filter((time) => now - time < windowMs);
  if (recent.length >= limit) {
    const retryAfter = Math.max(1, Math.ceil((windowMs - (now - recent[0])) / 1000));
    return NextResponse.json(
      { error: "Request limit reached. Please wait before trying again." },
      { status: 429, headers: { "Retry-After": String(retryAfter), "Cache-Control": "no-store" } }
    );
  }

  recent.push(now);
  limits.set(key, { timestamps: recent });
  if (limits.size > 2000) {
    for (const [entryKey, entry] of limits) {
      const fresh = entry.timestamps.filter((time) => now - time < windowMs);
      if (fresh.length) limits.set(entryKey, { timestamps: fresh });
      else limits.delete(entryKey);
    }
  }
  return null;
}
