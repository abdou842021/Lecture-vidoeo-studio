import { NextRequest, NextResponse } from "next/server";
import { RENDER_HOST_MESSAGE, activeRenderExists, mayStartRender, publicJob, renderUnavailableOnHost, startRender, validateProjectPayload } from "@/lib/render-jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function validSameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin") || request.headers.get("referer");
  if (!origin) return true;
  try {
    const originUrl = new URL(origin);
    const hostHeader = request.headers.get("x-forwarded-host") || request.headers.get("host") || new URL(request.url).host;
    const cleanHost = hostHeader.split(":")[0];
    const cleanOriginHost = originUrl.hostname;
    if (cleanOriginHost === "localhost" || cleanOriginHost === "127.0.0.1" || cleanOriginHost === cleanHost) {
      return true;
    }
    return originUrl.host === hostHeader;
  } catch {
    return true;
  }
}

export async function POST(request: NextRequest) {
  if (!validSameOrigin(request)) return NextResponse.json({ error: "Cross-origin render requests are not allowed." }, { status: 403 });
  if (activeRenderExists()) return NextResponse.json({ error: "A video is already rendering. Please wait for it to finish." }, { status: 409 });

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (renderUnavailableOnHost()) return NextResponse.json({ error: RENDER_HOST_MESSAGE }, { status: 503 });
  if (!mayStartRender(ip)) return NextResponse.json({ error: "Render limit reached. Try again later." }, { status: 429 });

  try {
    const form = await request.formData();
    const rawProject = form.get("project");
    if (typeof rawProject !== "string" || rawProject.length > 2_000_000) {
      return NextResponse.json({ error: "A valid project payload is required (maximum 2 MB)." }, { status: 400 });
    }
    const project = JSON.parse(rawProject) as Record<string, any>;
    validateProjectPayload(project);

    const files = new Map<number, File>();
    const audioFiles = new Map<number, File>();
    let backgroundMusicFile: File | undefined;
    let uploadBytes = 0;
    const supportedMimeTypes: Record<string, string[]> = {
      image: ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"],
      video: ["video/mp4", "video/webm"],
      audio: ["audio/mpeg", "audio/mp3", "audio/mp4", "audio/aac", "audio/wav", "audio/x-wav", "audio/ogg", "audio/webm"]
    };

    for (const [key, value] of form.entries()) {
      if (key === "project-music" && value instanceof File) {
        if (!supportedMimeTypes.audio.includes(value.type.toLowerCase())) {
          return NextResponse.json({ error: "Unsupported background music audio format." }, { status: 400 });
        }
        if (value.size === 0 || value.size > 25 * 1024 * 1024) {
          return NextResponse.json({ error: "Background music file must be between 1 byte and 25 MB." }, { status: 413 });
        }
        uploadBytes += value.size;
        if (uploadBytes > 50 * 1024 * 1024) return NextResponse.json({ error: "The total media upload limit is 50 MB per video." }, { status: 413 });
        backgroundMusicFile = value;
        continue;
      }

      const audioMatch = /^asset-audio-(\d+)$/.exec(key);
      if (audioMatch && value instanceof File) {
        const sceneId = Number(audioMatch[1]);
        const scene = (project.scenes as Array<Record<string, any>>).find((item) => Number(item.id) === sceneId);
        if (!scene) continue;
        if (!supportedMimeTypes.audio.includes(value.type.toLowerCase())) {
          return NextResponse.json({ error: "Unsupported narration audio format for " + String(scene.title) + "." }, { status: 400 });
        }
        if (value.size === 0 || value.size > 25 * 1024 * 1024) {
          return NextResponse.json({ error: "Each uploaded audio file must be between 1 byte and 25 MB." }, { status: 413 });
        }
        uploadBytes += value.size;
        if (uploadBytes > 50 * 1024 * 1024) return NextResponse.json({ error: "The total media upload limit is 50 MB per video." }, { status: 413 });
        audioFiles.set(sceneId, value);
        continue;
      }

      const match = /^asset-(\d+)$/.exec(key);
      if (!match || !(value instanceof File)) continue;
      const scene: Record<string, any> | undefined = (project.scenes as Array<Record<string, any>>).find((item) => Number(item.id) === Number(match[1]));
      if (!scene) continue;
      const category: "audio" | "video" | "image" | null = scene.kind === "audio" ? "audio" : scene.kind === "video" ? "video" : scene.kind === "image" ? "image" : null;
      if (!category || !supportedMimeTypes[category].includes(value.type.toLowerCase())) {
        return NextResponse.json({ error: "Unsupported media format for " + String(scene.title) + ". Use JPEG, PNG, WebP, GIF or AVIF images; MP4 or WebM video; MP3, AAC, WAV, OGG or WebM audio." }, { status: 400 });
      }
      if (value.size === 0) return NextResponse.json({ error: "An uploaded media file is empty." }, { status: 400 });
      if (value.size > 25 * 1024 * 1024) return NextResponse.json({ error: "Each uploaded media file must be 25 MB or smaller." }, { status: 413 });
      uploadBytes += value.size;
      if (uploadBytes > 50 * 1024 * 1024) return NextResponse.json({ error: "The total media upload limit is 50 MB per video." }, { status: 413 });
      files.set(Number(match[1]), value);
    }

    for (const scene of project.scenes) {
      if (scene.assetName && !scene.assetUrl && !scene.generatedImageId && !files.has(Number(scene.id))) {
        return NextResponse.json({ error: 'The media file for scene "' + String(scene.title) + '" is not included in this project backup. Reattach it before exporting.' }, { status: 400 });
      }
    }

    const job = await startRender(project, files, audioFiles, backgroundMusicFile);
    return NextResponse.json(publicJob(job), { status: 202 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not start the render job." }, { status: 400 });
  }
}
