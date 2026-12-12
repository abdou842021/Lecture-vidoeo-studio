import { NextRequest, NextResponse } from "next/server";
import { saveTtsAudio } from "@/lib/asset-store";
import { requireBridgeAuth } from "@/lib/bridge-auth";
import { saveBridgeProject } from "@/lib/bridge-store";
import { findBestStockMedia } from "@/lib/media-matcher";
import { validateProjectPayload } from "@/lib/render-jobs";
import { synthesizeSpeech } from "@/lib/tts";
import { produceVideoFromPromptOrLecture } from "@/lib/video-director";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

function safeHttpsUrl(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 2048) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

export async function POST(request: NextRequest) {
  const denied = requireBridgeAuth(request);
  if (denied) return denied;

  try {
    const body = await request.json();
    let projectName = typeof body?.name === "string" ? body.name.trim() : "AI Bridge Video";
    let scenes: Array<Record<string, any>> = [];
    let summary = "";
    let provider = "Bridge Direct";
    const warnings: string[] = [];
    const requestedRatio = body?.aspectRatio;
    const aspectRatio = requestedRatio === "9:16" || requestedRatio === "1:1" ? requestedRatio : "16:9";

    if (Array.isArray(body?.scenes) && body.scenes.length > 0) {
      const baseId = Date.now();
      const usedUrls = new Set<string>();
      const autoMedia = body?.autoMedia !== false;
      const autoVoice = body?.autoVoice !== false;
      const voice = typeof body?.voice === "string" ? body.voice : "auto";

      scenes = body.scenes.slice(0, 60).map((raw: any, index: number) => ({
        id: Number.isSafeInteger(raw?.id) ? Number(raw.id) : baseId + index,
        title: String(raw?.title || `Scene ${index + 1}`).slice(0, 200),
        duration: typeof raw?.duration === "string" && /^\d{1,4}:\d{2}$/.test(raw.duration) ? raw.duration : "00:15",
        kind: ["title", "text", "diagram", "image", "video", "audio", "caption"].includes(raw?.kind) ? raw.kind : "image",
        visualText: String(raw?.visualText || raw?.title || "").slice(0, 1500),
        description: String(raw?.description || raw?.narration || raw?.visualText || "").slice(0, 4000),
        background: ["navy", "blue", "light", "dark"].includes(raw?.background) ? raw.background : "navy",
        transition: ["fade", "slide", "zoom", "wipe", "none"].includes(raw?.transition) ? raw.transition : "fade",
        assetUrl: typeof raw?.assetUrl === "string" ? raw.assetUrl : undefined,
        assetName: typeof raw?.assetName === "string" ? raw.assetName : undefined,
        mediaQuery: typeof raw?.mediaQuery === "string" ? raw.mediaQuery : undefined,
        assetAuthor: typeof raw?.assetAuthor === "string" ? raw.assetAuthor.slice(0, 300) : undefined,
        assetProvider: typeof raw?.assetProvider === "string" ? raw.assetProvider.slice(0, 120) : undefined,
        assetSourceUrl: safeHttpsUrl(raw?.assetSourceUrl),
        assetLicense: typeof raw?.assetLicense === "string" ? raw.assetLicense.slice(0, 300) : undefined,
        assetLicenseUrl: safeHttpsUrl(raw?.assetLicenseUrl),
        assetAuthorUrl: safeHttpsUrl(raw?.assetAuthorUrl)
      }));

      for (const scene of scenes) {
        if (autoMedia && !scene.assetUrl && (scene.mediaQuery || scene.title)) {
          try {
            const matched = await findBestStockMedia({
              query: scene.mediaQuery || scene.title,
              preferredKind: scene.kind === "video" ? "video" : "image",
              usedUrls,
              aspectRatio
            });
            if (matched) {
              scene.kind = matched.kind;
              scene.assetUrl = matched.mediaUrl;
              scene.assetName = matched.title;
              scene.assetAuthor = matched.author;
              scene.assetAuthorUrl = matched.authorUrl;
              scene.assetProvider = matched.provider;
              scene.assetSourceUrl = matched.sourceUrl;
              scene.assetLicense = matched.license;
              scene.assetLicenseUrl = matched.licenseUrl;
            }
          } catch {
            // Keep scene without media if lookup fails.
          }
        }
        if (autoVoice && scene.description.trim()) {
          try {
            const tts = await synthesizeSpeech({ text: scene.description, voice });
            const stored = await saveTtsAudio(tts.audio, {
              voice: tts.voice,
              durationSeconds: tts.durationSeconds,
              captions: tts.captions
            });
            scene.ttsAudioId = stored.id;
            scene.ttsAudioUrl = `/api/video/tts/${stored.id}`;
            scene.ttsVoice = stored.voice;
            scene.audioDurationSec = stored.durationSeconds;
            scene.captions = stored.captions;
            const total = Math.max(4, Math.ceil(stored.durationSeconds) + 1);
            scene.duration = `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
          } catch (err) {
            warnings.push(`Voice skipped for "${scene.title}": ${err instanceof Error ? err.message : "error"}`);
          }
        }
      }
    } else {
      const produced = await produceVideoFromPromptOrLecture({
        prompt: typeof body?.prompt === "string" ? body.prompt : undefined,
        lectureText: typeof body?.lectureText === "string" ? body.lectureText : undefined,
        language: typeof body?.language === "string" ? body.language : "auto",
        voice: typeof body?.voice === "string" ? body.voice : "auto",
        sceneCount: typeof body?.sceneCount === "number" ? body.sceneCount : undefined,
        autoMedia: body?.autoMedia !== false,
        useAiImages: Boolean(body?.useAiImages),
        autoVoice: body?.autoVoice !== false
      });
      projectName = produced.projectName;
      scenes = produced.scenes;
      summary = produced.summary;
      provider = produced.provider;
      warnings.push(...produced.warnings);
    }

    const projectPayload = {
      app: "Lecture Studio",
      schemaVersion: 1,
      aspectRatio,
      name: projectName,
      mode: "bridge",
      showCaptions: body?.showCaptions !== false,
      scenes
    };
    validateProjectPayload(projectPayload);

    const saved = await saveBridgeProject(projectPayload);
    const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || "localhost:3000";
    const proto = request.headers.get("x-forwarded-proto") || new URL(request.url).protocol.replace(":", "");
    const studioUrl = `${proto}://${host}/?bridgeProject=${saved.id}&token=${saved.viewToken}`;

    return NextResponse.json(
      {
        projectId: saved.id,
        viewToken: saved.viewToken,
        studioUrl,
        name: projectName,
        summary,
        provider,
        scenesCount: scenes.length,
        scenes,
        warnings
      },
      { status: 201 }
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to create bridge project." },
      { status: 400 }
    );
  }
}
