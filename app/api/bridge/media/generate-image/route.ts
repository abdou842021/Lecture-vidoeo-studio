import { NextRequest, NextResponse } from "next/server";
import { recordBridgeEvent } from "@/lib/bridge-audit";
import { requireBridgeAuth } from "@/lib/bridge-auth";
import { generateCloudflareImage } from "@/lib/media-matcher";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(request: NextRequest) {
  const denied = requireBridgeAuth(request);
  if (denied) return denied;

  try {
    const body = await request.json().catch(() => null);
    const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
    if (prompt.length < 8 || prompt.length > 1800) {
      return NextResponse.json({ error: "Provide an image prompt between 8 and 1,800 characters." }, { status: 400 });
    }
    const { imageId } = await generateCloudflareImage(prompt);
    await recordBridgeEvent("image.generated", { detail: imageId });
    return NextResponse.json({
      imageId,
      imageUrl: `/api/media/generated/${imageId}`,
      provider: "Cloudflare Workers AI",
      model: "@cf/black-forest-labs/flux-1-schnell"
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Image generation failed.";
    const status = message.includes("not configured") ? 503 : message.includes("Describe the visual") ? 400 : 502;
    return NextResponse.json({ error: message }, { status });
  }
}
