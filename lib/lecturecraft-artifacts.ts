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
  ttsAudioUrl?: string; assetName?: string;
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
    if (!Number.isInteger(scene.id) || ids.has(scene.id)) add("error", `${label}: scene IDs must be unique.`, scene);
    ids.add(scene.id);
    const ms = durationMs(scene.duration);
    if (!ms || ms < 1000) add("error", `${label}: duration must be at least one second and use MM:SS.`, scene);
    if (!scene.title.trim()) add("warning", `Scene ${index+1}: add a descriptive title.`, scene);
    if (scene.title.length > 72) add("warning", "The title may be too long for comfortable reading.", scene);
    if ((scene.bullets?.length ?? 0) > 5) add("warning", "This scene contains more than five key points.", scene);
    if (!scene.description.trim() && !scene.visualText?.trim()) add("warning", "Add explanatory text or a visual headline.", scene);
    if (scene.kind === "image" && !scene.assetUrl) add("warning", "Image scene has no attached image.", scene);
    if (scene.kind === "video" && !scene.assetUrl) add("warning", "Video scene has no attached video.", scene);
    if (!scene.description.trim() && !scene.ttsAudioUrl) add("warning", "No narration text or attached voice audio was found.", scene);
    if ((scene.layers?.length ?? 0) > 4) add("warning", "Many text overlays may make this scene difficult to read.", scene);
    for (const layer of scene.layers ?? []) {
      if (!layer.text.trim()) { add("warning", "A visual layer is empty.", scene); break; }
      if (layer.x-layer.width/2<0 || layer.x+layer.width/2>100 || layer.y-layer.height/2<0 || layer.y+layer.height/2>100) {
        add("warning", "A visual layer extends beyond the frame.", scene); break;
      }
    }
    if (index > 0 && scene.assetUrl && scene.assetUrl === scenes[index-1].assetUrl) {
      add("warning", "This scene repeats the previous scene's media.", scene);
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
