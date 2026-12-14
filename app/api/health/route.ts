import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Lightweight, unauthenticated liveness probe for hosting health checks and
 * MCP clients. It exposes no project data, keys, or provider configuration.
 */
export async function GET() {
  return NextResponse.json({
    status: "ok",
    service: "lecture-video-studio",
    rendering: !process.env.VERCEL,
    time: new Date().toISOString(),
    uptimeSec: Math.round(process.uptime())
  });
}

export async function HEAD() {
  return new NextResponse(null, { status: 200 });
}
