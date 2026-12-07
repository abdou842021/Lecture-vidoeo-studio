import { NextRequest, NextResponse } from "next/server";
import { activeRenderExists, mayStartRender, publicJob, startRender } from "@/lib/render-jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function validSameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  const proto = request.headers.get("x-forwarded-proto") || new URL(request.url).protocol.replace(":", "");
  return origin === proto + "://" + host;
}

function durationSeconds(value: unknown) {
  if (typeof value !== "string") return null;
  const match = /^(\d{1,4}):(\d{2})$/.exec(value);
  if (!match || Number(match[2]) > 59) return null;
  return Math.max(1, Number(match[1]) * 60 + Number(match[2]));
}

export async function POST(request: NextRequest) {
  if (!validSameOrigin(request)) return NextResponse.json({ error: "Cross-origin render requests are not allowed." }, { status: 403 });
  if (activeRenderExists()) return NextResponse.json({ error: "A video is already rendering. Please wait for it to finish." }, { status: 409 });

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!mayStartRender(ip)) return NextResponse.json({ error: "Render limit reached. Try again later." }, { status: 429 });

  try {
    const form = await request.formData();
    const rawProject = form.get("project");
    if (typeof rawProject !== "string" || rawProject.length > 2_000_000) {
      return NextResponse.json({ error: "A valid project payload is required (maximum 2 MB)." }, { status: 400 });
    }
    const project = JSON.parse(rawProject) as Record<string, any>;
    // Never allow a browser-supplied filesystem path to be passed to FFmpeg.
    delete project.audioFile;
    if (typeof project.name === "string" && project.name.length > 200) return NextResponse.json({ error: "Project name is too long." }, { status: 400 });
    if (project.schemaVersion !== 1 || !Array.isArray(project.scenes) || project.scenes.length < 1 || project.scenes.length > 120) {
      return NextResponse.json({ error: "The project must contain between 1 and 120 scenes and use schemaVersion 1." }, { status: 400 });
    }
    let totalSeconds = 0;
    const sceneIds = new Set<number>();
    const allowedKinds = ["title", "text", "diagram", "image", "video", "audio", "caption"];
    const allowedTransitions = ["fade", "slide", "zoom", "wipe", "none"];
    const allowedBackgrounds = ["navy", "blue", "light", "dark"];
    for (const scene of project.scenes) {
      if (!Number.isSafeInteger(scene?.id) || sceneIds.has(Number(scene.id))) return NextResponse.json({ error: "Every scene must have a unique numeric ID." }, { status: 400 });
      sceneIds.add(Number(scene.id));
      if (!allowedKinds.includes(scene.kind) || !allowedTransitions.includes(scene.transition) || !allowedBackgrounds.includes(scene.background)) return NextResponse.json({ error: "A scene contains an unsupported type, transition, or background." }, { status: 400 });
      // Audio may only enter this renderer as a file uploaded with this request.
      delete scene.audioSrc;
      const seconds = durationSeconds(scene?.duration);
      if (seconds === null || typeof scene.title !== "string" || typeof scene.description !== "string" || typeof scene.visualText !== "string") {
        return NextResponse.json({ error: "One or more scenes contain invalid text or duration values." }, { status: 400 });
      }
      if (scene.title.length > 240 || scene.description.length > 5000 || scene.visualText.length > 3000) {
        return NextResponse.json({ error: "A scene contains text that exceeds the export limits." }, { status: 400 });
      }
      totalSeconds += seconds;
      if (scene.assetUrl && !String(scene.assetUrl).startsWith("blob:")) {
        let url: URL;
        try { url = new URL(String(scene.assetUrl)); } catch { return NextResponse.json({ error: "A media URL is invalid. Re-select that media item." }, { status: 400 }); }
        const allowedHosts = ["images.unsplash.com", "plus.unsplash.com", "images.pexels.com", "videos.pexels.com", "cdn.pixabay.com", "upload.wikimedia.org"];
        if (url.protocol !== "https:" || url.username || url.password || url.port || !allowedHosts.some((host) => url.hostname === host || url.hostname.endsWith("." + host))) {
          return NextResponse.json({ error: "This media host cannot be rendered directly. Upload the media file to the scene instead." }, { status: 400 });
        }
      }
    }
    if (totalSeconds > 7200) return NextResponse.json({ error: "A single export is limited to 120 minutes. Split longer lectures into separate projects." }, { status: 400 });

    const files = new Map<number, File>();
    let uploadBytes = 0;
    const supportedMimeTypes: Record<string, string[]> = {
      image: ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"],
      video: ["video/mp4", "video/webm"],
      audio: ["audio/mpeg", "audio/mp3", "audio/mp4", "audio/aac", "audio/wav", "audio/x-wav", "audio/ogg", "audio/webm"]
    };
    for (const [key, value] of form.entries()) {
      const match = /^asset-(\\d+)$/.exec(key);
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
      const sceneId = Number(match[1]);
      if (!project.scenes.some((scene: Record<string, any>) => Number(scene.id) === sceneId)) continue;
      files.set(sceneId, value);
    }
    for (const scene of project.scenes) {
      if (scene.assetName && !scene.assetUrl && !files.has(Number(scene.id))) {
        return NextResponse.json({ error: 'The media file for scene "' + String(scene.title) + '" is not included in this project backup. Reattach it before exporting.' }, { status: 400 });
      }
    }

    const job = await startRender(project, files);
    return NextResponse.json(publicJob(job), { status: 202 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not start the render job." }, { status: 400 });
  }
}
