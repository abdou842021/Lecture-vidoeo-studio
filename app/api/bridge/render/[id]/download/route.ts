import { NextRequest, NextResponse } from "next/server";
import { Readable } from "node:stream";
import { requireBridgeAuth } from "@/lib/bridge-auth";
import { readRenderedVideoStream } from "@/lib/render-jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function slugifyProjectName(name: string): string {
  // Strip a caller-supplied trailing ".mp4" first, otherwise the dot
  // becomes "-" and the route appends a second extension ("-mp4.mp4").
  const slug = name.trim().replace(/\.mp4$/i, "")
    .replace(/[^\w\- ]+/g, " ")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 80)
    .replace(/^-+|-+$/g, "");
  return slug || "lecture-video";
}

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const denied = requireBridgeAuth(request);
  if (denied) return denied;

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid render job ID." }, { status: 400 });
  }

  const range = request.headers.get("range");
  const result = await readRenderedVideoStream(id, range);
  if (!result) {
    return NextResponse.json({ error: "The MP4 is not ready or the render job has expired." }, { status: 404 });
  }

  const projectName = new URL(request.url).searchParams.get("name") || "";
  const filename = `${slugifyProjectName(projectName)}.mp4`;

  const headers: Record<string, string> = {
    "Content-Type": "video/mp4",
    "Content-Length": String(result.end - result.start + 1),
    "Content-Disposition": `attachment; filename="${filename}"`,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-store"
  };
  if (result.contentRange) headers["Content-Range"] = result.contentRange;

  const body = Readable.toWeb(result.stream) as unknown as BodyInit;
  return new NextResponse(body, { status: result.status, headers });
}
