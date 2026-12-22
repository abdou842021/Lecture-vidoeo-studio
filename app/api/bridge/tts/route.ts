import { NextRequest, NextResponse } from "next/server";
import { saveTtsAudio } from "@/lib/asset-store";
import { recordBridgeEvent } from "@/lib/bridge-audit";
import { requireBridgeAuth } from "@/lib/bridge-auth";
import { isValidVoice, synthesizeSpeech, TTS_VOICES } from "@/lib/tts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(request: NextRequest) {
  const denied = requireBridgeAuth(request);
  if (denied) return denied;

  try {
    let body: any;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
    }
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (!text) {
      return NextResponse.json({ error: "Narration text is required." }, { status: 400 });
    }
    if (text.length > 30000) {
      return NextResponse.json({ error: "Narration text is limited to 30,000 characters per generation. Split longer documents into sections." }, { status: 413 });
    }
    const voice = typeof body?.voice === "string" ? body.voice : "auto";
    const rate = typeof body?.rate === "string" ? body.rate : "+0%";
    const pitch = typeof body?.pitch === "string" ? body.pitch : "+0Hz";
    // Same explicit-voice guard as /api/video/tts: unknown ids are a 400,
    // never a silent substitution.
    if (voice !== "auto" && !isValidVoice(voice)) {
      return NextResponse.json(
        { error: `Unknown voice "${voice}". Use "auto" or one of: ${TTS_VOICES.map((v) => v.id).join(", ")}.` },
        { status: 400 }
      );
    }

    const synthesized = await synthesizeSpeech({ text, voice, rate, pitch });
    if (body?.preview === true) {
      return NextResponse.json({
        previewAudioDataUrl: `data:${synthesized.mimeType};base64,${synthesized.audio.toString("base64")}`,
        voice: synthesized.voice,
        requestedVoice: voice,
        engine: synthesized.engine,
        durationSeconds: synthesized.durationSeconds,
        captions: synthesized.captions
      });
    }

    const stored = await saveTtsAudio(synthesized.audio, {
      voice: synthesized.voice,
      durationSeconds: synthesized.durationSeconds,
      captions: synthesized.captions,
      mimeType: synthesized.mimeType,
      engine: synthesized.engine,
      requestedVoice: voice
    });

    await recordBridgeEvent("tts.generated", { detail: `${stored.voice} ${stored.durationSeconds}s` });
    return NextResponse.json({
      ttsAudioId: stored.id,
      audioUrl: `/api/video/tts/${stored.id}`,
      voice: stored.voice,
      requestedVoice: voice,
      engine: synthesized.engine,
      durationSeconds: stored.durationSeconds,
      captions: stored.captions
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Voice generation failed." },
      { status: 502 }
    );
  }
}
