import type { VideoScene } from "@/video-engine/remotion/types";
export type TimedVideoScene={scene:VideoScene;from:number;durationInFrames:number};
export function buildVideoTimeline(scenes:VideoScene[],fps=30){let cursor=0;const timed=scenes.map(scene=>{const frames=Math.max(1,Math.ceil(Math.max(1000,scene.durationInFrames/fps*1000)/1000*fps));const item={scene,from:cursor,durationInFrames:frames};cursor+=frames;return item;});return{scenes:timed,durationInFrames:cursor,durationMs:Math.round(cursor/fps*1000)};}
export function millisecondsToFrame(ms:number,fps=30){return Math.max(0,Math.round(ms/1000*fps));}
export function frameToMilliseconds(frame:number,fps=30){return Math.max(0,Math.round(frame/fps*1000));}
export function resolveNarratedSceneDurationMs(sceneMs:number,audioMs?:number){const base=Number.isFinite(sceneMs)?Math.max(1000,sceneMs):1000;return audioMs!==undefined&&Number.isFinite(audioMs)&&audioMs>0?Math.max(base,Math.ceil(audioMs+350)):base;}
export function timelineClipWidthPx(durationMs:number,zoom=100,min=92){return Math.max(Number.isFinite(min)?Math.max(1,min):92,Math.max(0,Number.isFinite(durationMs)?durationMs:0)/100*(Math.min(200,Math.max(40,Number.isFinite(zoom)?zoom:100))/100));}
export function resizeTimelineClipDurationMs(initial:number,delta:number,zoom:number,step=1000,min=1000,max=1800000){const z=Math.min(200,Math.max(40,Number.isFinite(zoom)?zoom:100));const raw=Math.max(0,Number.isFinite(initial)?initial:min)+(Number.isFinite(delta)?delta:0)*10000/z;return Math.min(max,Math.max(min,Math.round(raw/Math.max(1,step))*Math.max(1,step)));}
