import { NextRequest, NextResponse } from "next/server";
import { saveTtsAudio } from "@/lib/asset-store";
import { recordBridgeEvent } from "@/lib/bridge-audit";
import { requireBridgeAuth } from "@/lib/bridge-auth";
import { listBridgeProjects, saveBridgeProject } from "@/lib/bridge-store";
import { findBestStockMedia, generateCloudflareImage, isCloudflareImageConfigured } from "@/lib/media-matcher";
import { validateProjectPayload } from "@/lib/render-jobs";
import { synthesizeSpeech } from "@/lib/tts";
import { produceVideoFromPromptOrLecture } from "@/lib/video-director";
import { buildPublishPack } from "@/lib/publish-pack";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// 300 (platform-aligned with /api/mcp): project creation runs director
// media+voice steps that legitimately exceed the old 120s cap.
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  const denied = requireBridgeAuth(request);
  if (denied) return denied;
  const projects = await listBridgeProjects();
  return NextResponse.json({ projects });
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

    if (Array.isArray(body?.scenes) && body.scenes.length > 0) {
      const baseId = Date.now();
      const usedUrls = new Set<string>();
      const autoMedia = body?.autoMedia !== false;
      const autoVoice = body?.autoVoice !== false;
      const voice = typeof body?.voice === "string" ? body.voice : "auto";
      const rate = typeof body?.rate === "string" ? body.rate : "+0%";

      scenes = body.scenes.slice(0, 60).map((raw: any, index: number) => ({
        id: Number.isSafeInteger(raw?.id) ? Number(raw.id) : baseId + index,
        title: String(raw?.title || `Scene ${index + 1}`).slice(0, 200),
        duration: typeof raw?.duration === "string" && /^\d{1,4}:\d{2}$/.test(raw.duration) ? raw.duration : "00:15",
        kind: ["title", "text", "diagram", "image", "video", "audio", "caption"].includes(raw?.kind) ? raw.kind : "image",
        visualText: String(raw?.visualText || raw?.title || "").slice(0, 1500),
        description: String(raw?.description || raw?.narration || raw?.visualText || "").slice(0, 4000),
        background: ["navy", "blue", "light", "dark", "paper", "teal", "purple", "board"].includes(raw?.background) ? raw.background : "navy",
        transition: ["fade", "slide", "zoom", "wipe", "flip", "push", "none"].includes(raw?.transition) ? raw.transition : "fade",
        assetUrl: typeof raw?.assetUrl === "string" ? raw.assetUrl : undefined,
        assetName: typeof raw?.assetName === "string" ? raw.assetName : undefined,
        mediaQuery: typeof raw?.mediaQuery === "string" ? raw.mediaQuery : undefined,
        layout: ["hero-title", "split-media", "fullscreen-cinematic", "diagram-visual", "quote-spotlight", "recap-checklist"].includes(raw?.layout) ? raw.layout : undefined,
        diagramType: ["flowchart", "comparison", "timeline", "cards", "concept-map", "table", "chart", "hierarchy", "venn", "matrix", "quiz", "vocabulary", "pyramid", "steps", "waveform"].includes(raw?.diagramType) ? raw.diagramType : undefined,
        bullets: Array.isArray(raw?.bullets) ? raw.bullets.map((b: unknown) => String(b).trim().slice(0, 240)).filter(Boolean).slice(0, ["table", "chart", "quiz", "vocabulary"].includes(String(raw?.diagramType)) ? 6 : 4) : undefined,
        terms: Array.isArray(raw?.terms) ? raw.terms.slice(0, 6).map((t: any) => ({ term: String(typeof t === "string" ? t : t?.term || "").trim().slice(0, 80), ...(t?.meaning ? { meaning: String(t.meaning).trim().slice(0, 200) } : {}), ...(typeof t?.imageUrl === "string" && t.imageUrl ? { imageUrl: t.imageUrl.slice(0, 2000) } : {}) })).filter((t: any) => t.term) : undefined,
        accentColor: typeof raw?.accentColor === "string" && /^#[0-9a-f]{6}$/i.test(raw.accentColor) ? raw.accentColor : undefined,
        overlayOpacity: raw?.overlayOpacity !== undefined && Number.isFinite(Number(raw.overlayOpacity)) ? Math.max(0.1, Math.min(0.85, Number(raw.overlayOpacity))) : undefined,
        fontScale: ["sm", "md", "lg", "xl"].includes(raw?.fontScale) ? raw.fontScale : undefined,
        textAlign: ["start", "center"].includes(raw?.textAlign) ? raw.textAlign : undefined,
        mediaFit: ["cover", "contain"].includes(raw?.mediaFit) ? raw.mediaFit : undefined,
        assetSourceUrl: typeof raw?.assetSourceUrl === "string" ? raw.assetSourceUrl.slice(0, 2000) : undefined,
        assetProvider: typeof raw?.assetProvider === "string" ? raw.assetProvider.slice(0, 120) : undefined,
        assetLicense: typeof raw?.assetLicense === "string" ? raw.assetLicense.slice(0, 300) : undefined,
        assetLicenseUrl: typeof raw?.assetLicenseUrl === "string" ? raw.assetLicenseUrl.slice(0, 2000) : undefined,
        assetAuthor: typeof raw?.assetAuthor === "string" ? raw.assetAuthor.slice(0, 300) : undefined,
        generatedImageId: typeof raw?.generatedImageId === "string" ? raw.generatedImageId.slice(0, 100) : undefined,
        ttsAudioId: typeof raw?.ttsAudioId === "string" ? raw.ttsAudioId.slice(0, 100) : undefined,
        narrationVoice: typeof raw?.narrationVoice === "string" ? raw.narrationVoice.slice(0, 100) : undefined,
        narrationRate: typeof raw?.narrationRate === "string" ? raw.narrationRate.slice(0, 20) : undefined,
        narrationPitch: typeof raw?.narrationPitch === "string" ? raw.narrationPitch.slice(0, 20) : undefined,
        audioDurationSec: raw?.audioDurationSec !== undefined && Number.isFinite(Number(raw.audioDurationSec)) ? Number(raw.audioDurationSec) : undefined,
        layers: Array.isArray(raw?.layers) ? raw.layers.filter((l: any) => l && typeof l === "object").slice(0, 12) : undefined,
        captions: Array.isArray(raw?.captions)
          ? raw.captions.filter((c: any) => Number.isFinite(Number(c?.startMs)) && Number.isFinite(Number(c?.endMs)) && typeof c?.text === "string")
              .map((c: any) => ({ startMs: Math.max(0, Number(c.startMs)), endMs: Math.max(0, Number(c.endMs)), text: String(c.text).slice(0, 240) }))
              .slice(0, 120)
          : undefined,
        captionPosition: ["bottom", "top"].includes(raw?.captionPosition) ? raw.captionPosition : undefined,
        captionSize: ["sm", "md", "lg"].includes(raw?.captionSize) ? raw.captionSize : undefined,
        captionKaraoke: typeof raw?.captionKaraoke === "boolean" ? raw.captionKaraoke : undefined,
        showCaptions: typeof raw?.showCaptions === "boolean" ? raw.showCaptions : undefined,
        lowerThird: raw?.lowerThird === true ? true : undefined,
        lowerThirdText: typeof raw?.lowerThirdText === "string" && raw.lowerThirdText.trim() ? raw.lowerThirdText.trim().slice(0, 120) : undefined,
        lowerThirdSubtext: typeof raw?.lowerThirdSubtext === "string" && raw.lowerThirdSubtext.trim() ? raw.lowerThirdSubtext.trim().slice(0, 160) : undefined,
        captionStyle: ["pill", "big", "tiktok"].includes(raw?.captionStyle) ? raw.captionStyle : undefined,
        mediaMotion: ["none", "zoom-in", "zoom-out", "pan-left", "pan-right", "float"].includes(raw?.mediaMotion) ? raw.mediaMotion : undefined,
        mediaFilter: ["none", "vivid", "cinematic", "noir", "warm", "cool", "mono"].includes(raw?.mediaFilter) ? raw.mediaFilter : undefined,
        preferredMedia: raw?.preferredMedia === "video" ? "video" : undefined,
        visualCues: Array.isArray(raw?.visualCues) ? raw.visualCues : undefined,
        wordTimings: Array.isArray(raw?.wordTimings) ? raw.wordTimings : undefined
      }));

      for (const scene of scenes) {
        if (autoMedia && !scene.assetUrl && (scene.mediaQuery || scene.title)) {
          try {
            const matched = await findBestStockMedia({
              query: scene.mediaQuery || scene.title,
              preferredKind: (scene as any).preferredMedia === "video" || scene.kind === "video" ? "video" : "image",
              usedUrls
            });
            if (matched) {
              scene.kind = matched.kind;
              scene.assetUrl = matched.mediaUrl;
              scene.assetName = matched.title;
              scene.assetProvider = matched.provider;
              scene.assetSourceUrl = matched.sourceUrl;
              scene.assetLicense = matched.license;
              scene.assetLicenseUrl = matched.licenseUrl;
              scene.assetAuthor = matched.author;
              if (Number.isFinite(Number((matched as any).width))) scene.assetWidth = Number((matched as any).width);
              if (Number.isFinite(Number((matched as any).height))) scene.assetHeight = Number((matched as any).height);
              if (!scene.mediaFit) scene.mediaFit = "cover";
            }
          } catch {
            // Keep scene without media if lookup fails.
          }
        }
        // Per-scene suitability: no fitting stock → generated illustration.
        if (!scene.assetUrl && body?.useAiImages !== false && isCloudflareImageConfigured() && scene.kind !== "diagram") {
          try {
            const gen = await generateCloudflareImage(`${scene.title}. ${scene.visualText}`.trim());
            scene.kind = "image";
            scene.assetUrl = `/api/media/generated/${gen.imageId}`;
            scene.assetName = `${scene.title} (AI)`;
            scene.assetProvider = "Cloudflare Workers AI";
          } catch { /* keep programmatic visual */ }
        }
        if (autoVoice && scene.description.trim()) {
          try {
            const tts = await synthesizeSpeech({ text: scene.description, voice: scene.narrationVoice || voice, rate: scene.narrationRate || rate, pitch: scene.narrationPitch || undefined });
            const stored = await saveTtsAudio(tts.audio, {
              voice: tts.voice,
              durationSeconds: tts.durationSeconds,
              captions: tts.captions,
              mimeType: tts.mimeType,
              engine: tts.engine,
              requestedVoice: scene.narrationVoice || voice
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
        useAiImages: body?.useAiImages !== false,
        autoVoice: body?.autoVoice !== false,
        twoHostDialogue: body?.twoHostDialogue === true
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
      name: projectName,
      mode: "bridge",
      showCaptions: body?.showCaptions !== false,
      ...(typeof body?.stylePreset === "string" && body.stylePreset.trim() ? { stylePreset: body.stylePreset.trim() } : {}),
      scenes
    };
    validateProjectPayload(projectPayload);

    const saved = await saveBridgeProject(projectPayload);
    await recordBridgeEvent("project.created", { projectId: saved.id, detail: provider });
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
        warnings,
        publishPack: buildPublishPack({ name: projectName, summary, scenes })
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
