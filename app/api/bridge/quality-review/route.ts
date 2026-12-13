import { NextRequest, NextResponse } from "next/server";
import { requireBridgeAuth } from "@/lib/bridge-auth";
import { reviewProject } from "@/lib/project-quality";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const denied = requireBridgeAuth(request);
  if (denied) return denied;

  const body = await request.json().catch(() => null);
  const scenes = Array.isArray(body?.scenes) ? body.scenes : body?.project?.scenes;
  if (!Array.isArray(scenes)) {
    return NextResponse.json({ error: "Provide scenes (or a project with scenes) to review." }, { status: 400 });
  }
  return NextResponse.json(reviewProject(scenes));
}
