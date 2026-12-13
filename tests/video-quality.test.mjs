import test from "node:test";
import assert from "node:assert/strict";
import { starterScenes } from "../video-engine/remotion/types.ts";
import { inspectEducationalVideo } from "../lib/video-quality.ts";

const makeScene = (overrides = {}) => ({
  ...structuredClone(starterScenes[0]),
  id: "quality-scene",
  title: "A clear lesson",
  durationInFrames: 300,
  bullets: ["First idea", "Second idea"],
  narration: "A short and clear explanation for the learner.",
  ...overrides,
});

test("reports an empty storyboard as a blocking issue", () => {
  const report = inspectEducationalVideo([]);
  assert.equal(report.errorCount, 1);
  assert.equal(report.issues[0].code, "project.empty");
});

test("detects duplicate IDs, invalid diagram references and caption timing", () => {
  const diagram = { nodes: [{ id: "a", label: "Start" }, { id: "b", label: "End" }], edges: [{ from: "a", to: "missing" }] };
  const report = inspectEducationalVideo([
    makeScene({ id: "duplicate", diagram, captions: [{ startMs: 0, endMs: 12000, text: "Too late" }] }),
    makeScene({ id: "duplicate" }),
  ]);
  assert.ok(report.issues.some(issue => issue.code === "scene.identity"));
  assert.ok(report.issues.some(issue => issue.code === "scene.diagram.edges.invalid"));
  assert.ok(report.issues.some(issue => issue.code === "scene.caption.timing"));
});

test("warns about dense text and narration that cannot fit the scene", () => {
  const report = inspectEducationalVideo([makeScene({
    durationInFrames: 90,
    narration: Array.from({ length: 80 }, () => "explanation").join(" "),
    bullets: ["One", "Two", "Three", "Four", "Five", "Six"],
  })]);
  assert.ok(report.warningCount >= 2);
  assert.ok(report.issues.some(issue => issue.code === "scene.narration.overflow"));
  assert.ok(report.issues.some(issue => issue.code === "scene.text.dense"));
});

test("scores a clean scene and warns when the visual is missing", () => {
  const clean = inspectEducationalVideo([makeScene({ mediaSrc: "https://media.example.test/image.jpg" })]);
  assert.equal(clean.errorCount, 0);
  const empty = inspectEducationalVideo([makeScene({ bullets: [], visualKind: "concept", mediaSrc: undefined })]);
  assert.ok(empty.issues.some(issue => issue.code === "scene.visual.empty"));
});
