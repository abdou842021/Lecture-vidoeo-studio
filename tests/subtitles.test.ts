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

test("blank captions are skipped without renumbering or losing scene offset", () => {
  const srt = buildProjectSrt([
    {
      duration: "00:10",
      captions: [
        { startMs: 0, endMs: 1000, text: "   " },
        { startMs: 1000, endMs: 2000, text: "Real cue." },
        { startMs: 2000, endMs: 3000, text: "" }
      ]
    },
    { duration: "00:05", description: "Next scene." }
  ]);
  // Only the real cue is numbered 1; the next scene still starts at 10s.
  assert.match(srt, /^1\n00:00:01,000 --> 00:00:02,000\nReal cue\./);
  assert.match(srt, /2\n00:00:10,000 --> 00:00:15,000\nNext scene\./);
  assert.ok(!srt.includes("\n3\n"));
});

test("captions are clamped into the scene and padded to a 400ms minimum", () => {
  const srt = buildProjectSrt([
    {
      duration: "00:05",
      captions: [
        { startMs: -500, endMs: 800, text: "  Early cue.  " },
        { startMs: 2000, endMs: 2100, text: "Tiny cue." },
        { startMs: 4500, endMs: 99000, text: "Late cue." }
      ]
    }
  ]);
  // Negative start clamps to the scene start; text is trimmed.
  assert.match(srt, /1\n00:00:00,000 --> 00:00:00,800\nEarly cue\./);
  // A 100ms cue keeps startMs + 400 as its end.
  assert.match(srt, /2\n00:00:02,000 --> 00:00:02,400\nTiny cue\./);
  // An end beyond the scene duration clamps to the scene end (5s).
  assert.match(srt, /3\n00:00:04,500 --> 00:00:05,000\nLate cue\./);
});

test("captions starting at or after the scene end are skipped, not emitted inverted", () => {
  const srt = buildProjectSrt([
    {
      duration: "00:05",
      captions: [
        { startMs: 4500, endMs: 4800, text: "In scene." },
        { startMs: 5000, endMs: 5400, text: "At scene end." },
        { startMs: 6000, endMs: 7000, text: "After scene end." }
      ]
    },
    { duration: "00:02", description: "Next scene." }
  ]);
  assert.match(srt, /1\n00:00:04,500 --> 00:00:04,900\nIn scene\./);
  assert.match(srt, /2\n00:00:05,000 --> 00:00:07,000\nNext scene\./);
  assert.ok(!srt.includes("At scene end."));
  assert.ok(!srt.includes("After scene end."));
});

test("invalid and zero durations fall back deterministically in chapters", () => {
  const chapters = buildSceneChapters([
    { title: "Bad", duration: "nope" },
    { title: "Zero", duration: "00:00" },
    { title: "Short", duration: "1:5" }
  ]);
  // "nope" and "1:5" (seconds must be two digits) default to 15s; "00:00"
  // floors to 1s so scenes never collapse to zero length.
  assert.deepEqual(
    chapters.map((chapter) => [chapter.startSec, chapter.endSec]),
    [[0, 15], [15, 16], [16, 31]]
  );
});

test("short, NaN, and negative audio durations never shrink a scene", () => {
  const chapters = buildSceneChapters([
    { title: "ShortAudio", duration: "00:10", audioDurationSec: 2 },
    { title: "NanAudio", duration: "00:10", audioDurationSec: Number.NaN },
    { title: "NegativeAudio", duration: "00:10", audioDurationSec: -5 }
  ]);
  assert.deepEqual(
    chapters.map((chapter) => [chapter.startSec, chapter.endSec]),
    [[0, 10], [10, 20], [20, 30]]
  );
});

test("longer narration extends the SRT offset of later scenes with the 0.4s tail", () => {
  const srt = buildProjectSrt([
    { duration: "00:05", audioDurationSec: 20, description: "Long narration." },
    { duration: "00:05", description: "After long narration." }
  ]);
  assert.match(srt, /1\n00:00:00,000 --> 00:00:20,400\nLong narration\./);
  assert.match(srt, /2\n00:00:20,400 --> 00:00:25,400\nAfter long narration\./);
});

test("durations over an hour format with hours in SRT", () => {
  const srt = buildProjectSrt([{ duration: "90:00", description: "Long scene." }]);
  assert.match(srt, /1\n00:00:00,000 --> 01:30:00,000\nLong scene\./);
});

test("empty inputs and description-less scenes emit no cues but keep offsets", () => {
  assert.equal(buildProjectSrt([]), "");
  assert.equal(buildProjectVtt([]), "WEBVTT\n\n");
  assert.equal(buildSceneChapters([]).length, 0);

  const srt = buildProjectSrt([
    { duration: "00:04", description: "   " },
    { duration: "00:02", description: "After blank." }
  ]);
  // The whitespace-only scene contributes no cue, yet the next scene
  // still starts after its full 4s.
  assert.match(srt, /^1\n00:00:04,000 --> 00:00:06,000\nAfter blank\./);
  assert.ok(!srt.includes("\n2\n"));
});

test("chapters fall back to Scene N titles and trim provided titles", () => {
  const chapters = buildSceneChapters([
    { duration: "00:03" },
    { title: "  Named  ", duration: "00:03" },
    { duration: "00:03" }
  ]);
  assert.deepEqual(chapters.map((chapter) => chapter.title), ["Scene 1", "Named", "Scene 3"]);
  assert.deepEqual(chapters.map((chapter) => chapter.startSec), [0, 3, 6]);
});

test("empty captions fall back to the scene description", () => {
  const srt = buildProjectSrt([{ duration: "00:03", description: "Fallback narration." }]);
  assert.match(srt, /00:00:00,000 --> 00:00:03,000\nFallback narration\./);
});
