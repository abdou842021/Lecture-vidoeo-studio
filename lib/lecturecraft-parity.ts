/**
 * Functional parity layer adapted from LectureCraft for the Next.js video studio.
 * This module is deliberately framework-independent so the existing editor, AI bridge,
 * and Remotion pipeline can share one validated project model.
 */
export type LayerKind = "text" | "callout" | "shape" | "image" | "sticker";
export type VisualLayer = {
  id: string;
  kind: LayerKind;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  color: string;
  backgroundColor: string;
  opacity: number;
  rotation: number;
  zIndex: number;
  align: "start" | "center" | "end";
  visible?: boolean;
  locked?: boolean;
};
export type CaptionCue = { startMs: number; endMs: number; text: string };
export type StudioScene = {
  id: string | number;
  title: string;
  duration: string;
  kind: "title" | "text" | "diagram" | "image" | "video" | "audio" | "caption";
  description: string;
  visualText: string;
  background: string;
  transition: string;
  bullets?: string[];
  layers?: VisualLayer[];
  captions?: CaptionCue[];
  assetUrl?: string;
  assetSourceUrl?: string;
  assetProvider?: string;
  assetLicense?: string;
  assetLicenseUrl?: string;
  assetAuthor?: string;
  [key: string]: unknown;
};
export type StudioProject = {
  id: string;
  name: string;
  aspectRatio: "16:9" | "9:16" | "1:1";
  scenes: StudioScene[];
  updatedAt?: string;
  [key: string]: unknown;
};
export type StudioCommand =
  | { type: "add-scene"; scene: StudioScene; at?: number }
  | { type: "update-scene"; sceneId: string; patch: Partial<StudioScene> }
  | { type: "delete-scene"; sceneId: string }
  | { type: "duplicate-scene"; sceneId: string }
  | { type: "move-scene"; sceneId: string; toIndex: number }
  | { type: "merge-with-next"; sceneId: string }
  | { type: "split-scene"; sceneId: string; atSentence: number }
  | { type: "update-project"; patch: Partial<StudioProject> };
export type StudioDocument = {
  project: StudioProject;
  revision: number;
  past: StudioProject[];
  future: StudioProject[];
};
export class StudioCommandError extends Error {
  constructor(message: string) { super(message); this.name = "StudioCommandError"; }
}
const MAX_HISTORY = 50;
const MIN_SCENE_MS = 1000;
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const parseDuration = (value: string): number => {
  const match = /^(\\d{1,4}):(\\d{2})$/.exec(value);
  return match ? (Number(match[1]) * 60 + Number(match[2])) * 1000 : 15000;
};
const formatDuration = (ms: number): string => {
  const total = Math.max(1, Math.round(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};
const withoutAudio = (scene: StudioScene): StudioScene => {
  const next = { ...scene };
  delete next.ttsAudioId; delete next.ttsAudioUrl; delete next.audioDurationSec;
  delete next.captions;
  return next;
};
export function createStudioDocument(project: StudioProject): StudioDocument {
  validateStudioProject(project);
  return { project: clone(project), revision: 0, past: [], future: [] };
}
export function validateStudioProject(project: StudioProject): void {
  if (!project.id || !project.name.trim()) throw new StudioCommandError("Project identity and name are required.");
  if (!Array.isArray(project.scenes) || project.scenes.length < 1) throw new StudioCommandError("A project must contain at least one scene.");
  const ids = new Set<string>();
  for (const scene of project.scenes) {
    const id = String(scene.id);
    if (!id || ids.has(id)) throw new StudioCommandError("Scene IDs must be unique and non-empty.");
    ids.add(id);
    if (parseDuration(scene.duration) < MIN_SCENE_MS) throw new StudioCommandError("Every scene must be at least one second.");
  }
}
export function applyStudioCommand(document: StudioDocument, command: StudioCommand): StudioDocument {
  const project = clone(document.project);
  const scenes = project.scenes;
  const indexOf = (id: string) => scenes.findIndex((scene) => String(scene.id) === id);
  switch (command.type) {
    case "add-scene": {
      const at = command.at ?? scenes.length;
      if (!Number.isInteger(at) || at < 0 || at > scenes.length) throw new StudioCommandError("Invalid insertion position.");
      if (scenes.some((scene) => String(scene.id) === String(command.scene.id))) throw new StudioCommandError("Scene ID already exists.");
      scenes.splice(at, 0, clone(command.scene)); break;
    }
    case "update-scene": {
      const i = indexOf(command.sceneId); if (i < 0) throw new StudioCommandError("Scene not found.");
      scenes[i] = { ...scenes[i], ...clone(command.patch), id: scenes[i].id };
      if ("description" in command.patch || "duration" in command.patch) {
        scenes[i] = withoutAudio(scenes[i]);
      }
      break;
    }
    case "delete-scene": {
      const i = indexOf(command.sceneId); if (i < 0) throw new StudioCommandError("Scene not found.");
      if (scenes.length === 1) throw new StudioCommandError("A project must retain at least one scene.");
      scenes.splice(i, 1); break;
    }
    case "duplicate-scene": {
      const i = indexOf(command.sceneId); if (i < 0) throw new StudioCommandError("Scene not found.");
      const copy = clone(scenes[i]); copy.id = `${String(copy.id)}-copy-${Date.now().toString(36)}`;
      scenes.splice(i + 1, 0, copy); break;
    }
    case "move-scene": {
      const i = indexOf(command.sceneId);
      if (i < 0 || !Number.isInteger(command.toIndex) || command.toIndex < 0 || command.toIndex >= scenes.length) throw new StudioCommandError("Invalid scene move.");
      const [item] = scenes.splice(i, 1); scenes.splice(command.toIndex, 0, item); break;
    }
    case "merge-with-next": {
      const i = indexOf(command.sceneId); if (i < 0 || i >= scenes.length - 1) throw new StudioCommandError("A following scene is required.");
      const a = scenes[i], b = scenes[i + 1];
      scenes[i] = withoutAudio({ ...a, description: [a.description, b.description].filter(Boolean).join("\\n\\n"),
        visualText: [a.visualText, b.visualText].filter(Boolean).join(" · "),
        bullets: [...(a.bullets ?? []), ...(b.bullets ?? [])], duration: formatDuration(parseDuration(a.duration) + parseDuration(b.duration)),
        layers: [...(a.layers ?? []), ...(b.layers ?? []).map((layer) => ({ ...layer, id: `${layer.id}-merged`, zIndex: (a.layers?.length ?? 0) + layer.zIndex }))] });
      scenes.splice(i + 1, 1); break;
    }
    case "split-scene": {
      const i = indexOf(command.sceneId); if (i < 0) throw new StudioCommandError("Scene not found.");
      const source = scenes[i], sentences = source.description.match(/[^.!?]+[.!?]+|[^.!?]+$/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
      if (!Number.isInteger(command.atSentence) || command.atSentence < 1 || command.atSentence >= sentences.length) throw new StudioCommandError("Choose a sentence boundary that leaves content on both sides.");
      const left = sentences.slice(0, command.atSentence).join(" "), right = sentences.slice(command.atSentence).join(" ");
      const ratio = left.length / Math.max(1, left.length + right.length), duration = parseDuration(source.duration);
      const firstMs = Math.max(MIN_SCENE_MS, Math.round(duration * ratio)), secondMs = duration - firstMs;
      if (secondMs < MIN_SCENE_MS) throw new StudioCommandError("The scene is too short to split.");
      const first = withoutAudio({ ...source, description: left, duration: formatDuration(firstMs) });
      const second = withoutAudio({ ...source, id: `${String(source.id)}-part-${Date.now().toString(36)}`, title: `${source.title} — Part 2`, description: right, duration: formatDuration(secondMs), bullets: [] });
      scenes.splice(i, 1, first, second); break;
    }
    case "update-project": Object.assign(project, clone(command.patch)); break;
  }
  validateStudioProject(project);
  return { project, revision: document.revision + 1, past: [...document.past, clone(document.project)].slice(-MAX_HISTORY), future: [] };
}
export function undoStudioCommand(doc: StudioDocument): StudioDocument {
  const prior = doc.past.at(-1); if (!prior) return doc;
  return { project: clone(prior), revision: doc.revision + 1, past: doc.past.slice(0, -1), future: [clone(doc.project), ...doc.future].slice(0, MAX_HISTORY) };
}
export function redoStudioCommand(doc: StudioDocument): StudioDocument {
  const next = doc.future[0]; if (!next) return doc;
  return { project: clone(next), revision: doc.revision + 1, past: [...doc.past, clone(doc.project)].slice(-MAX_HISTORY), future: doc.future.slice(1) };
}
export function createVisualLayer(kind: LayerKind, id: string, zIndex: number): VisualLayer {
  const callout = kind === "callout";
  return { id, kind, text: callout ? "Key idea" : "Add your text", x: 50, y: callout ? 76 : 84,
    width: callout ? 42 : 58, height: callout ? 11 : 9, fontSize: callout ? 25 : 28,
    color: callout ? "#ffffff" : "#183153", backgroundColor: callout ? "#3159c9" : "transparent",
    opacity: 1, rotation: 0, zIndex, align: "center", visible: true, locked: false };
}
export function sortVisualLayers(layers: VisualLayer[]): VisualLayer[] { return [...layers].sort((a,b) => a.zIndex-b.zIndex); }
export function moveVisualLayer(layers: VisualLayer[], id: string, direction: -1 | 1): VisualLayer[] {
  const ordered = sortVisualLayers(layers), i = ordered.findIndex((layer) => layer.id === id), target = i + direction;
  if (i < 0 || target < 0 || target >= ordered.length) return ordered;
  const [item] = ordered.splice(i, 1); ordered.splice(target, 0, item);
  return ordered.map((layer, zIndex) => ({ ...layer, zIndex }));
}
export function layerPositionFromPointer(x: number, y: number, rect: {left:number;top:number;width:number;height:number}): {x:number;y:number} {
  if (rect.width <= 0 || rect.height <= 0) return {x:50,y:50};
  const clamp = (n:number) => Math.round(Math.min(100, Math.max(0,n))*10)/10;
  return {x:clamp((x-rect.left)/rect.width*100), y:clamp((y-rect.top)/rect.height*100)};
}
export function nudgeVisualLayer(layer: Pick<VisualLayer,"x"|"y">, key:"ArrowLeft"|"ArrowRight"|"ArrowUp"|"ArrowDown", step=1): {x:number;y:number} {
  const d = Number.isFinite(step) ? Math.max(0,Math.min(10,step)) : 1;
  const clamp = (n:number) => Math.round(Math.min(100,Math.max(0,n))*10)/10;
  return {x:clamp(layer.x+(key==="ArrowLeft"?-d:key==="ArrowRight"?d:0)), y:clamp(layer.y+(key==="ArrowUp"?-d:key==="ArrowDown"?d:0))};
}
export function buildVideoTimeline(scenes: StudioScene[], fps=30) {
  let cursor=0;
  const timed=scenes.map(scene=>{const durationInFrames=Math.max(1,Math.ceil(parseDuration(scene.duration)/1000*fps));const item={scene,from:cursor,durationInFrames};cursor+=durationInFrames;return item;});
  return {scenes:timed,durationInFrames:cursor,durationMs:Math.round(cursor/fps*1000)};
}
export const millisecondsToFrame=(ms:number,fps=30)=>Math.max(0,Math.round(ms/1000*fps));
export const frameToMilliseconds=(frame:number,fps=30)=>Math.max(0,Math.round(frame/fps*1000));
export function timelineClipWidthPx(durationMs:number,zoomPercent=100,minimumWidth=92):number {
  const duration=Number.isFinite(durationMs)?Math.max(0,durationMs):0, zoom=Number.isFinite(zoomPercent)?Math.min(200,Math.max(40,zoomPercent)):100;
  return Math.max(Number.isFinite(minimumWidth)?Math.max(1,minimumWidth):92,(duration/100)*(zoom/100));
}
export function resizeTimelineClipDurationMs(initialMs:number,deltaPx:number,zoomPercent:number,stepMs=1000,minMs=1000,maxMs=1800000):number {
  const zoom=Number.isFinite(zoomPercent)?Math.min(200,Math.max(40,zoomPercent)):100;
  const raw=Math.max(0,Number.isFinite(initialMs)?initialMs:minMs)+(Number.isFinite(deltaPx)?deltaPx:0)*10000/zoom;
  return Math.min(maxMs,Math.max(minMs,Math.round(raw/Math.max(1,stepMs))*Math.max(1,stepMs)));
}
export function resolveNarratedSceneDurationMs(sceneMs:number,audioMs?:number):number {
  const base=Number.isFinite(sceneMs)?Math.max(1000,sceneMs):1000;
  return audioMs===undefined||!Number.isFinite(audioMs)||audioMs<=0?base:Math.max(base,Math.ceil(audioMs+350));
}
export type PlanIssue={severity:"error"|"warning";message:string;sceneId?:string;sceneTitle?:string};
export function inspectVideoPlan(scenes:StudioScene[]) {
  const issues:PlanIssue[]=[], ids=new Set<string>(); let expectedDurationMs=0;
  const add=(severity:PlanIssue["severity"],message:string,scene?:StudioScene)=>issues.push({severity,message,...(scene?{sceneId:String(scene.id),sceneTitle:scene.title}:{})});
  if(!scenes.length)add("error","Add at least one scene before exporting.");
  scenes.forEach((s,i)=>{
    const id=String(s.id), duration=parseDuration(s.duration), label=s.title.trim()||`Scene ${i+1}`;
    if(!id||ids.has(id))add("error",`${label}: scene IDs must be present and unique.`,s); ids.add(id);
    if(duration<1000)add("error",`${label}: duration must be at least one second.`,s); else expectedDurationMs+=duration;
    if(!s.title.trim())add("warning",`Scene ${i+1}: add a clear title.`,s);
    if(s.title.length>72)add("warning","The scene title is very long.",s);
    if((s.bullets??[]).length>5)add("warning","This scene has more than five key points.",s);
    if((s.layers??[]).length>4)add("warning","This scene has many text overlays.",s);
    if((s.layers??[]).some(l=>!l.text.trim()))add("warning","A visual layer has no text.",s);
    if((s.layers??[]).some(l=>l.x-l.width/2<0||l.x+l.width/2>100||l.y-l.height/2<0||l.y+l.height/2>100))add("warning","A visual layer extends beyond the frame.",s);
    if(!s.description.trim())add("warning","Narration or explanatory text is missing.",s);
    if((s.kind==="image"||s.kind==="video")&&!s.assetUrl)add("warning","The selected visual type has no attached media.",s);
    if(i>0&&s.assetUrl&&s.assetUrl===scenes[i-1].assetUrl)add("warning","This scene repeats the previous scene's media.",s);
  });
  return {errors:issues.filter(x=>x.severity==="error").map(x=>x.message),warnings:issues.filter(x=>x.severity==="warning").map(x=>x.message),issues,sceneCount:scenes.length,expectedDurationMs};
}
export function buildProjectManifest(project:StudioProject) {
  return {schemaVersion:1,generatedAt:new Date().toISOString(),project:{id:project.id,name:project.name,aspectRatio:project.aspectRatio},
    scenes:project.scenes.map((s,index)=>({order:index,id:s.id,title:s.title,duration:s.duration,kind:s.kind,
      assets:s.assetUrl?[{url:s.assetUrl,sourceUrl:s.assetSourceUrl??null,provider:s.assetProvider??null,license:s.assetLicense??null,licenseUrl:s.assetLicenseUrl??null,author:s.assetAuthor??null}]:[],
      layers:(s.layers??[]).map(l=>({...l}))}))};
}
