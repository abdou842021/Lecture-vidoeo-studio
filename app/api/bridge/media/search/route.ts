import { NextRequest, NextResponse } from "next/server";
import { requireBridgeAuth } from "@/lib/bridge-auth";
import { isRenderableMediaUrl, searchFreeMedia } from "@/lib/media-search";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const denied = requireBridgeAuth(request);
  if (denied) return denied;

  try {
    const body = await request.json();
    const query = typeof body?.query === "string" ? body.query.trim() : "";
    if (query.length < 2) {
      return NextResponse.json({ error: "Provide a search query of at least 2 characters." }, { status: 400 });
    }
    const payload = await searchFreeMedia(query);
    return NextResponse.json({
      providers: payload.providers,
      results: payload.results.map((item) => ({
        ...item,
        renderReady: isRenderableMediaUrl(item.mediaUrl)
      }))
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Media search failed." },
      { status: 502 }
    );
  }
}
