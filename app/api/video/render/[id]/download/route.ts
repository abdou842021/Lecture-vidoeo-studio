import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { NextRequest, NextResponse } from "next/server";
import { getRenderedVideoFile } from "@/lib/render-jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Invalid render job ID." }, { status: 400 });
  const video = await getRenderedVideoFile(id);
  if (!video) return NextResponse.json({ error: "The MP4 is not ready or the render job has expired." }, { status: 404 });
  const stream = Readable.toWeb(createReadStream(video.path)) as ReadableStream<Uint8Array>;
  return new NextResponse(stream, {
    headers: {
      "Content-Type": "video/mp4",
      "Content-Length": String(video.size),
      "Content-Disposition": 'attachment; filename="lecture-video.mp4"',
      "Cache-Control": "private, no-store"
    }
  });
}
