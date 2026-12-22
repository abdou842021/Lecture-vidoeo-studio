import { NextRequest, NextResponse } from "next/server";
import { requireBridgeAuth, safeTokenEqual } from "@/lib/bridge-auth";
import { readBridgeProject } from "@/lib/bridge-store";
import { reviewProject } from "@/lib/project-quality";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const record = await readBridgeProject(id);

  // Same existence-oracle fix as GET /projects/{id}: uniform 401 for
  // missing-project/bad-credential probes; 404 only after Bearer auth.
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
    projectName: typeof record.project?.name === "string" ? record.project.name : undefined,
    ...reviewProject(record.project?.scenes)
  });
}
