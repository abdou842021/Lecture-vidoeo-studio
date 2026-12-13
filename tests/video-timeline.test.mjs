import test from "node:test";
import assert from "node:assert/strict";
import { starterScenes } from "../video-engine/remotion/types.ts";
import {
  buildVideoTimeline, frameToMilliseconds, millisecondsToFrame,
  resizeTimelineClipDurationMs, resolveNarratedSceneDurationMs, timelineClipWidthPx,
} from "../lib/video-timeline.ts";

test("builds a contiguous frame-accurate timeline", () => {
  const scenes = starterScenes.slice(0, 2).map((scene, index) => ({ ...scene, id: String(index), durationInFrames: index ? 105 : 60 }));
  const timeline = buildVideoTimeline(scenes, 30);
  assert.deepEqual(timeline.scenes.map(({ from, durationInFrames }) => [from, durationInFrames]), [[0, 60], [60, 105]]);
  assert.equal(timeline.durationInFrames, 165);
  assert.equal(timeline.durationMs, 5500);
});

test("converts frames and milliseconds using the selected frame rate", () => {
  assert.equal(millisecondsToFrame(2000, 30), 60);
  assert.equal(frameToMilliseconds(60, 30), 2000);
  assert.equal(millisecondsToFrame(2000, 60), 120);
});

test("keeps narration inside the scene with a natural audio tail", () => {
  assert.equal(resolveNarratedSceneDurationMs(5000, 7200), 7550);
  assert.equal(resolveNarratedSceneDurationMs(8000, 7200), 8000);
  assert.equal(resolveNarratedSceneDurationMs(0), 1000);
});

test("sizes clips by zoom and converts trim gestures into bounded duration changes", () => {
  assert.equal(timelineClipWidthPx(10_000, 100), 800);
  assert.equal(timelineClipWidthPx(10_000, 150), 1200);
  assert.equal(resizeTimelineClipDurationMs(10_000, 20, 100), 12_000);
  assert.equal(resizeTimelineClipDurationMs(10_000, -10, 100), 9_000);
  assert.equal(resizeTimelineClipDurationMs(1_799_000, 100, 100), 1_800_000);
  assert.equal(resizeTimelineClipDurationMs(2_000, -500, 100), 1_000);
});
