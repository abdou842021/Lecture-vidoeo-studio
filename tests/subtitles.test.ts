import assert from "node:assert/strict";
import test from "node:test";
import { buildProjectSrt, buildProjectVtt, buildSceneChapters } from "../lib/subtitles.ts";

const scenes = [
  {
    title: "Intro",
    duration: "00:10",
    captions: [
      { startMs: 0, endMs: 1800, text: "Welcome to the lesson." },
      { startMs: 2000, endMs: 4200, text: "Today we learn the present continuous." }
    ]
  },
  {
    title: "Recap",
    duration: "00:05",
    description: "A short recap sentence."
  }
];

test("SRT keeps cue order and offsets each scene", () => {
  const srt = buildProjectSrt(scenes);
  assert.match(srt, /^1\n00:00:00,000 --> 00:00:01,800\nWelcome to the lesson\./);
  assert.match(srt, /2\n00:00:02,000 --> 00:00:04,200\nToday we learn the present continuous\./);
  // Second scene starts exactly where the first scene ends (10s).
  assert.match(srt, /3\n00:00:10,000 --> 00:00:15,000\nA short recap sentence\./);
});

test("VTT uses the WEBVTT header and dot timestamps", () => {
  const vtt = buildProjectVtt(scenes);
  assert.ok(vtt.startsWith("WEBVTT\n\n"));
  assert.match(vtt, /00:00:00\.000 --> 00:00:01\.800/);
  assert.ok(!vtt.includes("00:00:00,000"));
});

test("chapters accumulate scene durations including narration tail", () => {
  const chapters = buildSceneChapters([
    { title: "One", duration: "00:10", audioDurationSec: 12 },
    { title: "Two", duration: "00:05" }
  ]);
  assert.equal(chapters.length, 2);
  assert.equal(chapters[0].startSec, 0);
  // 12s narration + 0.4s tail rounded to 30fps frames, then back to seconds.
  assert.ok(chapters[0].endSec >= 12.3 && chapters[0].endSec <= 12.5);
  assert.equal(chapters[1].startSec, chapters[0].endSec);
  assert.ok(Math.abs((chapters[1].endSec - chapters[1].startSec) - 5) < 0.001);
});

test("empty captions fall back to the scene description", () => {
  const srt = buildProjectSrt([{ duration: "00:03", description: "Fallback narration." }]);
  assert.match(srt, /00:00:00,000 --> 00:00:03,000\nFallback narration\./);
});
