import { NextRequest, NextResponse } from "next/server";
import { guardSameOriginRateLimit } from "@/lib/request-guard";
import { cancelRender } from "@/lib/render-jobs";

export const runtime = "nodejs";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Invalid render job ID." }, { status: 400 });
  if (!cancelRender(id)) return NextResponse.json({ error: "This render job is not running or no longer exists." }, { status: 409 });
  return NextResponse.json({ cancelled: true });
}
