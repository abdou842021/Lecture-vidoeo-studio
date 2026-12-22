import { NextRequest, NextResponse } from "next/server";
import { recordBridgeEvent } from "@/lib/bridge-audit";
import { requireBridgeAuth } from "@/lib/bridge-auth";
import { readBridgeProject } from "@/lib/bridge-store";
import { RENDER_HOST_MESSAGE, activeRenderExists, mayStartRender, publicJob, renderUnavailableOnHost, startRender, validateProjectPayload } from "@/lib/render-jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const denied = requireBridgeAuth(request);
  if (denied) return denied;

  if (activeRenderExists()) {
    return NextResponse.json({ error: "Another render job is already in progress." }, { status: 409 });
  }
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "bridge";
  if (renderUnavailableOnHost()) return NextResponse.json({ error: RENDER_HOST_MESSAGE }, { status: 503 });
  if (!mayStartRender(ip)) {
    return NextResponse.json({ error: "Render limit reached. Try again later." }, { status: 429 });
  }

  try {
    const body = await request.json();
    let project: Record<string, any> | undefined;

    if (typeof body?.projectId === "string") {
      const record = await readBridgeProject(body.projectId);
      if (!record) return NextResponse.json({ error: "Bridge project not found." }, { status: 404 });
      project = JSON.parse(JSON.stringify(record.project)) as Record<string, any>;
    } else if (body?.project && typeof body.project === "object") {
      project = body.project as Record<string, any>;
    } else {
      return NextResponse.json({ error: "Provide projectId or project payload." }, { status: 400 });
    }

    // Per-render caption override (saved project setting wins unless the
    // caller explicitly overrides for this render only).
    if (typeof body?.showCaptions === "boolean") project.showCaptions = body.showCaptions;

    validateProjectPayload(project);
    const job = await startRender(project, new Map());
    await recordBridgeEvent("render.started", {
      renderId: job.id,
      ...(typeof body?.projectId === "string" ? { projectId: body.projectId } : {})
    });
    return NextResponse.json(
      {
        ...publicJob(job),
        statusUrl: `/api/bridge/render/${job.id}`,
        downloadUrl: null
      },
      { status: 202 }
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not start bridge render." },
      { status: 400 }
    );
  }
}
