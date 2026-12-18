import assert from "node:assert/strict";
import { test } from "node:test";
import { parsePauseTags } from "../lib/tts.ts";
import { buildCuesFromWordTimings, buildProjectSrt } from "../lib/subtitles.ts";

test("parsePauseTags splits text and pause tags (s and ms, clamped)", () => {
  const segments = parsePauseTags("Hello there. [pause: 2s] How are you? [pause: 500ms] Fine thanks.");
  assert.deepEqual(segments, [
    { type: "text", text: "Hello there." },
    { type: "pause", seconds: 2 },
    { type: "text", text: "How are you?" },
    { type: "pause", seconds: 0.5 },
    { type: "text", text: "Fine thanks." }
  ]);
  assert.deepEqual(parsePauseTags("No tags here."), [{ type: "text", text: "No tags here." }]);
  assert.deepEqual(parsePauseTags("[pause: 99s]"), [{ type: "pause", seconds: 10 }]);
});

test("buildCuesFromWordTimings groups words into monotonic cues", () => {
  const words = [
    { w: "She", startMs: 0, endMs: 300 },
    { w: "is", startMs: 300, endMs: 500 },
    { w: "reading", startMs: 500, endMs: 1100 },
    { w: "a", startMs: 1100, endMs: 1250 },
    { w: "book", startMs: 1250, endMs: 1700 },
    { w: "now.", startMs: 1700, endMs: 2100 },
    { w: "in", startMs: 2100, endMs: 2250 },
    { w: "the", startMs: 2250, endMs: 2400 },
    { w: "garden.", startMs: 2400, endMs: 2900 }
  ];
  const cues = buildCuesFromWordTimings(words);
  assert.equal(cues.length, 2);
  assert.equal(cues[0].text, "She is reading a book now. in");
  assert.equal(cues[1].text, "the garden.");
  for (let i = 1; i < cues.length; i += 1) {
    assert.ok(cues[i].startMs >= cues[i - 1].endMs, "cues must be monotonic");
    assert.ok(cues[i].endMs > cues[i].startMs, "no inverted cues");
  }
});

test("SRT export prefers word timings when scene has no TTS captions", () => {
  const srt = buildProjectSrt([{
    title: "Greetings",
    duration: "00:05",
    description: "Hello world this is a test",
    wordTimings: [
      { w: "Hello", startMs: 100, endMs: 600 },
      { w: "world", startMs: 600, endMs: 1200 }
    ]
  }]);
  assert.ok(srt.includes("Hello world"), srt);
  assert.ok(!srt.includes("this is a test"), "description fallback must not leak when word timings exist");
});
