import { NextRequest, NextResponse } from "next/server";
import { readBridgeEvents } from "@/lib/bridge-audit";
import { requireBridgeAuth } from "@/lib/bridge-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const denied = requireBridgeAuth(request);
  if (denied) return denied;

  const rawLimit = Number(request.nextUrl.searchParams.get("limit") ?? "100");
  const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(500, Math.round(rawLimit))) : 100;
  const logs = await readBridgeEvents(limit);
  return NextResponse.json({ logs });
}
