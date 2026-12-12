import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { synthesizeSpeech, TTS_VOICES } from "../lib/tts.ts";

test("Gemini TTS is exposed as a selectable narration provider", () => {
  assert.ok(TTS_VOICES.some((voice) => voice.id === "gemini:kore"));
});

test("explicit Gemini TTS selection reports missing server configuration without fallback", async () => {
  const previous = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    await assert.rejects(
      synthesizeSpeech({ text: "A clear educational narration.", voice: "gemini:kore" }),
      /GEMINI_API_KEY is not configured/,
    );
  } finally {
    if (previous === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previous;
  }
});

test("Gemini TTS enforces its per-scene text limit before making a provider request", async () => {
  const previous = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "test-key-not-used";
  try {
    await assert.rejects(
      synthesizeSpeech({ text: "x".repeat(6001), voice: "gemini:kore" }),
      /limited to 6,000 characters/,
    );
  } finally {
    if (previous === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previous;
  }
});

test("Gemini TTS is selectable in both editor voice controls", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /id: "gemini:kore"/);
  assert.equal((page.match(/VOICE_OPTIONS\.map/g) ?? []).length, 3);
});
