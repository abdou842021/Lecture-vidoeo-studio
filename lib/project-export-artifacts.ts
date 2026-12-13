import type { VideoScene } from "@/video-engine/remotion/types";

export type VideoProjectManifest = {
  format: "lecture-video-studio-project";
  formatVersion: 1;
  generatedAt: string;
  project: { title: string; aspectRatio: string; sceneCount: number; durationMs: number };
  scenes: Array<{
    id: string; position: number; startMs: number; endMs: number; durationMs: number;
    title: string; subtitle: string; narration: string; bullets: string[];
    background: VideoScene["background"] | null; accent: string | null; overlayOpacity: number | null;
    fontScale: VideoScene["fontScale"] | null; transition: VideoScene["transition"] | null;
    visualKind: VideoScene["visualKind"]; layout: VideoScene["layout"] | null;
    diagramType: VideoScene["diagramType"] | null; themeId: VideoScene["themeId"] | null;
    diagram: VideoScene["diagram"] | null; cues: NonNullable<VideoScene["cues"]>; grammarVisual: VideoScene["grammarVisual"] | null;
    mediaAttached: boolean; mediaType: VideoScene["mediaType"] | null;
    assetName: string | null; assetAuthor: string | null; assetAuthorUrl: string | null;
    assetProvider: string | null; assetSourceUrl: string | null; assetLicense: string | null; assetLicenseUrl: string | null;
    captions: NonNullable<VideoScene["captions"]>; layers: NonNullable<VideoScene["layers"]>;
  }>;
};

function safeText(value: string | undefined): string {
  return (value ?? "").split(String.fromCharCode(0)).join("").replace(/\r\n?/g, "\n").trim();
}

function durationMs(scene: VideoScene): number {
  const frames = Number.isFinite(scene.durationInFrames) ? scene.durationInFrames : 0;
  return Math.max(1_000, Math.round((frames / 30) * 1_000));
}

function srtTimestamp(milliseconds: number): string {
  const total = Math.max(0, Math.floor(milliseconds));
  const hours = Math.floor(total / 3_600_000);
  const minutes = Math.floor((total % 3_600_000) / 60_000);
  const seconds = Math.floor((total % 60_000) / 1_000);
  const millis = total % 1_000;
  return [hours, minutes, seconds].map((value) => String(value).padStart(2, "0")).join(":") + "," + String(millis).padStart(3, "0");
}

/** Creates scene-timed SRT captions; this does not claim word-level speech alignment. */
export function buildVideoSubRip(scenes: VideoScene[]): string {
  let cursorMs = 0;
  let cueNumber = 0;
  const cues: string[] = [];
  for (const scene of scenes) {
    const duration = durationMs(scene);
    const caption = safeText(scene.subtitle).replace(/-->/g, "→");
    if (caption) {
      cueNumber += 1;
      cues.push([String(cueNumber), srtTimestamp(cursorMs) + " --> " + srtTimestamp(cursorMs + duration), caption].join("\n"));
    }
    cursorMs += duration;
  }
  return cues.length ? cues.join("\n\n") + "\n" : "";
}

/** Produces a portable manifest without signed URLs, credentials, or storage paths. */
export function buildVideoProjectManifest(input: { title: string; aspectRatio?: string; scenes: VideoScene[]; generatedAt?: string }): VideoProjectManifest {
  let cursorMs = 0;
  const scenes = input.scenes.map((scene, position) => {
    const duration = durationMs(scene);
    const startMs = cursorMs;
    cursorMs += duration;
    return {
      id: safeText(scene.id), position, startMs, endMs: cursorMs, durationMs: duration,
      title: safeText(scene.title), subtitle: safeText(scene.subtitle), narration: safeText(scene.narration),
      bullets: scene.bullets.map(safeText), background: scene.background ?? null, accent: scene.accent ?? null,
      overlayOpacity: Number.isFinite(scene.overlayOpacity) ? scene.overlayOpacity! : null,
      fontScale: scene.fontScale ?? null, transition: scene.transition ?? null,
      visualKind: scene.visualKind, layout: scene.layout ?? null,
      diagramType: scene.diagramType ?? null, themeId: scene.themeId ?? null,
      diagram: scene.diagram ? { nodes: scene.diagram.nodes.map((node) => ({ ...node })), edges: scene.diagram.edges.map((edge) => ({ ...edge })) } : null,
      cues: (scene.cues ?? []).map((cue) => ({ ...cue })),
      grammarVisual: scene.grammarVisual ? { ...scene.grammarVisual, translations: [...scene.grammarVisual.translations], answer: scene.grammarVisual.answer ? { ...scene.grammarVisual.answer } : undefined } : null,
      mediaAttached: Boolean(scene.mediaSrc), mediaType: scene.mediaType ?? null,
      assetName: safeText(scene.assetName) || null, assetAuthor: safeText(scene.assetAuthor) || null,
      assetAuthorUrl: safeText(scene.assetAuthorUrl) || null, assetProvider: safeText(scene.assetProvider) || null,
      assetSourceUrl: safeText(scene.assetSourceUrl) || null, assetLicense: safeText(scene.assetLicense) || null,
      assetLicenseUrl: safeText(scene.assetLicenseUrl) || null,
      captions: (scene.captions ?? []).map((cue) => ({ ...cue, text: safeText(cue.text) })),
      layers: (scene.layers ?? []).map((layer) => ({ ...layer, text: safeText(layer.text) })),
    };
  });
  return {
    format: "lecture-video-studio-project", formatVersion: 1,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    project: { title: safeText(input.title), aspectRatio: input.aspectRatio ?? "16:9", sceneCount: scenes.length, durationMs: cursorMs },
    scenes,
  };
}

export function buildVideoMediaCredits(items: Array<{ creator?: string; provider?: string; license?: string; sourceUrl?: string; authorUrl?: string; licenseUrl?: string }>): string {
  const unique = new Map<string, typeof items[number]>();
  for (const item of items) {
    const key = item.sourceUrl || [item.provider, item.creator, item.license].join("|");
    if (!unique.has(key)) unique.set(key, item);
  }
  if (!unique.size) return "No external media attribution is recorded for this project.\n";
  const lines = ["MEDIA CREDITS", ""];
  let index = 0;
  for (const item of unique.values()) {
    index += 1;
    lines.push(String(index) + ". " + (item.creator || "Creator not listed"), "   Provider: " + (item.provider || "Not recorded"), "   License: " + (item.license || "Check source license"), "   Source: " + (item.sourceUrl || "Not recorded"));
    if (item.authorUrl) lines.push("   Creator URL: " + item.authorUrl);
    if (item.licenseUrl) lines.push("   License URL: " + item.licenseUrl);
    lines.push("");
  }
  return lines.join("\n").trimEnd() + "\n";
}
