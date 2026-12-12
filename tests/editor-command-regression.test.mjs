import test from "node:test";
import assert from "node:assert/strict";

import {
  applyVideoEditorCommand,
  applyVideoEditorBatch,
  applyUntrustedVideoEditorCommand,
  createVideoEditorHistory,
  commitVideoEditorCommand,
  commitVideoEditorBatch,
  undoVideoEditor,
  redoVideoEditor,
} from "../lib/video-editor-commands.ts";
import { isValidVideoScene } from "../lib/video-editor-command-schema.ts";

function scene(id, overrides = {}) {
  return {
    id,
    title: `Scene ${id}`,
    subtitle: "A short lesson",
    bullets: ["One", "Two"],
    narration: "First sentence. Second sentence. Third sentence.",
    durationInFrames: 90,
    visualKind: "concept",
    layout: "split-media",
    captions: [{ startMs: 0, endMs: 900, text: "A caption" }],
    audioSrc: "audio.mp3",
    layers: [{
      id: `layer-${id}`, kind: "text", text: "Label", x: 10, y: 10,
      width: 30, height: 10, fontSize: 24, color: "#ffffff",
      backgroundColor: "transparent", opacity: 1, rotation: 0, zIndex: 1, align: "left",
    }],
    ...overrides,
  };
}

function project(scenes = [scene("a"), scene("b", { durationInFrames: 60 })]) {
  return { id: "project-1", title: "Lesson", aspectRatio: "16:9", scenes, revision: 0 };
}

test("project commands rename and change aspect ratio without mutating the source snapshot", () => {
  const original = project();
  const renamed = applyVideoEditorCommand(original, { type: "project.rename", title: "New lesson" });
  const portrait = applyVideoEditorCommand(renamed, { type: "project.set-aspect-ratio", aspectRatio: "9:16" });
  assert.equal(original.title, "Lesson");
  assert.equal(portrait.title, "New lesson");
  assert.equal(portrait.aspectRatio, "9:16");
  assert.equal(portrait.revision, 2);
});

test("scene add, patch, duplicate, move and delete preserve immutable snapshots", () => {
  const original = project([scene("a")]);
  const added = applyVideoEditorCommand(original, { type: "scene.add", scene: scene("b"), at: 0 });
  const patched = applyVideoEditorCommand(added, { type: "scene.patch", sceneId: "a", patch: { title: "Updated", bullets: ["Changed"] } });
  const duplicated = applyVideoEditorCommand(patched, { type: "scene.duplicate", sceneId: "a", newId: "copy-a" });
  const moved = applyVideoEditorCommand(duplicated, { type: "scene.move", sceneId: "copy-a", toIndex: 0 });
  const deleted = applyVideoEditorCommand(moved, { type: "scene.delete", sceneId: "b" });
  assert.deepEqual(original.scenes.map((item) => item.id), ["a"]);
  assert.equal(patched.scenes.find((item) => item.id === "a").title, "Updated");
  assert.equal(duplicated.scenes.length, 3);
  assert.equal(moved.scenes[0].id, "copy-a");
  assert.deepEqual(deleted.scenes.map((item) => item.id), ["copy-a", "a"]);
});

test("scene deletion rejects removing the final scene and duplicate IDs", () => {
  assert.throws(() => applyVideoEditorCommand(project([scene("a")]), { type: "scene.delete", sceneId: "a" }), /at least one scene/);
  assert.throws(() => applyVideoEditorCommand(project(), { type: "scene.duplicate", sceneId: "a", newId: "b" }), /already exists/);
});

test("adjacent scene merge combines content and safely regenerates layer IDs", () => {
  const input = project();
  const merged = applyVideoEditorCommand(input, { type: "scene.merge-adjacent", firstSceneId: "a", secondSceneId: "b" });
  assert.equal(merged.scenes.length, 1);
  assert.equal(merged.scenes[0].durationInFrames, 150);
  assert.match(merged.scenes[0].narration, /First sentence/);
  assert.equal(merged.scenes[0].captions, undefined);
  assert.equal(merged.scenes[0].audioSrc, undefined);
  assert.equal(new Set(merged.scenes[0].layers.map((layer) => layer.id)).size, merged.scenes[0].layers.length);
  assert.equal(input.scenes.length, 2);
});

test("adjacent merge adopts the second scene's media and diagram when the first has none", () => {
  const diagram = { nodes: [{ id: "one", label: "One" }, { id: "two", label: "Two" }], edges: [{ from: "one", to: "two" }] };
  const input = project([
    scene("a", { mediaSrc: undefined, mediaType: undefined, diagram: undefined }),
    scene("b", { mediaSrc: "https://media.example/lesson.png", mediaType: "image", diagram, visualKind: "process", layout: "diagram-visual", diagramType: "flowchart" }),
  ]);
  const merged = applyVideoEditorCommand(input, { type: "scene.merge-adjacent", firstSceneId: "a", secondSceneId: "b" });
  assert.equal(merged.scenes[0].mediaSrc, "https://media.example/lesson.png");
  assert.equal(merged.scenes[0].mediaType, "image");
  assert.deepEqual(merged.scenes[0].diagram, diagram);
  assert.equal(merged.scenes[0].visualKind, "process");
  assert.equal(merged.scenes[0].layout, "diagram-visual");
});

test("scene split preserves total duration and invalidates stale audio and captions", () => {
  const input = project([scene("a", { durationInFrames: 180 })]);
  const split = applyVideoEditorCommand(input, { type: "scene.split", sceneId: "a", newSceneId: "a-2", atCharacter: 22 });
  assert.equal(split.scenes.length, 2);
  assert.equal(split.scenes[0].durationInFrames + split.scenes[1].durationInFrames, 180);
  assert.ok(split.scenes.every((item) => item.narration.trim().length > 0));
  assert.ok(split.scenes.every((item) => item.audioSrc === undefined && item.captions === undefined));
});

test("command batches are one revision and failed batches leave the original untouched", () => {
  const input = project();
  const changed = applyVideoEditorBatch(input, [
    { type: "project.rename", title: "Batch title" },
    { type: "scene.patch", sceneId: "a", patch: { subtitle: "Batch subtitle" } },
  ]);
  assert.equal(changed.title, "Batch title");
  assert.equal(changed.scenes[0].subtitle, "Batch subtitle");
  assert.equal(changed.revision, 1);
  assert.throws(() => applyVideoEditorBatch(input, [
    { type: "project.rename", title: "Must not leak" },
    { type: "scene.delete", sceneId: "missing" },
  ]), /Scene not found/);
  assert.equal(input.title, "Lesson");
  assert.equal(input.revision, 0);
});

test("history supports bounded undo and redo", () => {
  let history = createVideoEditorHistory(project(), 2);
  history = commitVideoEditorCommand(history, { type: "project.rename", title: "First" });
  history = commitVideoEditorCommand(history, { type: "project.rename", title: "Second" });
  history = commitVideoEditorCommand(history, { type: "project.rename", title: "Third" });
  assert.equal(history.past.length, 2);
  history = undoVideoEditor(history);
  assert.equal(history.present.title, "Second");
  history = redoVideoEditor(history);
  assert.equal(history.present.title, "Third");
});

test("a command batch is exactly one undoable history entry and redo restores the whole batch", () => {
  const initial = createVideoEditorHistory(project());
  const edited = commitVideoEditorBatch(initial, [
    { type: "project.rename", title: "Atomic lesson title" },
    { type: "scene.patch", sceneId: "a", patch: { subtitle: "Atomic subtitle" } },
    { type: "scene.move", sceneId: "b", toIndex: 0 },
  ]);
  assert.equal(edited.present.title, "Atomic lesson title");
  assert.equal(edited.present.scenes[0].id, "b");
  assert.equal(edited.present.scenes[1].subtitle, "Atomic subtitle");
  assert.equal(edited.past.length, 1);

  const undone = undoVideoEditor(edited);
  assert.equal(undone.present.title, "Lesson");
  assert.deepEqual(undone.present.scenes.map((item) => item.id), ["a", "b"]);
  assert.equal(undone.future.length, 1);

  const redone = redoVideoEditor(undone);
  assert.equal(redone.present.title, "Atomic lesson title");
  assert.equal(redone.present.scenes[0].id, "b");
  assert.equal(redone.present.scenes[1].subtitle, "Atomic subtitle");
});

test("a failed command batch cannot create a partial history checkpoint", () => {
  const initial = createVideoEditorHistory(project());
  assert.throws(() => commitVideoEditorBatch(initial, [
    { type: "project.rename", title: "Must roll back" },
    { type: "scene.delete", sceneId: "missing-scene" },
  ]), /Scene not found/);
  assert.equal(initial.present.title, "Lesson");
  assert.equal(initial.past.length, 0);
  assert.equal(initial.future.length, 0);
});

test("semantic diagrams and timed cues survive commands, duplication and validation", () => {
  const diagram = { nodes: [{ id: "cause", label: "Cause", x: 20, y: 30 }, { id: "effect", label: "Effect", x: 80, y: 70 }], edges: [{ from: "cause", to: "effect", label: "leads to" }] };
  const cues = [{ atMs: 1200, kind: "highlight-node", target: "effect" }, { atMs: 1800, kind: "show-caption", text: "The result" }];
  const input = project([scene("a", { diagram, cues })]);
  const duplicated = applyVideoEditorCommand(input, { type: "scene.duplicate", sceneId: "a", newId: "copy" });
  assert.deepEqual(duplicated.scenes[1].diagram, diagram);
  assert.deepEqual(duplicated.scenes[1].cues, cues);
  assert.notEqual(duplicated.scenes[1].diagram.nodes[0], duplicated.scenes[0].diagram.nodes[0]);
  assert.equal(isValidVideoScene(scene("valid", { diagram, cues })), true);
  assert.equal(isValidVideoScene(scene("bad-edge", { diagram: { nodes: diagram.nodes, edges: [{ from: "cause", to: "missing" }] } })), false);
  assert.equal(isValidVideoScene(scene("bad-cue", { cues: [{ atMs: -1, kind: "show-title" }] })), false);
});

test("grammar lesson data survives editor history and validation", () => {
  const grammarVisual = { stage: "practice", translations: ["Choose the correct form", "اختر الصيغة الصحيحة"], answer: { english: "She is reading.", arabic: "إنها تقرأ.", revealAtMs: 3500 } };
  const input = project([scene("grammar", { grammarVisual })]);
  const duplicate = applyVideoEditorCommand(input, { type: "scene.duplicate", sceneId: "grammar", newId: "grammar-copy" });
  assert.deepEqual(duplicate.scenes[1].grammarVisual, grammarVisual);
  assert.notEqual(duplicate.scenes[1].grammarVisual.translations, duplicate.scenes[0].grammarVisual.translations);
  assert.equal(isValidVideoScene(scene("valid-grammar", { grammarVisual })), true);
  assert.equal(isValidVideoScene(scene("invalid-grammar", { grammarVisual: { ...grammarVisual, stage: "invented" } })), false);
});

test("untrusted commands reject malformed payloads before mutation", () => {
  const input = project();
  assert.throws(() => applyUntrustedVideoEditorCommand(input, {
    type: "scene.patch", sceneId: "a", patch: { title: "", unexpected: true },
  }), /Invalid video editor command/);
  assert.equal(input.scenes[0].title, "Scene a");
  assert.equal(isValidVideoScene(scene("valid")), true);
  assert.equal(isValidVideoScene({ ...scene("bad"), durationInFrames: 0 }), false);
});
