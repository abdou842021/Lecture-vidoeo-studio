import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || "localhost:3000";
  const proto = request.headers.get("x-forwarded-proto") || new URL(request.url).protocol.replace(":", "");
  const serverUrl = `${proto}://${host}`;

  const spec = {
    openapi: "3.1.0",
    info: {
      title: "Lecture Video Studio — Secure AI Bridge",
      version: "1.0.0",
      description:
        "Secure bridge allowing ChatGPT Custom GPT Actions or authorized AI assistants to create educational video projects, search free stock media, generate synced neural voiceovers, and render MP4 videos inside Lecture Video Studio."
    },
    servers: [{ url: serverUrl }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          description: "Server-configured BRIDGE_API_KEY"
        }
      }
    },
    security: [{ bearerAuth: [] }],
    paths: {
      "/api/bridge/capabilities": {
        get: {
          operationId: "getCapabilities",
          summary: "List configured AI providers, free stock media sources, TTS voices, and limits",
          responses: { "200": { description: "Studio capabilities" } }
        }
      },
      "/api/bridge/media/search": {
        post: {
          operationId: "searchStockMedia",
          summary: "Search free stock photos and videos (Pexels, Pixabay, Wikimedia Commons, Openverse, Unsplash)",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["query"],
                  properties: {
                    query: { type: "string", description: "English search phrase (2-100 chars)" }
                  }
                }
              }
            }
          },
          responses: { "200": { description: "Matching free media assets" } }
        }
      },
      "/api/bridge/projects": {
        post: {
          operationId: "createVideoProject",
          summary: "Create a complete video project from a prompt, lecture text, or explicit scenes with auto stock media and synced neural voiceover",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    prompt: { type: "string", description: "Command or topic to turn into a video" },
                    lectureText: { type: "string", description: "Optional full lecture text to summarize and convert into scenes" },
                    language: { type: "string", description: "auto, ar, en, or fr" },
                    voice: { type: "string", description: "auto or neural voice ID such as ar-SA-ZariyahNeural or en-US-AriaNeural" },
                    sceneCount: { type: "integer", minimum: 4, maximum: 20 },
                    autoMedia: { type: "boolean", default: true },
                    useAiImages: { type: "boolean", default: false },
                    autoVoice: { type: "boolean", default: true },
                    name: { type: "string", description: "Optional project name when supplying explicit scenes" },
                    scenes: {
                      type: "array",
                      description: "Optional explicit Canva-style scenes instead of prompt generation",
                      items: { type: "object" }
                    }
                  }
                }
              }
            }
          },
          responses: { "201": { description: "Project created with studioUrl to preview/edit and projectId to render" } }
        }
      },
      "/api/bridge/render": {
        post: {
          operationId: "renderVideoProject",
          summary: "Start server-side Remotion + FFmpeg MP4 rendering for a created bridge project",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["projectId"],
                  properties: {
                    projectId: { type: "string", description: "UUID returned by createVideoProject" }
                  }
                }
              }
            }
          },
          responses: { "202": { description: "Render job started" } }
        }
      },
      "/api/bridge/render/{id}": {
        get: {
          operationId: "getRenderStatus",
          summary: "Check MP4 render job progress and download URL",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Render job status" } }
        }
      }
    }
  };

  return NextResponse.json(spec, {
    headers: { "Cache-Control": "no-store" }
  });
}
