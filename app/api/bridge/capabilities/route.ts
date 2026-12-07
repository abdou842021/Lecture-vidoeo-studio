import { NextRequest, NextResponse } from "next/server";
import { requireBridgeAuth } from "@/lib/bridge-auth";
import { isCloudflareImageConfigured } from "@/lib/media-matcher";
import { TTS_VOICES } from "@/lib/tts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const denied = requireBridgeAuth(request);
  if (denied) return denied;

  return NextResponse.json({
    aiProviders: {
      groq: Boolean(process.env.GROQ_API_KEY),
      gemini: Boolean(process.env.GEMINI_API_KEY),
      grok: Boolean(process.env.GROK_API_KEY || process.env.XAI_API_KEY)
    },
    mediaProviders: {
      wikimediaCommons: true,
      openverse: true,
      pexels: Boolean(process.env.PEXELS_API_KEY),
      pixabay: Boolean(process.env.PIXABAY_API_KEY),
      unsplash: Boolean(process.env.UNSPLASH_ACCESS_KEY),
      cloudflareAiImages: isCloudflareImageConfigured()
    },
    tts: {
      freeNeuralTts: true,
      voices: TTS_VOICES
    },
    limits: {
      maxScenes: 120,
      maxDurationMinutes: 120
    }
  });
}
