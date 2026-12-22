import { NextRequest, NextResponse } from "next/server";
import { allowAiRequest, clientIp } from "@/lib/ai-rate-limit";
import { produceVideoFromPromptOrLecture } from "@/lib/video-director";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(request: NextRequest) {
  try {
    if (!allowAiRequest(`auto-produce:${clientIp(request)}`, 4)) return NextResponse.json({ error: "Video production limit reached for this connection. Please wait a minute and try again." }, { status: 429 });
    let body: any;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
    }
    const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
    const lectureText = typeof body?.lectureText === "string" ? body.lectureText.trim() : "";
    if (!prompt && lectureText.length < 40) {
      return NextResponse.json(
        { error: "Enter a video prompt or upload/paste lecture text (minimum 40 characters)." },
        { status: 400 }
      );
    }
    // Validate sceneCount strictly: MCP/OpenAPI advertise 4-20; coerce
    // anything else to undefined (director auto-scales) instead of trusting it.
    const requestedSceneCount = Number(body?.sceneCount);
    const sceneCount = Number.isInteger(requestedSceneCount) && requestedSceneCount >= 4 && requestedSceneCount <= 20 ? requestedSceneCount : undefined;
    // Strict booleans: the string "false" must disable, not enable, a feature.
    const asBool = (value: unknown, defaultValue: boolean) =>
      value === true ? true : value === false ? false : value === "true" ? true : value === "false" ? false : defaultValue;

    const result = await produceVideoFromPromptOrLecture({
      prompt,
      lectureText,
      language: typeof body?.language === "string" ? body.language : "auto",
      voice: typeof body?.voice === "string" ? body.voice : "auto",
      rate: typeof body?.rate === "string" ? body.rate : "+0%",
      pitch: typeof body?.pitch === "string" ? body.pitch : undefined,
      sceneCount,
      autoMedia: asBool(body?.autoMedia, true),
      useAiImages: asBool(body?.useAiImages, false),
      motionStyle: (body?.motionStyle === "calm" || body?.motionStyle === "bold" ? body.motionStyle : undefined),
      autoVoice: asBool(body?.autoVoice, true),
      twoHostDialogue: asBool(body?.twoHostDialogue, false)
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
