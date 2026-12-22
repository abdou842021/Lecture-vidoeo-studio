import { NextRequest, NextResponse } from "next/server";
import { requireBridgeAuth } from "@/lib/bridge-auth";
import { lectureProviderOrder } from "@/lib/ai-provider";
import { isCloudflareImageConfigured, isEmbeddingsConfigured } from "@/lib/media-matcher";
import { isVideoGenConfigured } from "@/lib/video-gen";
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
      grok: Boolean(process.env.GROK_API_KEY || process.env.XAI_API_KEY),
      openrouter: Boolean(process.env.OPENROUTER_API_KEY),
      local: Boolean((process.env.LOCAL_LLM_BASE_URL || "").trim())
    },
    diagnostics: {
      // Booleans only — never secret values. Use this to tell config
      // problems (missing account/token, wrong model) from quota errors:
      // generation endpoints surface the upstream API message verbatim.
      cloudflareImages: {
        configured: isCloudflareImageConfigured(),
        accountIdSet: Boolean(process.env.CLOUDFLARE_ACCOUNT_ID),
        tokenSet: Boolean(process.env.CLOUDFLARE_API_TOKEN),
        model: "@cf/black-forest-labs/flux-1-schnell",
        dailyFreeNeurons: 10000
      },
      localLlm: {
        baseUrlSet: Boolean((process.env.LOCAL_LLM_BASE_URL || "").trim()),
        model: process.env.LOCAL_LLM_MODEL || "llama3.1 (default; only used when base URL is set)"
      },
      openRouter: {
        model: process.env.OPENROUTER_MODEL || "deepseek/deepseek-chat-v3.1:free (default)",
        note: "Free variants are capped (about 50 requests/day); treat as planning fallback, not bulk production."
      },
      blobStorage: {
        // Bridge projects persist across serverless instances only when a
        // Blob store is connected (BLOB_READ_WRITE_TOKEN present).
        configured: Boolean(process.env.BLOB_READ_WRITE_TOKEN)
      },
      videoGen: { configured: isVideoGenConfigured() },
      embeddingsRerank: { configured: isEmbeddingsConfigured() }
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
      "POST /api/bridge/batch",
      "GET /api/bridge/openapi.json",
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
