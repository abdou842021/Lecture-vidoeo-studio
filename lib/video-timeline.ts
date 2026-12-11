import type { VideoScene } from "@/video-engine/remotion/types";

export type TimedVideoScene = {
  scene: VideoScene;
  from: number;
  durationInFrames: number;
};

function safeFps(value: number): number {
  return Number.isFinite(value) && value > 0 ? Math.min(120, Math.max(1, value)) : 30;
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

/** Build a contiguous frame-accurate timeline without gaps or overlaps. */
export function buildVideoTimeline(scenes: VideoScene[], fps = 30): {
  scenes: TimedVideoScene[];
  durationInFrames: number;
  durationMs: number;
} {
  const frameRate = safeFps(fps);
  let cursor = 0;
  const timed = scenes.map((scene) => {
    const requestedFrames = finiteOr(scene.durationInFrames, frameRate);
    const durationInFrames = Math.max(1, Math.ceil(requestedFrames));
    const item = { scene, from: cursor, durationInFrames };
    cursor += durationInFrames;
    return item;
  });

  return {
    scenes: timed,
    durationInFrames: cursor,
    durationMs: Math.round((cursor / frameRate) * 1000),
  };
}

export function millisecondsToFrame(ms: number, fps = 30): number {
  return Math.max(0, Math.round((Math.max(0, finiteOr(ms, 0)) / 1000) * safeFps(fps)));
}

export function frameToMilliseconds(frame: number, fps = 30): number {
  return Math.max(0, Math.round((Math.max(0, finiteOr(frame, 0)) / safeFps(fps)) * 1000));
}

/** Keeps the complete voiceover plus a short natural tail inside its scene. */
export function resolveNarratedSceneDurationMs(sceneMs: number, audioMs?: number): number {
  const base = Math.max(1000, finiteOr(sceneMs, 1000));
  if (audioMs === undefined || !Number.isFinite(audioMs) || audioMs <= 0) return base;
  return Math.max(base, Math.ceil(audioMs + 350));
}

/** Target-editor clip sizing: 80px per second at 100% zoom, with a readable minimum. */
export function timelineClipWidthPx(
  durationMs: number,
  zoomPercent = 100,
  minimumWidth = 130,
): number {
  const duration = Math.max(0, finiteOr(durationMs, 0));
  const zoom = Math.min(200, Math.max(40, finiteOr(zoomPercent, 100)));
  const minimum = Math.max(1, finiteOr(minimumWidth, 130));
  return Math.max(minimum, (duration / 1000) * zoom * 0.8);
}

/** Convert horizontal drag distance to a stepped duration at the current timeline zoom. */
export function resizeTimelineClipDurationMs(
  initialDurationMs: number,
  deltaPixels: number,
  zoomPercent: number,
  stepMs = 1000,
  minimumMs = 1000,
  maximumMs = 30 * 60 * 1000,
): number {
  const initial = Math.max(0, finiteOr(initialDurationMs, minimumMs));
  const delta = finiteOr(deltaPixels, 0);
  const zoom = Math.min(200, Math.max(40, finiteOr(zoomPercent, 100)));
  const step = Math.max(1, finiteOr(stepMs, 1000));
  const minimum = Math.max(1, finiteOr(minimumMs, 1000));
  const maximum = Math.max(minimum, finiteOr(maximumMs, 30 * 60 * 1000));
  const stepped = Math.round((initial + (delta * 10_000) / zoom) / step) * step;
  return Math.min(maximum, Math.max(minimum, stepped));
}
