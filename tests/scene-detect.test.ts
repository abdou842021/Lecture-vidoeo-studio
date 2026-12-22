import assert from "node:assert/strict";
import { test } from "node:test";
import { parseSceneCuts, segmentVideo } from "../video-engine/scene-detect.mjs";

test("parseSceneCuts extracts, dedupes and sorts pts_time values", () => {
  const stderr = [
    "[Parsed_showinfo_1 @ 0x123] n:   0 pts:  128000 pts_time:4.267",
    "[Parsed_showinfo_1 @ 0x123] n:   1 pts:  128000 pts_time:4.267",
    "garbage line without a timestamp",
    "[Parsed_showinfo_1 @ 0x123] n:   2 pts:      64 pts_time:0.064",
    "[Parsed_showinfo_1 @ 0x123] n:   3 pts:  640000 pts_time:21.333",
  ].join("\n");
  assert.deepEqual(parseSceneCuts(stderr), [0.064, 4.267, 21.333]);
  assert.deepEqual(parseSceneCuts(""), []);
});

test("segmentVideo builds segments and merges slivers", () => {
  assert.deepEqual(segmentVideo(60, [10, 25.5, 59.9], 1), [
    { index: 0, startSec: 0, endSec: 10, durationSec: 10 },
    { index: 1, startSec: 10, endSec: 25.5, durationSec: 15.5 },
    { index: 2, startSec: 25.5, endSec: 60, durationSec: 34.5 },
  ]);
  // Cut too close to the previous one is merged away.
  const merged = segmentVideo(30, [10, 10.4, 20], 1);
  assert.equal(merged.length, 3);
  assert.deepEqual(segmentVideo(8, [], 1), [
    { index: 0, startSec: 0, endSec: 8, durationSec: 8 },
  ]);
});
