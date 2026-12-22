import assert from "node:assert/strict";
import { test } from "node:test";
import { buildKeepRanges, parseSilences } from "../video-engine/silence-trim.mjs";

test("parseSilences pairs start/end events and closes a dangling start", () => {
  const stderr = [
    "[silencedetect @ 0x1] silence_start: 2.5",
    "[silencedetect @ 0x1] silence_end: 4.25 | silence_duration: 1.75",
    "[silencedetect @ 0x1] silence_start: 9",
    "[silencedetect @ 0x1] silence_end: 9.4 | silence_duration: 0.4",
    "[silencedetect @ 0x1] silence_start: 29.5",
  ].join("\n");
  assert.deepEqual(parseSilences(stderr, 30), [
    { start: 2.5, end: 4.25 },
    { start: 9, end: 9.4 },
    { start: 29.5, end: 30 },
  ]);
  assert.deepEqual(parseSilences("", 10), []);
});

test("buildKeepRanges cuts long silences with breath padding and skips short ones", () => {
  const ranges = buildKeepRanges(30, [
    { start: 2.5, end: 4.25 },
    { start: 9, end: 9.4 },
  ], { minSilenceSec: 0.5, paddingSec: 0.1 });
  assert.deepEqual(ranges, [
    { index: 0, startSec: 0, endSec: 2.6, durationSec: 2.6 },
    { index: 1, startSec: 4.15, endSec: 30, durationSec: 25.85 },
  ]);
});

test("buildKeepRanges keeps the whole file when nothing qualifies", () => {
  assert.deepEqual(buildKeepRanges(12, [], {}), [
    { index: 0, startSec: 0, endSec: 12, durationSec: 12 },
  ]);
  assert.deepEqual(buildKeepRanges(12, [{ start: 3, end: 3.2 }], { minSilenceSec: 0.5 }), [
    { index: 0, startSec: 0, endSec: 12, durationSec: 12 },
  ]);
});
