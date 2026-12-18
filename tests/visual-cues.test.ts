import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildAutoCues,
  cleanWordTimings,
  countNarrationWords,
  cueMatchesTarget,
  estimateSceneWords,
  normalizeCueTarget,
  normalizeVisualCues,
  resolveCueWindow
} from "../lib/visual-cues.ts";

test("normalizeVisualCues sanitizes, clamps, dedupes and caps cues", () => {
  const cues = normalizeVisualCues(
    [
      { type: "highlight", target: "Title", startWord: 2.9, endWord: 99 },
      { type: "HIGHLIGHT", target: "title", startWord: 2, endWord: 99 },
      { type: "bogus", target: "title", startWord: 0, endWord: 1 },
      { type: "arrow", target: "  ", startWord: 0, endWord: 1 },
      { type: "arrow", target: "some_target", startWord: -4, endWord: 1 },
      { type: "underline", target: "bullet:0", startMs: 1200, endMs: 1800 }
    ],
    5
  );
  assert.deepEqual(cues, [
    { type: "highlight", target: "title", startWord: 2, endWord: 4 },
    { type: "arrow", target: "some-target", startWord: 0, endWord: 1 },
    { type: "underline", target: "bullet:0", startWord: 0, endWord: 0, startMs: 1200, endMs: 1800 }
  ]);
  assert.deepEqual(normalizeVisualCues("not-an-array"), []);
  assert.equal(normalizeCueTarget("Bullet_0  Text"), "bullet-0 text");
  assert.equal(countNarrationWords("one two   three"), 3);
});

test("buildAutoCues anchors vocabulary terms and title/bullet to spoken words", () => {
  const vocabCues = buildAutoCues({
    narration: "A rabbit lives in a garden near a window.",
    title: "New Words",
    bullets: ["rabbit: animal", "garden: place", "window: glass"],
    terms: [{ term: "rabbit" }, { term: "garden" }, { term: "window" }],
    diagramType: "vocabulary"
  });
  assert.deepEqual(vocabCues, [
    { type: "highlight", target: "term:0", startWord: 1, endWord: 1 },
    { type: "highlight", target: "term:1", startWord: 5, endWord: 5 },
    { type: "highlight", target: "term:2", startWord: 8, endWord: 8 }
  ]);

  const regular = buildAutoCues({
    narration: "Photosynthesis converts light energy into sugar inside plants.",
    title: "Photosynthesis",
    bullets: ["Light energy becomes chemical energy", "Oxygen is released"]
  });
  assert.equal(regular[0]?.target, "title");
  assert.equal(regular[0]?.type, "highlight");
  assert.ok(regular.some((cue) => cue.target === "bullet:0" && cue.type === "underline"));

  assert.deepEqual(buildAutoCues({ narration: "", title: "Nothing" }), []);
});

test("resolveCueWindow uses real word timings, then caption estimates, then fallback", () => {
  const words = cleanWordTimings([
    { w: "Plants", startMs: 0, endMs: 300 },
    { w: "make", startMs: 300, endMs: 600 },
    { w: "sugar", startMs: 600, endMs: 1100 }
  ]);
  assert.equal(words.length, 3);
  assert.deepEqual(resolveCueWindow({ type: "highlight", target: "bullet:0", startWord: 2, endWord: 2 }, words, 4000), {
    startMs: 600,
    endMs: 1100
  });
  assert.deepEqual(resolveCueWindow({ type: "highlight", target: "bullet:0", startWord: 4, endWord: 9 }, words, 4000), {
    startMs: 600,
    endMs: 1100
  });

  const fromCaptions = estimateSceneWords({
    captions: [{ startMs: 1000, endMs: 3000, text: "alpha beta" }],
    narration: "ignored when captions exist"
  });
  assert.equal(fromCaptions.length, 2);
  assert.equal(fromCaptions[0].startMs, 1000);
  assert.equal(fromCaptions[1].endMs, 3000);

  const fallback = resolveCueWindow({ type: "zoom", target: "media", startWord: 0, endWord: 0 }, [], 12000);
  assert.equal(fallback.startMs, 0);
  assert.ok(fallback.endMs >= 320 && fallback.endMs <= 12000);
});

test("cueMatchesTarget matches stable ids and on-screen text", () => {
  const cue = { type: "highlight" as const, target: "bullet:0", startWord: 0, endWord: 1 };
  assert.equal(cueMatchesTarget(cue, ["bullet:0"], "Anything"), true);
  assert.equal(cueMatchesTarget(cue, ["title"], "nothing"), false);
  assert.equal(cueMatchesTarget({ ...cue, target: "photosynthesis" }, ["bullet:1"], "Photosynthesis converts light"), true);
});
