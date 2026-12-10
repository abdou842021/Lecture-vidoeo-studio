import { NextRequest, NextResponse } from "next/server";
import { guardSameOriginRateLimit } from "@/lib/request-guard";
import { produceVideoFromPromptOrLecture } from "@/lib/video-director";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(request: NextRequest) {
  const guard = guardSameOriginRateLimit(request, "ai", 30, 60 * 60 * 1000);
  if (guard) return guard;
  try {
    const body = await request.json();
    const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
    const lectureText = typeof body?.lectureText === "string" ? body.lectureText.trim() : "";
    if (!prompt && lectureText.length < 40) {
      return NextResponse.json(
        { error: "Enter a video prompt or upload/paste lecture text (minimum 40 characters)." },
        { status: 400 }
      );
    }

    const result = await produceVideoFromPromptOrLecture({
      prompt,
      lectureText,
      language: typeof body?.language === "string" ? body.language : "auto",
      voice: typeof body?.voice === "string" ? body.voice : "auto",
      rate: typeof body?.rate === "string" ? body.rate : "+0%",
      sceneCount: typeof body?.sceneCount === "number" ? body.sceneCount : undefined,
      autoMedia: body?.autoMedia !== false,
      useAiImages: Boolean(body?.useAiImages),
      autoVoice: body?.autoVoice !== false
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error("Auto-produce failed:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Automatic video production failed." },
      { status: 502 }
    );
  }
}
