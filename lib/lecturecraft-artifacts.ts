import { getLectureCraftTheme, lectureCraftContrastRatio } from "@/lib/lecturecraft-themes";

export type LecturePlanIssue = {
  severity: "error" | "warning";
  message: string;
  sceneId?: number;
  sceneTitle?: string;
};

type SceneLike = {
  id: number; title: string; duration: string; kind: string; description: string;
  visualText?: string; bullets?: string[]; assetUrl?: string; assetSourceUrl?: string; assetProvider?: string;
  assetLicense?: string; assetLicenseUrl?: string; assetAuthor?: string;
  layers?: Array<{id:string;text:string;x:number;y:number;width:number;height:number;visible?:boolean}>;
  captions?: Array<{startMs:number;endMs:number;text:string}>;
  ttsAudioUrl?: string; audioDurationSec?: number; assetName?: string;
  themeId?: string; accentColor?: string;
};

function durationMs(value: string): number {
  const match = /^(\d{1,4}):(\d{2})$/.exec(value.trim());
  if (!match || Number(match[2]) > 59) return 0;
  return (Number(match[1]) * 60 + Number(match[2])) * 1000;
}

/** Non-destructive storyboard checks adapted to Lecture Video Studio scene data. */
export function inspectLecturePlan(scenes: SceneLike[]): LecturePlanIssue[] {
  const issues: LecturePlanIssue[] = [];
  const ids = new Set<number>();
  const add = (severity: LecturePlanIssue["severity"], message: string, scene?: SceneLike) =>
    issues.push({ severity, message, ...(scene ? {sceneId:scene.id,sceneTitle:scene.title || `Scene ${scene.id}`} : {}) });
  if (!scenes.length) add("error", "Add at least one scene before exporting.");
  scenes.forEach((scene, index) => {
    const label = scene.title.trim() || `Scene ${index+1}`;
    const warn = (message: string) => add("warning", message, scene);
    if (!Number.isInteger(scene.id) || ids.has(scene.id)) add("error", `${label}: scene IDs must be unique.`, scene);
    ids.add(scene.id);
    const ms = durationMs(scene.duration);
    if (!ms || ms < 1000) add("error", `${label}: duration must be at least one second and use MM:SS.`, scene);
    else if (ms > 30 * 60 * 1000) warn("This scene is unusually long; check its timing before export.");
    if (!scene.title.trim()) warn(`Scene ${index+1}: add a descriptive title.`);
    if (scene.title.length > 72) warn("The title may be too long for comfortable reading.");
    if ((scene.captions ?? []).some(cue => !Number.isFinite(cue.startMs) || !Number.isFinite(cue.endMs) || cue.startMs < 0 || cue.endMs <= cue.startMs || cue.endMs > ms)) {
      warn("One or more subtitle cues have invalid timing or extend beyond the scene duration.");
    }
    if ((scene.captions ?? []).some(cue => cue.text.trim().length > 100)) warn("A subtitle is very long; shorten it or divide it across cues.");
    if ((scene.bullets?.length ?? 0) > 5) warn("This scene contains more than five key points.");
    if ((scene.bullets ?? []).some(bullet => bullet.trim().length > 120)) warn("A key point is unusually long; move its explanation into narration.");
    if (!scene.description.trim() && !scene.visualText?.trim()) warn("Add explanatory text or a visual headline.");
    if (scene.kind === "image" && !scene.assetUrl) warn("Image scene has no attached image.");
    if (scene.kind === "video" && !scene.assetUrl) warn("Video scene has no attached video.");
    if (!scene.description.trim() && !scene.ttsAudioUrl) warn("No narration text or attached voice audio was found.");
    if (scene.description.trim()) {
      const estimatedSpeechMs = (scene.description.trim().split(/\\s+/).filter(Boolean).length / 2.4) * 1000;
      if (estimatedSpeechMs > ms + 1500) warn("The narration may be longer than the scene; increase its duration or shorten the script.");
      if (!scene.ttsAudioUrl) warn("A narration script is present, but no generated voice is attached; the exported scene may be silent.");
    }
    if (scene.audioDurationSec && Number.isFinite(scene.audioDurationSec) && scene.audioDurationSec * 1000 > ms + 1500) {
      warn("The attached narration audio is longer than the scene.");
    }
    const theme = getLectureCraftTheme(scene.themeId);
    if (lectureCraftContrastRatio(theme.foreground, theme.background) < 4.5) warn("The selected theme has insufficient text/background contrast for normal-size text.");
    if (lectureCraftContrastRatio(scene.accentColor || theme.accent, theme.background) < 3) warn("The selected accent may be difficult to distinguish from the scene background.");
    if ((scene.layers?.length ?? 0) > 4) warn("Many text overlays may make this scene difficult to read.");
    for (const layer of scene.layers ?? []) {
      if (!layer.text.trim()) { warn("A visual layer is empty."); break; }
      if (layer.x-layer.width/2<0 || layer.x+layer.width/2>100 || layer.y-layer.height/2<0 || layer.y+layer.height/2>100) {
        warn("A visual layer extends beyond the frame."); break;
      }
    }
    if (index > 0 && scene.assetUrl && scene.assetUrl === scenes[index-1].assetUrl) {
      warn("This scene repeats the previous scene's media.");
    }
    if (index > 1 && scene.kind === scenes[index-1].kind && scene.kind === scenes[index-2].kind) {
      warn("Three consecutive scenes use the same visual type; consider varying the explanation.");
    }
  });
  return issues;
}

export function buildLectureProjectManifest(project: {
  name: string; aspectRatio: string; quality: string; showCaptions: boolean; scenes: SceneLike[];
}) {
  let cursor = 0;
  const scenes = project.scenes.map((scene, index) => {
    const duration = durationMs(scene.duration);
    const startMs = cursor; cursor += duration;
    return {
      id: scene.id, order: index + 1, startMs, endMs: cursor, durationMs: duration,
      title: scene.title, kind: scene.kind, description: scene.description, visualText: scene.visualText ?? "",
      captions: scene.captions ?? [], layers: scene.layers ?? [],
      media: scene.assetUrl ? [{name:scene.assetName ?? null,sourceUrl:scene.assetSourceUrl ?? null,
        provider:scene.assetProvider ?? null,license:scene.assetLicense ?? null,
        licenseUrl:scene.assetLicenseUrl ?? null,author:scene.assetAuthor ?? null}] : []
    };
  });
  return {format:"lecture-video-studio-project",schemaVersion:1,generatedAt:new Date().toISOString(),
    project:{name:project.name,aspectRatio:project.aspectRatio,quality:project.quality,showCaptions:project.showCaptions,
      sceneCount:scenes.length,durationMs:cursor},scenes};
}

export function buildLectureMediaCredits(scenes: SceneLike[], projectName: string): string {
  const entries = new Map<string, NonNullable<SceneLike["assetSourceUrl"]> | string>();
  for (const scene of scenes) {
    if (!scene.assetUrl && !scene.assetSourceUrl && !scene.assetProvider && !scene.assetAuthor) continue;
    const key = scene.assetSourceUrl || [scene.assetProvider,scene.assetAuthor,scene.assetLicense].join("|");
    if (!entries.has(key)) entries.set(key, JSON.stringify({
      scene:scene.title,creator:scene.assetAuthor || "Not recorded",provider:scene.assetProvider || "Not recorded",
      license:scene.assetLicense || "Not recorded",licenseUrl:scene.assetLicenseUrl || null,
      sourceUrl:scene.assetSourceUrl || "Not recorded"
    }));
  }
  const lines = ["MEDIA CREDITS", projectName, ""];
  if (!entries.size) return lines.concat("No media attribution metadata is recorded for this project.").join("\n") + "\n";
  let i=0;
  for (const raw of entries.values()) {
    const item=JSON.parse(String(raw));
    lines.push(`${++i}. ${item.scene}`,`   Creator: ${item.creator}`,`   Provider: ${item.provider}`,
      `   License: ${item.license}`,`   License URL: ${item.licenseUrl || "Not recorded"}`,
      `   Source: ${item.sourceUrl}`,"");
  }
  return lines.join("\n");
}
