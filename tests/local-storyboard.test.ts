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

test("preserves headings for a two-section lecture", () => {
  const twoSections = `# Rain Formation
Clouds form when moist air rises and cools in the atmosphere above mountains today. Droplets grow larger until gravity pulls them down as precipitation near the ground.

# River Flow
Rivers carry water downhill through channels carved over thousands of years by erosion. Faster streams move gravel while slower bends deposit sand along inner banks.`;
  const storyboard = buildLocalStoryboard(twoSections);
  assert.ok(storyboard.scenes.some((scene) => scene.title.includes("Rain Formation")));
  assert.ok(storyboard.scenes.some((scene) => scene.title.includes("River Flow")));
  assert.ok(storyboard.scenes.every((scene) => !scene.title.startsWith("#")));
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

test("long lecture: every source sentence is narrated (full coverage)", () => {
  // 16 headings x 8 sentences x ~10 words = ~1,280 words. At ~65 spoken
  // words per scene this needs ~20 scenes; a fixed cap would drop content.
  const sections: string[] = [];
  const allSentences: string[] = [];
  for (let h = 1; h <= 16; h += 1) {
    const sentences: string[] = [];
    for (let s = 1; s <= 8; s += 1) {
      const sentence = `Section ${h} fact ${s} explains an important concept number ${h}${s} clearly today.`;
      sentences.push(sentence);
      allSentences.push(sentence);
    }
    sections.push(`# Part ${h}\n${sentences.join(" ")}`);
  }
  const longLecture = sections.join("\n\n");
  const storyboard = buildLocalStoryboard(longLecture);
  assert.ok(storyboard.scenes.length >= 20, `expected >= 20 scenes, got ${storyboard.scenes.length}`);
  assert.ok(storyboard.scenes.length <= 60);
  const narration = storyboard.scenes.map((scene) => scene.description).join(" ");
  for (const sentence of allSentences) {
    assert.ok(narration.includes(sentence), `dropped sentence: ${sentence}`);
  }
  for (const scene of storyboard.scenes) {
    const words = scene.description.split(/\s+/).filter(Boolean).length;
    assert.ok(words <= 75, `scene narration too long (${words} words): ${scene.description.slice(0, 60)}`);
  }
});

test("long Arabic lecture keeps every sentence in the narration", () => {
  const sections: string[] = [];
  const allSentences: string[] = [];
  for (let h = 1; h <= 6; h += 1) {
    const sentences: string[] = [];
    for (let s = 1; s <= 6; s += 1) {
      const sentence = `الدرس ${h} الفكرة ${s} تشرح مفهوما مهما في ${h}${s} بوضوح تام اليوم.`;
      sentences.push(sentence);
      allSentences.push(sentence);
    }
    sections.push(`# القسم ${h}\n${sentences.join(" ")}`);
  }
  const storyboard = buildLocalStoryboard(sections.join("\n\n"));
  const narration = storyboard.scenes.map((scene) => scene.description).join(" ");
  for (const sentence of allSentences) {
    assert.ok(narration.includes(sentence), `dropped Arabic sentence: ${sentence}`);
  }
});
