import { NextRequest, NextResponse } from "next/server";
import { readTtsAudio } from "@/lib/asset-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const item = await readTtsAudio(id);
  if (!item) {
    return NextResponse.json({ error: "Generated narration audio not found or expired." }, { status: 404 });
  }
  return new NextResponse(new Uint8Array(item.buffer), {
    headers: {
      "Content-Type": item.meta?.mimeType || "audio/mpeg",
      "Content-Length": String(item.buffer.byteLength),
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=3600"
    }
  });
}
