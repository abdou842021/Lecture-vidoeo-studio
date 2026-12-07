import { NextRequest, NextResponse } from "next/server";
import { getRenderJob, publicJob } from "@/lib/render-jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Invalid render job ID." }, { status: 400 });
  const job = await getRenderJob(id);
  if (!job) return NextResponse.json({ error: "Render job not found. The server may have restarted; start a new export." }, { status: 404 });
  return NextResponse.json({ ...publicJob(job), downloadUrl: job.status === "completed" ? "/api/video/render/" + id + "/download" : null });
}
