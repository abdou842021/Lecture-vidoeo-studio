import test from "node:test";
import assert from "node:assert/strict";
import { starterScenes } from "../video-engine/remotion/types.ts";
import {
  addSceneLayer, createSceneVisualLayer, moveSceneLayer, moveSceneLayerToPointer,
  normalizeSceneLayers, nudgeSceneLayer, removeSceneLayer, updateSceneLayer,
} from "../lib/scene-layer-editor.ts";

const baseScene = () => ({ ...structuredClone(starterScenes[0]), id: "layer-test", layers: [] });

test("creates editable text and callout layers with stable defaults", () => {
  assert.deepEqual(createSceneVisualLayer("text", "text-1", 0), {
    id: "text-1", kind: "text", text: "New text", x: 50, y: 18, width: 70, height: 14,
    fontSize: 28, color: "#ffffff", backgroundColor: "transparent", opacity: 1,
    rotation: 0, zIndex: 0, align: "center",
  });
  assert.equal(createSceneVisualLayer("callout", "callout-1", 2).backgroundColor, "#2457a6");
});

test("normalizes invalid geometry, colors and duplicate layer IDs", () => {
  const normalized = normalizeSceneLayers([
    { ...createSceneVisualLayer("text", "same"), x: 98, width: 40, color: "red" },
    { ...createSceneVisualLayer("callout", "same"), y: -5 },
    { ...createSceneVisualLayer("text", "second"), opacity: 3, rotation: 250 },
  ]);
  assert.equal(normalized.length, 2);
  assert.equal(normalized[0].x + normalized[0].width, 100);
  assert.equal(normalized[0].color, "#ffffff");
  assert.equal(normalized[1].opacity, 1);
  assert.equal(normalized[1].rotation, 180);
});

test("adds, updates, removes and reorders layers without mutating the original scene", () => {
  const original = baseScene();
  const first = createSceneVisualLayer("text", "first", 0);
  const second = createSceneVisualLayer("callout", "second", 1);
  const withFirst = addSceneLayer(original, first);
  const withBoth = addSceneLayer(withFirst, second);
  assert.equal(original.layers.length, 0);
  assert.throws(() => addSceneLayer(withBoth, first), /already exists/);
  const updated = updateSceneLayer(withBoth, "first", { text: "Updated title", fontSize: 36 });
  assert.equal(updated.layers.find(layer => layer.id === "first").text, "Updated title");
  const moved = moveSceneLayer(updated, "first", 1);
  assert.deepEqual(moved.layers.map(layer => layer.id), ["second", "first"]);
  assert.deepEqual(moved.layers.map(layer => layer.zIndex), [0, 1]);
  const removed = removeSceneLayer(moved, "second");
  assert.deepEqual(removed.layers.map(layer => layer.id), ["first"]);
  assert.throws(() => updateSceneLayer(original, "missing", { text: "x" }), /not found/);
});

test("pointer placement and keyboard nudging remain within the visible scene bounds", () => {
  const layer = createSceneVisualLayer("text", "move-me");
  const placed = moveSceneLayerToPointer(layer, 150, 75, { left: 50, top: 25, width: 200, height: 100 });
  assert.deepEqual([placed.x, placed.y], [50, 50]);
  const atEdge = moveSceneLayerToPointer(layer, 1000, 1000, { left: 0, top: 0, width: 100, height: 100 });
  assert.ok(atEdge.x + atEdge.width <= 100);
  assert.ok(atEdge.y + atEdge.height <= 100);
  const nudged = nudgeSceneLayer({ ...layer, x: 0, y: 0 }, "ArrowLeft", 4);
  assert.equal(nudged.x, 0);
  assert.equal(nudgeSceneLayer(layer, "ArrowDown", 5).y, 23);
});
