import { NextRequest, NextResponse } from "next/server";
import { requireBridgeAuth } from "@/lib/bridge-auth";
import { cancelRender } from "@/lib/render-jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const denied = requireBridgeAuth(request);
  if (denied) return denied;

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid render job ID." }, { status: 400 });
  }
  if (!cancelRender(id)) {
    return NextResponse.json({ error: "This render job is not running or no longer exists." }, { status: 409 });
  }
  return NextResponse.json({ cancelled: true, id });
}
