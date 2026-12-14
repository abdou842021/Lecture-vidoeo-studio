import { NextRequest, NextResponse } from "next/server";
import { saveTtsAudio } from "@/lib/asset-store";
import { synthesizeSpeech, TTS_VOICES } from "@/lib/tts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const ttsRequests = new Map<string, number[]>();

function allowedTts(ip: string): boolean {
  const now = Date.now();
  const recent = (ttsRequests.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= 40) return false;
  recent.push(now);
  ttsRequests.set(ip, recent);
  return true;
}

export async function GET() {
  return NextResponse.json({ voices: TTS_VOICES });
}

export async function POST(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!allowedTts(ip)) {
    return NextResponse.json({ error: "Too many narration requests. Please wait a minute." }, { status: 429 });
  }

  try {
    const body = await request.json();
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (!text) {
      return NextResponse.json({ error: "Narration text is required." }, { status: 400 });
    }
    if (text.length > 30000) return NextResponse.json({ error: "Narration text is limited to 30,000 characters per generation. Split longer documents into sections." }, { status: 413 });
    if (body?.preview === true && text.length > 3000) return NextResponse.json({ error: "Voice preview is limited to 3,000 characters. Generate the voice to attach longer narration to a scene." }, { status: 413 });
    const voice = typeof body?.voice === "string" ? body.voice : "auto";
    const rate = typeof body?.rate === "string" ? body.rate : "+0%";
    const pitch = typeof body?.pitch === "string" ? body.pitch : "+0Hz";

    const synthesized = await synthesizeSpeech({ text, voice, rate, pitch });
    if (body?.preview === true) {
      return NextResponse.json({
        previewAudioDataUrl: `data:${synthesized.mimeType};base64,${synthesized.audio.toString("base64")}`,
        voice: synthesized.voice,
        durationSeconds: synthesized.durationSeconds
      });
    }
    const stored = await saveTtsAudio(synthesized.audio, {
      voice: synthesized.voice,
      durationSeconds: synthesized.durationSeconds,
      captions: synthesized.captions,
      mimeType: synthesized.mimeType
    });

    return NextResponse.json({
      ttsAudioId: stored.id,
      audioUrl: `/api/video/tts/${stored.id}`,
      audioDataUrl: `data:${synthesized.mimeType};base64,${synthesized.audio.toString("base64")}`,
      voice: stored.voice,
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
