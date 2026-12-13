import { NextRequest, NextResponse } from "next/server";
import { requireBridgeAuth, safeTokenEqual } from "@/lib/bridge-auth";
import { readBridgeProject } from "@/lib/bridge-store";
import { reviewProject } from "@/lib/project-quality";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const record = await readBridgeProject(id);
  if (!record) {
    return NextResponse.json({ error: "Bridge project not found." }, { status: 404 });
  }

  const queryToken = request.nextUrl.searchParams.get("token");
  if (!safeTokenEqual(queryToken, record.viewToken)) {
    const denied = requireBridgeAuth(request);
    if (denied) return denied;
  }

  return NextResponse.json({
    id: record.id,
    projectName: typeof record.project?.name === "string" ? record.project.name : undefined,
    ...reviewProject(record.project?.scenes)
  });
}
