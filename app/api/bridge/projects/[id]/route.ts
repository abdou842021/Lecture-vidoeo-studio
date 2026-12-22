import { NextRequest, NextResponse } from "next/server";
import { requireBridgeAuth, safeTokenEqual } from "@/lib/bridge-auth";
import { recordBridgeEvent } from "@/lib/bridge-audit";
import { deleteBridgeProject, readBridgeProject, updateBridgeProject } from "@/lib/bridge-store";
import { validateProjectPayload } from "@/lib/render-jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const record = await readBridgeProject(id);

  // Existence-oracle fix: auth is decided BEFORE any 404 disclosure.
  // Missing project + no valid credentials returns the SAME 401 as an
  // existing project with bad credentials, so unauthenticated callers
  // cannot probe which ids exist. 404 is reserved for authenticated
  // callers (valid Bearer), mirroring PATCH/DELETE below.
  const queryToken = request.nextUrl.searchParams.get("token");
  const validViewToken = record ? safeTokenEqual(queryToken, record.viewToken) : false;
  if (!validViewToken) {
    const denied = requireBridgeAuth(request);
    if (denied) return denied;
  }
  if (!record) {
    return NextResponse.json({ error: "Bridge project not found." }, { status: 404 });
  }

  return NextResponse.json({
    id: record.id,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    project: record.project
  });
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const denied = requireBridgeAuth(request);
  if (denied) return denied;

  const { id } = await context.params;
  const record = await readBridgeProject(id);
  if (!record) {
    return NextResponse.json({ error: "Bridge project not found." }, { status: 404 });
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Provide a JSON object with fields to update (name, scenes, showCaptions, aspectRatio, or musicVolume)." }, { status: 400 });
    }

    const candidate: Record<string, any> = JSON.parse(JSON.stringify(record.project));
    if (typeof body.name === "string" && body.name.trim()) candidate.name = body.name.trim().slice(0, 200);
    if (typeof body.showCaptions === "boolean") candidate.showCaptions = body.showCaptions;
    if (typeof body.aspectRatio === "string" && ["16:9", "9:16", "1:1"].includes(body.aspectRatio)) candidate.aspectRatio = body.aspectRatio;
    if (typeof body.musicVolume === "number" && Number.isFinite(body.musicVolume)) candidate.musicVolume = Math.max(0, Math.min(1, body.musicVolume));
    if (body.scenes !== undefined) {
      if (!Array.isArray(body.scenes) || body.scenes.length < 1 || body.scenes.length > 120) {
        return NextResponse.json({ error: "Scenes must be an array of 1 to 120 scenes." }, { status: 400 });
      }
      candidate.scenes = body.scenes;
    }

    // Full render-validation before persisting: nothing invalid is stored,
    // and the stored project stays renderable exactly as read back.
    validateProjectPayload(candidate);
    const updated = await updateBridgeProject(id, candidate);
    if (!updated) {
      return NextResponse.json({ error: "Bridge project not found." }, { status: 404 });
    }

    await recordBridgeEvent("project.updated", { projectId: id });
    return NextResponse.json({
      id: updated.id,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
      project: updated.project,
      scenesCount: Array.isArray(updated.project.scenes) ? updated.project.scenes.length : 0
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update bridge project." },
      { status: 400 }
    );
  }
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const denied = requireBridgeAuth(request);
  if (denied) return denied;

  const { id } = await context.params;
  const deleted = await deleteBridgeProject(id);
  if (!deleted) {
    return NextResponse.json({ error: "Bridge project not found." }, { status: 404 });
  }
  await recordBridgeEvent("project.deleted", { projectId: id });
  return NextResponse.json({ deleted: true, id });
}
