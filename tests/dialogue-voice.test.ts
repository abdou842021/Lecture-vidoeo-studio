import assert from "node:assert/strict";
import { test } from "node:test";
import { dialogueVoicePair, isValidVoice, TTS_VOICES } from "../lib/tts.ts";
import { buildPublishPack } from "../lib/publish-pack.ts";

test("dialogueVoicePair returns distinct valid host voices per language", () => {
  assert.deepEqual(dialogueVoicePair("Arabic"), ["ar-SA-ZariyahNeural", "ar-SA-HamedNeural"]);
  assert.deepEqual(dialogueVoicePair("ar"), ["ar-SA-ZariyahNeural", "ar-SA-HamedNeural"]);
  assert.deepEqual(dialogueVoicePair("English"), ["en-US-AriaNeural", "en-US-GuyNeural"]);
  assert.deepEqual(dialogueVoicePair("fr"), ["fr-FR-DeniseNeural", "fr-FR-HenriNeural"]);
  assert.deepEqual(dialogueVoicePair("anything-else"), ["en-US-AriaNeural", "en-US-GuyNeural"]);
  for (const lang of ["Arabic", "English", "fr"]) {
    const [a, b] = dialogueVoicePair(lang);
    assert.notEqual(a, b);
    assert.ok(isValidVoice(a), a);
    assert.ok(isValidVoice(b), b);
  }
  // Arabic and English pairs come straight from the catalog.
  const catalog = new Set(TTS_VOICES.map((v) => v.id));
  for (const id of [...dialogueVoicePair("ar"), ...dialogueVoicePair("en")]) {
    assert.ok(catalog.has(id), id);
  }
});

test("buildPublishPack derives title, chapters and hashtags deterministically", () => {
  const pack = buildPublishPack({
    name: "Photosynthesis in One Minute",
    summary: "How plants make food from sunlight and water.",
    scenes: [
      { title: "Three ingredients", mediaQuery: "green leaf sunlight" },
      { title: "Quick recap", mediaQuery: "seedlings soil sunlight" },
    ],
  });
  assert.equal(pack.title, "Photosynthesis in One Minute");
  assert.match(pack.description, /How plants make food/);
  assert.match(pack.description, /1\. Three ingredients/);
  assert.match(pack.description, /2\. Quick recap/);
  assert.ok(pack.hashtags.includes("#photosynthesis"));
  assert.ok(pack.hashtags.includes("#sunlight"));
  assert.ok(pack.hashtags.length <= 8);
  assert.ok(pack.thumbnailText.startsWith("Photosynthesis"));
});

test("buildPublishPack handles empty input without inventing content", () => {
  const pack = buildPublishPack({});
  assert.equal(pack.title, "Lecture Video");
  assert.equal(pack.description, "");
  assert.ok(pack.hashtags.includes("#education"));
});
