import test from "node:test";
import assert from "node:assert/strict";
import { applyEditorSceneTransaction, validateImportedEditorScenes } from "../lib/editor-scene-command-bridge.ts";

const scene = (id, title, overrides = {}) => ({
  id, title, duration: "00:10", kind: "text", layout: "recap-checklist",
  description: `Narration for ${title}.`, visualText: `Visual for ${title}`,
  bullets: ["First", "Second"], background: "navy", transition: "fade",
  assetName: `custom-${id}.txt`, ...overrides,
});

test("editor transaction applies edits and preserves target-only scene metadata", () => {
  const before = [scene(1, "One"), scene(2, "Two", { kind: "image", assetUrl: "https://example.test/image.png" })];
  const after = [scene(2, "Two updated", { kind: "image", assetUrl: "https://example.test/image.png" }), scene(1, "One")];
  const result = applyEditorSceneTransaction(before, after);
  assert.deepEqual(result.map((item) => item.id), [2, 1]);
  assert.equal(result[0].title, "Two updated");
  assert.equal(result[0].assetName, "custom-2.txt");
  assert.equal(result[0].assetUrl, "https://example.test/image.png");
});

test("editor transaction adds and removes scenes without deleting the final scene first", () => {
  const result = applyEditorSceneTransaction([scene(1, "Old")], [scene(2, "New")]);
  assert.equal(result.length, 1);
  assert.equal(result[0].id, 2);
  assert.equal(result[0].title, "New");
});

test("invalid editor transaction is rejected atomically", () => {
  const before = [scene(1, "One"), scene(2, "Two")];
  assert.throws(() => applyEditorSceneTransaction(before, [scene(1, ""), scene(2, "Two")]), /title cannot be empty/i);
  assert.deepEqual(before.map((item) => item.title), ["One", "Two"]);
});

test("editor transaction keeps generated narration assets and invalidates them after script edits", () => {
  const original = [scene(1, "Voice scene", {
    description: "Original narration.", ttsAudioId: "audio-1", ttsAudioUrl: "/api/audio/1",
    ttsVoice: "gemini:kore", audioDurationSec: 12, captions: [{ startMs: 0, endMs: 1000, text: "Original" }],
  })];
  const voiceAdded = applyEditorSceneTransaction(original, [scene(1, "Voice scene", {
    description: "Original narration.", ttsAudioId: "audio-2", ttsAudioUrl: "/api/audio/2",
    ttsVoice: "gemini:kore", audioDurationSec: 14, captions: [{ startMs: 0, endMs: 1200, text: "Updated" }],
  })]);
  assert.equal(voiceAdded[0].ttsAudioId, "audio-2");
  assert.equal(voiceAdded[0].ttsAudioUrl, "/api/audio/2");
  const scriptEdited = applyEditorSceneTransaction(voiceAdded, [scene(1, "Voice scene", {
    description: "A different narration.", ttsAudioId: "audio-2", ttsAudioUrl: "/api/audio/2",
    ttsVoice: "gemini:kore", audioDurationSec: 14, captions: [{ startMs: 0, endMs: 1200, text: "Updated" }],
  })]);
  assert.equal(scriptEdited[0].ttsAudioId, undefined);
  assert.equal(scriptEdited[0].ttsAudioUrl, undefined);
  assert.equal(scriptEdited[0].audioDurationSec, undefined);
  assert.equal(scriptEdited[0].captions, undefined);
});


test("undo/redo snapshot restoration can preserve the matching narration asset", () => {
  const voiced = scene(1, "Voice scene", {
    description: "Earlier narration.", ttsAudioId: "audio-old", ttsAudioUrl: "/api/audio/old",
    ttsVoice: "gemini:kore", audioDurationSec: 9,
    captions: [{ startMs: 0, endMs: 900, text: "Earlier" }],
  });
  const edited = scene(1, "Voice scene", {
    description: "Edited narration.", ttsAudioId: undefined, ttsAudioUrl: undefined,
  });
  const restored = applyEditorSceneTransaction([edited], [voiced], { preserveAudioOnNarrationChange: true });
  assert.equal(restored[0].description, "Earlier narration.");
  assert.equal(restored[0].ttsAudioId, "audio-old");
  assert.equal(restored[0].ttsAudioUrl, "/api/audio/old");
  assert.equal(restored[0].captions[0].text, "Earlier");
});


test("editor transactions reject malformed imported scene data before applying changes", () => {
  const before = [scene(1, "Existing")];
  assert.throws(
    () => validateImportedEditorScenes([scene(2, "Imported", { kind: "unsupported" })]),
    /invalid or unsupported editor data/i,
  );
  assert.deepEqual(before.map((item) => item.id), [1]);
});
