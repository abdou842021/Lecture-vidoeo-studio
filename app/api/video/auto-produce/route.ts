import { NextRequest, NextResponse } from "next/server";
import { produceVideoFromPromptOrLecture } from "@/lib/video-director";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(request: NextRequest) {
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
      teachingAudience: typeof body?.teachingAudience === "string" ? body.teachingAudience.slice(0, 80) : undefined,
      voice: typeof body?.voice === "string" ? body.voice : "auto",
      rate: typeof body?.rate === "string" ? body.rate : "+0%",
      sceneCount: typeof body?.sceneCount === "number" ? body.sceneCount : undefined,
      autoMedia: body?.autoMedia !== false,
      useAiImages: Boolean(body?.useAiImages),
      aspectRatio: body?.aspectRatio === "9:16" || body?.aspectRatio === "1:1" ? body.aspectRatio : "16:9",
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
