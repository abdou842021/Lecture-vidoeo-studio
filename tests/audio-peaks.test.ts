import assert from "node:assert/strict";
import { test } from "node:test";
import { computePeaksFromPcm } from "../video-engine/plan-utils.mjs";

test("computePeaksFromPcm normalizes RMS peaks per bar", () => {
  const samples = new Int16Array(1000);
  for (let i = 0; i < 500; i++) samples[i] = 16384;
  for (let i = 500; i < 1000; i++) samples[i] = 4096;
  const peaks = computePeaksFromPcm(samples, 4);
  assert.equal(peaks.length, 4);
  assert.equal(peaks[0], 1);
  assert.equal(peaks[3], 0.25);
});

test("computePeaksFromPcm handles empty and silent input", () => {
  assert.deepEqual(computePeaksFromPcm(new Int16Array(0), 4), []);
  assert.deepEqual(computePeaksFromPcm(new Int16Array(100), 4), [0, 0, 0, 0]);
});
