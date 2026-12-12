import { NextRequest, NextResponse } from "next/server";
import { searchFreeMedia } from "@/lib/media-search";

export const runtime = "nodejs";
export const revalidate = 0;

const requests = new Map<string, number[]>();

function allowedRequest(ip: string) {
  const now = Date.now();
  const recent = (requests.get(ip) || []).filter((time) => now - time < 60_000);
  if (recent.length >= 30) return false;
  recent.push(now);
  requests.set(ip, recent);
  return true;
}

export async function GET(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!allowedRequest(ip)) {
    return NextResponse.json({ error: "Too many searches. Please wait a minute and try again." }, { status: 429 });
  }

  const query = (request.nextUrl.searchParams.get("q") || "").replace(/\s+/g, " ").trim().slice(0, 100);
  if (query.length < 2) {
    return NextResponse.json({ error: "Enter at least two characters to search." }, { status: 400 });
  }

  const requestedRatio = request.nextUrl.searchParams.get("ratio");
  const aspectRatio = requestedRatio === "9:16" || requestedRatio === "1:1" ? requestedRatio : "16:9";

  try {
    const payload = await searchFreeMedia(query, aspectRatio);
    return NextResponse.json(payload, { headers: { "Cache-Control": "private, max-age=300" } });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Media search failed." },
      { status: 502 }
    );
  }
}
