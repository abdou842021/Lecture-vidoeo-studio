import { NextRequest, NextResponse } from "next/server";
import { recordBridgeEvent } from "@/lib/bridge-audit";
import { requireBridgeAuth } from "@/lib/bridge-auth";
import { saveBridgeProject } from "@/lib/bridge-store";
import { validateProjectPayload } from "@/lib/render-jobs";
import { produceVideoFromPromptOrLecture } from "@/lib/video-director";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

type BatchItem = {
  prompt?: string;
  lectureText?: string;
  language?: string;
  voice?: string;
  sceneCount?: number;
  autoMedia?: boolean;
  useAiImages?: boolean;
  autoVoice?: boolean;
  showCaptions?: boolean;
};

export async function POST(request: NextRequest) {
  const denied = requireBridgeAuth(request);
  if (denied) return denied;

  let items: BatchItem[] = [];
  try {
    const body = await request.json();
    items = Array.isArray(body?.items) ? body.items : [];
  } catch {
    return NextResponse.json({ error: "Expected JSON body { items: [...] }." }, { status: 400 });
  }
  if (!items.length || items.length > 10) {
    return NextResponse.json({ error: "Provide between 1 and 10 batch items." }, { status: 400 });
  }

  const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || "localhost:3000";
  const proto = request.headers.get("x-forwarded-proto") || new URL(request.url).protocol.replace(":", "");
  const results: Array<Record<string, unknown>> = [];

  // Sequential on purpose: each item may synthesize voiceover and match
  // media; parallel batching would exhaust provider quotas and budgets.
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index] || {};
    try {
      const produced = await produceVideoFromPromptOrLecture({
        prompt: typeof item.prompt === "string" ? item.prompt : undefined,
        lectureText: typeof item.lectureText === "string" ? item.lectureText : undefined,
        language: typeof item.language === "string" ? item.language : "auto",
        voice: typeof item.voice === "string" ? item.voice : "auto",
        sceneCount: typeof item.sceneCount === "number" ? item.sceneCount : undefined,
        autoMedia: item.autoMedia !== false,
        useAiImages: item.useAiImages !== false,
        autoVoice: item.autoVoice !== false
      });
      const payload = {
        app: "Lecture Studio",
        schemaVersion: 1,
        name: produced.projectName,
        mode: "bridge-batch",
        showCaptions: item.showCaptions !== false,
        scenes: produced.scenes
      };
      validateProjectPayload(payload);
      const saved = await saveBridgeProject(payload);
      await recordBridgeEvent("project.created", { projectId: saved.id, detail: produced.provider });
      results.push({
        index,
        ok: true,
        projectId: saved.id,
        name: produced.projectName,
        scenesCount: produced.scenes.length,
        studioUrl: `${proto}://${host}/?bridgeProject=${saved.id}&token=${saved.viewToken}`,
        warnings: produced.warnings ?? []
      });
    } catch (error) {
      results.push({
        index,
        ok: false,
        error: error instanceof Error ? error.message : "Batch item failed."
      });
    }
  }

  return NextResponse.json({ results });
}
