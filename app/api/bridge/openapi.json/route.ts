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
      version: "1.2.0",
      description:
        "Secure bridge allowing ChatGPT Custom GPT Actions or authorized AI assistants to inspect, create, edit and review educational video projects, search free stock media, generate AI images and synced neural voiceovers, and render/cancel/download MP4 videos inside Lecture Video Studio. Lecture analysis and segmentation try Grok first, then Groq/Gemini, then deterministic local planning when providers are unavailable."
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
      "/api/health": {
        get: {
          operationId: "getHealth",
          summary: "Unauthenticated liveness probe (status, service, uptime)",
          security: [],
          responses: { "200": { description: "Service is running" } }
        }
      },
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
        get: {
          operationId: "listVideoProjects",
          summary: "List saved bridge projects (id, name, timestamps, scene count; no view tokens)",
          responses: { "200": { description: "Saved project summaries" } }
        },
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
                    rate: { type: "string", description: "Speech rate such as +0%, -10%, +10% (explicit-scenes mode)" },
                    sceneCount: { type: "integer", minimum: 4, maximum: 20 },
                    autoMedia: { type: "boolean", default: true },
                    useAiImages: { type: "boolean", default: false },
                    autoVoice: { type: "boolean", default: true },
                    showCaptions: { type: "boolean", default: true },
                    twoHostDialogue: { type: "boolean", default: false, description: "Two-host conversational narration with alternating voices" },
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
      "/api/bridge/batch": {
        post: {
          operationId: "createVideoBatch",
          summary: "Create up to 10 video projects in one batch (sequential; each item uses prompt or lectureText like createVideoProject)",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["items"],
                  properties: {
                    items: {
                      type: "array",
                      minItems: 1,
                      maxItems: 10,
                      items: {
                        type: "object",
                        properties: {
                          prompt: { type: "string" },
                          lectureText: { type: "string" },
                          language: { type: "string", description: "auto, ar, en, or fr" },
                          voice: { type: "string" },
                          sceneCount: { type: "integer", minimum: 4, maximum: 20 },
                          autoMedia: { type: "boolean", default: true },
                          useAiImages: { type: "boolean", default: false },
                          autoVoice: { type: "boolean", default: true },
                          showCaptions: { type: "boolean", default: true }
                        }
                      }
                    }
                  }
                }
              }
            }
          },
          responses: { "200": { description: "Per-item results with projectId/studioUrl or error" } }
        }
      },
      "/api/bridge/render": {
        post: {
          operationId: "renderVideoProject",
          summary: "Start server-side Remotion + FFmpeg MP4 rendering for a saved bridge project (projectId) or an ephemeral project payload (project)",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  description: "Provide exactly one of projectId (saved project) or project (ephemeral full payload with schemaVersion 1 and scenes)",
                  properties: {
                    projectId: { type: "string", description: "UUID returned by createVideoProject" },
                    project: { type: "object", additionalProperties: true, description: "Ephemeral project payload; validated exactly like a saved project" },
                    showCaptions: { type: "boolean", description: "Optional per-render caption override" }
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
      },
      "/api/bridge/projects/{id}": {
        get: {
          operationId: "getVideoProject",
          summary: "Inspect a saved bridge project (Bearer token or the project's view token)",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Stored project" }, "404": { description: "Project not found" } }
        },
        patch: {
          operationId: "updateVideoProject",
          summary: "Update a saved bridge project: name, scenes (full replacement, render-validated), showCaptions, aspectRatio, or musicVolume. Bearer token required.",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    name: { type: "string" },
                    scenes: { type: "array", items: { type: "object" }, description: "1-120 scenes with unique numeric id, title, visualText, description, duration mm:ss, kind, background, transition" },
                    showCaptions: { type: "boolean" },
                    aspectRatio: { type: "string", enum: ["16:9", "9:16", "1:1"] },
                    musicVolume: { type: "number", minimum: 0, maximum: 1 }
                  }
                }
              }
            }
          },
          responses: { "200": { description: "Updated project" }, "400": { description: "Validation failed; nothing was stored" }, "404": { description: "Project not found" } }
        },
        delete: {
          operationId: "deleteVideoProject",
          summary: "Delete a saved bridge project. Bearer token required.",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Project deleted" }, "404": { description: "Project not found" } }
        }
      },
      "/api/bridge/projects/{id}/review": {
        get: {
          operationId: "reviewSavedProject",
          summary: "Deterministic quality review of a saved project (score, issues, summary counts)",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Quality report" }, "404": { description: "Project not found" } }
        }
      },
      "/api/bridge/quality-review": {
        post: {
          operationId: "reviewProjectScenes",
          summary: "Deterministic quality review of supplied scenes or a project payload without saving it",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    scenes: { type: "array", items: { type: "object" } },
                    project: { type: "object", description: "Project payload containing scenes" }
                  }
                }
              }
            }
          },
          responses: { "200": { description: "Quality report with score, passed flag, summary and issues" } }
        }
      },
      "/api/bridge/tts": {
        post: {
          operationId: "generateVoiceover",
          summary: "Generate standalone neural voiceover audio with word-timed captions (free Edge Neural by default)",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["text"],
                  properties: {
                    text: { type: "string", description: "Narration text, up to 30,000 chars" },
                    voice: { type: "string", description: "auto or a voice ID from capabilities" },
                    rate: { type: "string", description: "e.g. +0%, -10%, +10%" },
                    pitch: { type: "string", description: "e.g. +0Hz, -5Hz, +5Hz" },
                    preview: { type: "boolean", description: "Return base64 preview audio instead of storing it" }
                  }
                }
              }
            }
          },
          responses: { "200": { description: "Stored voiceover with ttsAudioId, audioUrl, durationSeconds and captions" } }
        }
      },
      "/api/bridge/media/generate-image": {
        post: {
          operationId: "generateAiImage",
          summary: "Generate an AI image with Cloudflare Workers AI (requires Cloudflare credentials on the server)",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["prompt"],
                  properties: { prompt: { type: "string", description: "Image prompt, 8-1800 chars" } }
                }
              }
            }
          },
          responses: { "200": { description: "Generated image id and URL" }, "503": { description: "Cloudflare image generation is not configured" } }
        }
      },
      "/api/bridge/logs": {
        get: {
          operationId: "getBridgeLogs",
          summary: "Recent AI Bridge audit events (mutating operations; secrets are never logged)",
          parameters: [{ name: "limit", in: "query", required: false, schema: { type: "integer", minimum: 1, maximum: 500, default: 100 } }],
          responses: { "200": { description: "Audit events, oldest first" } }
        }
      },
      "/api/bridge/render/{id}/cancel": {
        post: {
          operationId: "cancelRender",
          summary: "Cancel a running MP4 render job",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Cancellation accepted" }, "409": { description: "Job is not running" } }
        }
      },
      "/api/bridge/render/{id}/download": {
        get: {
          operationId: "downloadRender",
          summary: "Download the finished MP4 for a completed render job",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "MP4 file", "content": { "video/mp4": {} } }, "404": { description: "Render not completed or not found" } }
        }
      },
      "/api/bridge/openapi.json": {
        get: {
          operationId: "getOpenApiSpec",
          summary: "This OpenAPI specification (self-describing; requires bridge auth like the other bridge paths)",
          responses: { "200": { description: "OpenAPI 3.1 specification" } }
        }
      }
    }
  };

  return NextResponse.json(spec, {
    headers: { "Cache-Control": "no-store" }
  });
}
