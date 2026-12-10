import { NextRequest, NextResponse } from "next/server";
import { guardSameOriginRateLimit } from "@/lib/request-guard";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const guard = guardSameOriginRateLimit(request, "unsplash-download", 30, 60 * 60 * 1000);
  if (guard) return guard;
  const key = process.env.UNSPLASH_ACCESS_KEY;
  if (!key) return NextResponse.json({ error: "Unsplash API is not configured." }, { status: 503 });
  try {
    const body = await request.json();
    const raw = typeof body?.downloadLocation === "string" ? body.downloadLocation : "";
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" || parsed.hostname !== "api.unsplash.com" ||
        !/^\/photos\/[A-Za-z0-9_-]+\/download\/?$/.test(parsed.pathname)) {
      return NextResponse.json({ error: "Invalid Unsplash download event URL." }, { status: 400 });
    }
    const response = await fetch(parsed.toString(), {
      headers: { Authorization: "Client-ID " + key, "Accept-Version": "v1" },
      signal: AbortSignal.timeout(8000),
      cache: "no-store"
    });
    if (!response.ok) return NextResponse.json({ error: "Could not register the Unsplash download event." }, { status: 502 });
    return NextResponse.json({ tracked: true });
  } catch {
    return NextResponse.json({ error: "Invalid download tracking request." }, { status: 400 });
  }
}
