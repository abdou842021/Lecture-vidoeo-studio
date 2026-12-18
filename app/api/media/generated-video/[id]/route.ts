import { NextRequest, NextResponse } from "next/server";
import { readGeneratedVideo } from "@/lib/asset-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const video = await readGeneratedVideo(id);
  if (!video) {
    return NextResponse.json({ error: "Generated video not found or expired." }, { status: 404 });
  }
  return new NextResponse(new Uint8Array(video), {
    headers: {
      "Content-Type": "video/mp4",
      "Content-Length": String(video.byteLength),
      "Cache-Control": "private, max-age=3600"
    }
  });
}
