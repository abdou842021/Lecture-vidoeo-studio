import { NextRequest, NextResponse } from "next/server";
import { requireBridgeAuth } from "@/lib/bridge-auth";
import { lectureProviderOrder } from "@/lib/ai-provider";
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
    lectureProviderOrder: lectureProviderOrder(),
    localFallbacks: {
      storyboard: true,
      lectureAnalysis: true,
      beautify: true,
      slides: true,
      studyPack: true,
      note: "When no AI provider is configured or every configured provider fails (for example free-tier quota exhaustion), these lecture operations return deterministic local results with a warning instead of an error."
    },
    bridgeOperations: [
      "GET /api/bridge/capabilities",
      "GET/POST /api/bridge/projects",
      "GET/PATCH/DELETE /api/bridge/projects/{id}",
      "GET /api/bridge/projects/{id}/review",
      "POST /api/bridge/quality-review",
      "POST /api/bridge/media/search",
      "POST /api/bridge/media/generate-image",
      "POST /api/bridge/tts",
      "POST /api/bridge/render",
      "GET /api/bridge/render/{id}",
      "POST /api/bridge/render/{id}/cancel",
      "GET /api/bridge/render/{id}/download",
      "GET /api/bridge/logs",
      "GET /api/health (unauthenticated liveness probe)"
    ],
    limits: {
      maxScenes: 120,
      maxDurationMinutes: 120
    }
  });
}
