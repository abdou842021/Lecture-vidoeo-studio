import { NextRequest, NextResponse } from "next/server";
import { readGeneratedImage } from "@/lib/asset-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const image = await readGeneratedImage(id);
  if (!image) {
    return NextResponse.json({ error: "Generated image not found or expired." }, { status: 404 });
  }
  return new NextResponse(new Uint8Array(image), {
    headers: {
      "Content-Type": "image/png",
      "Content-Length": String(image.byteLength),
      "Cache-Control": "private, max-age=3600"
    }
  });
}
