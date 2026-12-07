import { NextRequest, NextResponse } from "next/server";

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
  if (recent.length >= 8) return false;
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

  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!accountId || !token) {
    return NextResponse.json({ error: "Cloudflare Workers AI is not configured on the server." }, { status: 503 });
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!mayGenerate(ip)) {
    return NextResponse.json({ error: "Image generation limit reached for this connection. Try again later." }, { status: 429 });
  }

  try {
    const body = await request.json();
    const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
    if (prompt.length < 8 || prompt.length > 1800) {
      return NextResponse.json({ error: "Describe the visual in 8 to 1,800 characters." }, { status: 400 });
    }

    const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/@cf/black-forest-labs/flux-1-schnell`;
    const upstream = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ prompt }),
      signal: AbortSignal.timeout(55_000)
    });

    if (!upstream.ok) {
      const details = await upstream.text().catch(() => "");
      console.error("Cloudflare image generation failed:", upstream.status, details.slice(0, 600));
      return NextResponse.json(
        { error: upstream.status === 401 || upstream.status === 403
          ? "Cloudflare rejected the token. Check its Workers AI permissions."
          : `Cloudflare image generation failed (HTTP ${upstream.status}).` },
        { status: upstream.status === 429 ? 429 : 502 }
      );
    }

    const type = upstream.headers.get("content-type") || "";
    let bytes: ArrayBuffer;
    if (type.includes("application/json")) {
      const data = await upstream.json() as { result?: unknown };
      const encoded = typeof data.result === "string"
        ? data.result
        : typeof (data.result as { image?: unknown } | undefined)?.image === "string"
          ? (data.result as { image: string }).image
          : "";
      if (!encoded) throw new Error("Cloudflare returned an unexpected image response.");
      const base64 = encoded.replace(/^data:image\\/png;base64,/, "");
      bytes = Buffer.from(base64, "base64");
    } else {
      bytes = await upstream.arrayBuffer();
    }

    if (!bytes.byteLength || bytes.byteLength > 12 * 1024 * 1024) {
      throw new Error("The generated image was empty or exceeded the 12 MB response limit.");
    }

    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "private, no-store",
        "X-Image-Provider": "Cloudflare Workers AI",
        "X-Image-Model": "@cf/black-forest-labs/flux-1-schnell"
      }
    });
  } catch (error) {
    console.error("Image generation route failed:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Image generation failed." },
      { status: 502 }
    );
  }
}
