import { NextRequest, NextResponse } from "next/server";
import { guardSameOriginRateLimit } from "@/lib/request-guard";
import { generateCloudflareImage } from "@/lib/media-matcher";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;


export async function POST(request: NextRequest) {
  const guard = guardSameOriginRateLimit(request, "image", 12, 60 * 60 * 1000);
  if (guard) return guard;
  try {
    const body = await request.json();
    const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
    const { buffer, imageId } = await generateCloudflareImage(prompt);

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Content-Length": String(buffer.byteLength),
        "Cache-Control": "private, no-store",
        "X-Image-Provider": "Cloudflare Workers AI",
        "X-Image-Model": "@cf/black-forest-labs/flux-1-schnell",
        "X-Generated-Image-Id": imageId,
        "X-Generated-Image-Url": `/api/media/generated/${imageId}`
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Image generation failed.";
    const status = message.includes("not configured") ? 503 : message.includes("Describe the visual") ? 400 : 502;
    return NextResponse.json({ error: message }, { status });
  }
}
