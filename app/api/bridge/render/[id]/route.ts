import { NextRequest, NextResponse } from "next/server";
import { requireBridgeAuth } from "@/lib/bridge-auth";
import { getRenderJob, publicJob } from "@/lib/render-jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const denied = requireBridgeAuth(request);
  if (denied) return denied;

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid render job ID." }, { status: 400 });
  }
  const job = await getRenderJob(id);
  if (!job) {
    return NextResponse.json({ error: "Render job not found." }, { status: 404 });
  }
  return NextResponse.json({
    ...publicJob(job),
    downloadUrl: job.status === "completed" ? `/api/bridge/render/${id}/download` : null
  });
}
