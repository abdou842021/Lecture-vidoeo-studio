import { NextRequest, NextResponse } from "next/server";
import type { VideoScene } from "@/video-engine/remotion/types";
import { inspectEducationalVideo } from "@/lib/video-quality";
import { normalizeSceneLayers } from "@/lib/scene-layer-editor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || !Array.isArray((body as { scenes?: unknown }).scenes)) {
      return NextResponse.json({ error: "Provide a scenes array for quality review." }, { status: 400 });
    }
    const rawScenes = (body as { scenes: unknown[] }).scenes;
    if (rawScenes.length < 1 || rawScenes.length > 120) {
      return NextResponse.json({ error: "Quality review accepts between 1 and 120 scenes." }, { status: 400 });
    }
    const scenes: VideoScene[] = rawScenes.map((raw, index) => {
      if (!raw || typeof raw !== "object") throw new Error(`Scene ${index + 1} is not a valid object.`);
      const item = raw as Record<string, unknown>;
      if (typeof item.id !== "string" || typeof item.title !== "string" || !Array.isArray(item.bullets)) {
        throw new Error(`Scene ${index + 1} is missing its ID, title, or bullet list.`);
      }
      return {
        id: item.id,
        title: item.title.slice(0, 240),
        subtitle: typeof item.subtitle === "string" ? item.subtitle.slice(0, 500) : undefined,
        bullets: item.bullets.slice(0, 20).map((value) => String(value).slice(0, 500)),
        narration: typeof item.narration === "string" ? item.narration.slice(0, 12000) : undefined,
        durationInFrames: Number(item.durationInFrames),
        visualKind: ["title", "concept", "process", "quote", "data"].includes(String(item.visualKind)) ? item.visualKind as VideoScene["visualKind"] : "concept",
        layout: typeof item.layout === "string" ? item.layout as VideoScene["layout"] : undefined,
        diagramType: typeof item.diagramType === "string" ? item.diagramType as VideoScene["diagramType"] : undefined,
        background: ["navy", "blue", "light", "dark"].includes(String(item.background)) ? item.background as VideoScene["background"] : undefined,
        themeId: ["clear-light", "calm-blue", "high-contrast", "dark-lecture"].includes(String(item.themeId)) ? item.themeId as VideoScene["themeId"] : undefined,
        mediaSrc: typeof item.mediaSrc === "string" ? item.mediaSrc : undefined,
        layers: normalizeSceneLayers(item.layers),
        captions: Array.isArray(item.captions) ? item.captions.slice(0, 200) as VideoScene["captions"] : undefined,
      };
    });
    return NextResponse.json({ report: inspectEducationalVideo(scenes) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Quality review failed." }, { status: 400 });
  }
}
