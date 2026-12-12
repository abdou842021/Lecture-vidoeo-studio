import { NextRequest, NextResponse } from "next/server";
import { generateCloudflareImage } from "@/lib/media-matcher";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

declare global {
  // Per-instance abuse guard; production-wide limits should also be enforced at the edge.
  var __lectureImageRequests: Map<string, number[]> | undefined;
}

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  const proto = request.headers.get("x-forwarded-proto") || new URL(request.url).protocol.replace(":", "");
  return Boolean(origin && host && origin === proto + "://" + host);
}

function mayGenerate(ip: string) {
  const requests = globalThis.__lectureImageRequests ??= new Map<string, number[]>();
  const now = Date.now();
  const recent = (requests.get(ip) ?? []).filter((time) => now - time < 60 * 60 * 1000);
  if (recent.length >= 12) return false;
  recent.push(now);
  requests.set(ip, recent);
  if (requests.size > 1000) {
    for (const [key, times] of requests) {
      if (!times.some((time) => now - time < 60 * 60 * 1000)) requests.delete(key);
    }
  }
  return true;
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin image generation is not allowed." }, { status: 403 });
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!mayGenerate(ip)) {
    return NextResponse.json({ error: "Image generation limit reached for this connection. Try again later." }, { status: 429 });
  }

  try {
    const body = await request.json();
    const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
    const requestedRatio = body?.aspectRatio;
    const aspectRatio = requestedRatio === "9:16" || requestedRatio === "1:1" ? requestedRatio : "16:9";
    const { buffer, imageId } = await generateCloudflareImage(prompt, aspectRatio);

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
