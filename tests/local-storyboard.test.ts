import assert from "node:assert/strict";
import test from "node:test";
import { buildLocalStoryboard } from "../lib/local-storyboard.ts";

const lecture = `# Introduction
Plants use sunlight to make food. Chlorophyll absorbs light energy inside chloroplasts.

# Light reactions
Water is split and oxygen is released. The light reactions produce ATP and NADPH.

# Calvin cycle
Carbon dioxide is fixed into sugar. The cycle uses ATP and NADPH from the light reactions.

# Why it matters
Photosynthesis supports almost every food chain on Earth. It also releases the oxygen we breathe.`;

function sentencesOf(text: string): string[] {
  return (text.match(/[^.!?؟؛。\n]+[.!?؟؛。]?/g) ?? []).map((part) => part.replace(/\s+/g, " ").trim()).filter(Boolean);
}

test("produces the requested scene count for a structured lecture", () => {
  const storyboard = buildLocalStoryboard(lecture, { targetScenes: 4 });
  assert.equal(storyboard.scenes.length, 4);
});

test("is deterministic for the same input", () => {
  const first = buildLocalStoryboard(lecture, { targetScenes: 5 });
  const second = buildLocalStoryboard(lecture, { targetScenes: 5 });
  assert.deepEqual(first, second);
});

test("does not invent narration beyond the source sentences", () => {
  const sourceSentences = new Set(sentencesOf(lecture));
  const storyboard = buildLocalStoryboard(lecture, { targetScenes: 4 });
  for (const scene of storyboard.scenes) {
    for (const sentence of sentencesOf(scene.description)) {
      assert.ok(sourceSentences.has(sentence), `invented sentence: ${sentence}`);
    }
  }
});

test("works with Arabic content without corruption", () => {
  const arabic = `# مقدمة
الخلية هي وحدة بناء الكائن الحي. تحتوي الخلية على نواة وسيتوبلازم.

# الطاقة
تنتج الميتوكوندريا الطاقة اللازمة للخلية. تسمى هذه العملية التنفس الخلوي.

# الخلاصة
فهم الخلية يساعدنا على فهم الحياة. كل كائن حي يتكون من خلايا.`;
  const storyboard = buildLocalStoryboard(arabic, { targetScenes: 3 });
  assert.ok(storyboard.scenes.length >= 3);
  assert.ok(storyboard.scenes.some((scene) => /الخلية|الطاقة|الخلاصة/.test(`${scene.title} ${scene.description}`)));
});

test("clamps tiny targets to a minimum of three scenes", () => {
  const storyboard = buildLocalStoryboard(lecture, { targetScenes: 1 });
  assert.ok(storyboard.scenes.length >= 3);
});

test("bullets stay short and never duplicate", () => {
  const storyboard = buildLocalStoryboard(lecture, { targetScenes: 4 });
  for (const scene of storyboard.scenes) {
    assert.ok(scene.bullets.length <= 4);
    assert.equal(new Set(scene.bullets).size, scene.bullets.length);
    for (const bullet of scene.bullets) {
      assert.ok(bullet.length <= 72);
    }
  }
});
