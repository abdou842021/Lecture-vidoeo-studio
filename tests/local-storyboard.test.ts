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

test("classifies segments into comparison, timeline, cause-effect, classification and example templates", () => {
  const text = `# Getting Started
Welcome to this lesson about choosing the right tense for every sentence today.

# Comparing Two Forms
The present perfect differs from the past simple whereas the past simple shows a finished time. Unlike the present perfect, it mentions exactly when the action happened yesterday.

# A Short History
The library opened in 1998 with one small room. It moved to a bigger building in 2005. Volunteers catalogued the first books in 2010 during the summer.

# Cause and Effect
Heavy rain causes flooding because the river rises quickly. Therefore farmers must move animals to higher ground.

# Types of Sentences
There are four types of sentences in English grammar today. Declarative sentences make statements clearly. Interrogative sentences ask questions clearly. Imperative sentences give commands clearly. Exclamatory sentences show strong feeling.

# A Helpful Example
For example, learners practice speaking in short daily conversations with a partner.

# Putting It Together
Review the forms and choose the right tense for each sentence practice.`;
  const storyboard = buildLocalStoryboard(text, { targetScenes: 7 });
  const byTitlePart = (part: string) => storyboard.scenes.find((scene) => scene.title.includes(part));
  assert.equal(byTitlePart("Comparing")?.diagramType, "comparison");
  assert.equal(byTitlePart("Comparing")?.kind, "diagram");
  assert.equal(byTitlePart("Short History")?.diagramType, "timeline");
  assert.equal(byTitlePart("Cause and Effect")?.diagramType, "flowchart");
  assert.ok(["matrix", "hierarchy"].includes(byTitlePart("Types of Sentences")?.diagramType ?? ""));
  const example = byTitlePart("Helpful Example");
  assert.equal(example?.kind, "image");
  assert.equal(example?.layout, "split-media");
});

test("classifies 'comparing/contrasts' wording and decade sequences", () => {
  const text = `# Opening Frame
This lesson studies how different economic systems organize production and exchange in modern societies today.
We begin by framing the basic problem of scarcity that every society must solve somehow.

# Market Systems
Comparing a command economy with a market economy contrasts who decides what gets produced in each system today.
In a command system planners set output targets for every factory across the whole country.
In a market system prices emerge from countless voluntary exchanges between buyers and sellers everywhere.

# Decades of Change
During the 1970s oil shocks doubled energy prices in many industrial countries around the world.
By the 1980s deregulation reshaped banking, airlines, and telecommunications across several economies.
The 1990s then brought rapid growth in computer networks and global supply chains everywhere.

# Closing Thoughts
These systems keep evolving as technology and politics reshape incentives for firms and households.`;
  const storyboard = buildLocalStoryboard(text, { targetScenes: 3 });
  const byTitlePart = (part: string) => storyboard.scenes.find((scene) => scene.title.includes(part));
  assert.equal(byTitlePart("Market Systems")?.diagramType, "comparison");
  assert.equal(byTitlePart("Decades of Change")?.diagramType, "timeline");
});

test("scene titles never end on a dangling connector or preposition", () => {
  const text = "An economy is a system that distributes scarce resources to meet the needs and wants of a society with limited means. Markets coordinate millions of decisions by firms and households across the whole system every day. Governments set rules and provide public goods that private markets tend to underproduce over time.";
  const storyboard = buildLocalStoryboard(text);
  for (const scene of storyboard.scenes) {
    assert.ok(!/\b(and|or|the|a|an|to|of|in|on|for|with|by|at|as)$/i.test(scene.title.trim()), `dangling title: ${scene.title}`);
    assert.ok(!/\b(and|or|the|a|an|to|of|in|on|for|with|by|at|as)$/i.test(scene.visualText.trim()), `dangling visualText: ${scene.visualText}`);
  }
});

test("mid-lecture plain scenes do not default to recap-checklist layout", () => {
  const sections: string[] = [];
  for (let h = 1; h <= 5; h += 1) {
    sections.push(`# Topic ${h}\nFact ${h} one explains an important idea in clear simple words today. Fact ${h} two adds supporting detail with a concrete everyday example here.`);
  }
  const storyboard = buildLocalStoryboard(sections.join("\n\n"));
  const midScenes = storyboard.scenes.slice(1, -1);
  assert.ok(midScenes.length >= 2);
  for (const scene of midScenes) {
    assert.notEqual(scene.layout, "recap-checklist", `mid-lecture recap layout on: ${scene.title}`);
  }
  assert.equal(storyboard.scenes[storyboard.scenes.length - 1].layout, "recap-checklist");
});

test("a single passing comparison mention does not force a comparison diagram", () => {
  const text = `# Opening
This lesson explains how economists measure prices and employment in modern economies today.
We will define three key indicators that governments publish every single month.

# Price Indicators
Economists track the consumer price index every month in every country around the world.
Comparing inflation across decades requires careful adjustment for basket changes over time.
Unemployment figures are published separately by the national statistics office each quarter.
Fiscal budgets are debated in parliament before the final vote is taken in spring.

# Closing
These indicators together guide decisions about interest rates and public spending today.`;
  const storyboard = buildLocalStoryboard(text, { targetScenes: 3 });
  const indicators = storyboard.scenes.find((scene) => scene.title.includes("Price Indicators"));
  assert.ok(indicators);
  assert.notEqual(indicators.diagramType, "comparison");
});

test("long-sentence titles are word-capped and bullets never end dangling", () => {
  const text = "Digital platforms, climate policy, ageing populations, and housing costs are reshaping every modern economy in deep and lasting ways today. Sustainable growth must also respect ecological limits because resources are finite across generations everywhere on earth.";
  const storyboard = buildLocalStoryboard(text);
  for (const scene of storyboard.scenes) {
    assert.ok(scene.title.split(/\s+/).filter(Boolean).length <= 8, `title too long: ${scene.title}`);
    for (const bullet of scene.bullets) {
      assert.ok(!/\b(and|or|the|a|an|to|of|in|on|for|with|by|at|as|because|when|while|which|that)$/i.test(bullet.trim()), `dangling bullet: ${bullet}`);
    }
  }
});

test("strong hierarchy vocabulary in opening sentences yields a cards diagram", () => {
  const text = `# Opening
This lesson maps how economic activity is organised from households up to governments today.
We begin with the overall structure before examining each level in detail below.

# Structure of the Economy
Evaluation therefore depends on explicit criteria rather than on raw output totals alone.
The hierarchy of economic activity can be visualised as nested levels of decision making.
Households and firms occupy the base level where most daily exchanges take place.
Markets and institutions form the intermediate level that coordinates those exchanges.
Governments occupy the highest formal level because they set the rules for everyone.

# Closing
Understanding this structure helps us place every later topic in its proper context today.`;
  const storyboard = buildLocalStoryboard(text, { targetScenes: 3 });
  const hierarchyScene = storyboard.scenes.find((scene) => scene.title.includes("Structure"));
  assert.ok(hierarchyScene, storyboard.scenes.map((s) => s.title).join(" | "));
  assert.equal(hierarchyScene.diagramType, "cards");
  assert.equal(hierarchyScene.kind, "diagram");
});

test("a classification opening segment is visualized as cards even when first", () => {
  const text = `# Economies
An economy is a system that distributes scarce resources to meet the needs of a society today.
Economies are traditionally classified into four types: traditional, command, market, and mixed economies in every textbook.
In a traditional economy decisions follow customs passed down through many generations of families everywhere.
A command economy is centrally planned by the government for the whole country and its industries.
A market economy relies on supply and demand between voluntary buyers and sellers in open exchange.
Most modern economies are mixed economies combining markets with regulation and public services today.`;
  const storyboard = buildLocalStoryboard(text);
  const first = storyboard.scenes[0];
  assert.equal(first.kind, "diagram", `first scene kind=${first.kind} title=${first.title}`);
  assert.ok(["cards", "matrix"].includes(first.diagramType ?? ""), `first scene diagramType=${first.diagramType}`);
});

test("a giant table-like sentence is split across scenes instead of one minutes-long scene", () => {
  const clauses: string[] = [];
  for (let i = 1; i <= 24; i += 1) clauses.push(`item ${i} explains concept number ${i} in clear simple words today`);
  const giant = clauses.join(", ") + ".";
  const storyboard = buildLocalStoryboard(giant);
  assert.ok(storyboard.scenes.length >= 2, `expected split, got ${storyboard.scenes.length} scene(s)`);
  for (const scene of storyboard.scenes) {
    const words = scene.description.split(/\s+/).filter(Boolean).length;
    assert.ok(words <= 75, `scene narration too long (${words} words)`);
  }
  const narration = storyboard.scenes.map((s) => s.description).join(" ");
  assert.ok(narration.includes("item 1") && narration.includes("item 24"), "tail items dropped");
});

test("Arabic health-claim lecture maps to topical English media queries, not generic classroom", () => {
  const arabic = "التحقق من ادعاء صحي على الإنترنت يبدأ بتحديد المصدر الأصلي للادعاء وفحص الدراسات الطبية التي يستند إليها. لا تصدق أي علاج دون دليل من طبيب مختص أو دراسة محكمة منشورة في مجلة موثوقة. قارن الادعاء الصحي بمصدرين مستقلين على الأقل قبل مشاركته مع الآخرين.";
  const storyboard = buildLocalStoryboard(arabic);
  const queries = storyboard.scenes.map((s) => s.mediaQuery).join(" ");
  assert.ok(/doctor|fact checking|health/.test(queries), `expected topical query, got: ${queries}`);
  assert.ok(!/^teacher classroom education$/.test(storyboard.scenes[0].mediaQuery));
});

test("lecture over 3,900 words widens the per-scene narration budget instead of dropping sentences", () => {
  // 60 headings x 7 sentences x 10 words = 4,200 narration words, plus
  // 60 x 3 heading words ("# Part N") = 4,380 words in total (> 3,900).
  // The 60-scene planner cap then binds, so the narration budget widens to
  // ceil(4380 / 60) = 73 words/scene. Each 70-word segment would lose its
  // last sentence at the old 65-word budget, so full coverage here proves
  // the widening path in buildLocalStoryboard.
  const sections: string[] = [];
  const allSentences: string[] = [];
  let n = 0;
  for (let h = 1; h <= 60; h += 1) {
    const sentences: string[] = [];
    for (let s = 1; s <= 7; s += 1) {
      n += 1;
      const sentence = `Fact ${n} explains concept ${n} clearly in simple words today.`;
      sentences.push(sentence);
      allSentences.push(sentence);
    }
    sections.push(`# Part ${h}\n${sentences.join(" ")}`);
  }
  const lectureText = sections.join("\n\n");
  const totalWords = lectureText.trim().split(/\s+/).filter(Boolean).length;
  assert.ok(totalWords > 3900, `fixture must exceed 3,900 words, got ${totalWords}`);
  const widenedBudget = Math.min(140, Math.ceil(totalWords / 60));
  assert.ok(widenedBudget > 65, `fixture must widen the budget past 65, got ${widenedBudget}`);

  const storyboard = buildLocalStoryboard(lectureText);
  assert.equal(storyboard.scenes.length, 60);
  const narration = storyboard.scenes.map((scene) => scene.description).join(" ");
  for (const sentence of allSentences) {
    assert.ok(narration.includes(sentence), `dropped sentence over 3,900 words: ${sentence}`);
  }
  let maxSceneWords = 0;
  for (const scene of storyboard.scenes) {
    const words = scene.description.split(/\s+/).filter(Boolean).length;
    maxSceneWords = Math.max(maxSceneWords, words);
    assert.ok(words <= widenedBudget, `scene narration ${words} words exceeds widened budget ${widenedBudget}`);
  }
  // Some scenes must actually use the widened budget (> 65 words), which is
  // the behaviour that differs from the <= 3,900-word path.
  assert.ok(maxSceneWords > 65, `expected a scene to use the widened budget, max was ${maxSceneWords}`);
});

test("beyond the 60 x 140-word ceiling the planner caps scenes and truncates the tail", () => {
  // 60 headings x 15 sentences x 10 words = 9,000 narration words (+180
  // heading words) > 60 x 140 = 8,400-word ceiling. The documented
  // behaviour (feature-inventory Stage 8) is silent tail truncation at the
  // cap, so pin it: 60 scenes of at most 140 words, opening kept, closing
  // sentences of the last segment dropped.
  const sections: string[] = [];
  const allSentences: string[] = [];
  let n = 0;
  for (let h = 1; h <= 60; h += 1) {
    const sentences: string[] = [];
    for (let s = 1; s <= 15; s += 1) {
      n += 1;
      const sentence = `Fact ${n} explains concept ${n} clearly in simple words today.`;
      sentences.push(sentence);
      allSentences.push(sentence);
    }
    sections.push(`# Part ${h}\n${sentences.join(" ")}`);
  }
  const storyboard = buildLocalStoryboard(sections.join("\n\n"));
  assert.equal(storyboard.scenes.length, 60);
  for (const scene of storyboard.scenes) {
    const words = scene.description.split(/\s+/).filter(Boolean).length;
    assert.ok(words <= 140, `scene narration ${words} words exceeds the 140-word ceiling`);
  }
  const narration = storyboard.scenes.map((scene) => scene.description).join(" ");
  assert.ok(narration.includes(allSentences[0]), "opening sentence must survive truncation");
  assert.ok(!narration.includes(allSentences[allSentences.length - 1]), "final sentence should be truncated beyond the ceiling");
});

test("Arabic lectures get English stock-search queries", () => {
  const arabic = "المضارع التام هو زمن يربط الماضي بالحاضر ويستعمل للأحداث التي لها أثر باق إلى الآن في حياة المتكلم. يتكون المضارع التام من الفاعل ثم have أو has ثم التصريف الثالث للفعل نفسه.";
  const storyboard = buildLocalStoryboard(arabic);
  for (const scene of storyboard.scenes) {
    assert.ok(!/[\u0600-\u06FF]/.test(scene.mediaQuery), `Arabic mediaQuery: ${scene.mediaQuery}`);
  }
});

test("over-long comma-less sentences split without dangling endings", () => {
  // One giant sentence (quiz-style text often arrives with almost no
  // punctuation): hard word-splitting must break at phrase boundaries,
  // never ending a scene on "of the" / "and a" style fragments.
  const words: string[] = [];
  for (let i = 0; i < 90; i += 1) words.push(`token${i}`);
  const giant = `Which element of the plot does the opening of the letter and the blowing open of the window reveal about the character and the hidden message in the seal`;
  const text = [giant, ...words.slice(0, 40).join(" "), "final closing sentence that ends properly here."].join(" ");
  const storyboard = buildLocalStoryboard(text);
  const dangling = /\b(the|a|an|of|to|in|on|for|with|and|or|but)\s*$/i;
  for (const scene of storyboard.scenes) {
    assert.ok(!dangling.test(scene.description.trim()), `dangling narration ending: ${scene.description.slice(-50)}`);
  }
});

test("narration over the char budget cuts at a clause boundary, not mid-phrase", () => {
  const clause = "the wax seal on the letter bore his family mark clearly";
  const longSentence = `${Array.from({ length: 12 }, () => clause).join(", ")} and shown to every guest in the hall today.`;
  const storyboard = buildLocalStoryboard(longSentence);
  const dangling = /\b(the|a|an|of|to|in|on|for|with|and|or|but)\s*$/i;
  for (const scene of storyboard.scenes) {
    assert.ok(!dangling.test(scene.description.trim()), `mid-phrase cut: ${scene.description.slice(-60)}`);
    assert.ok(!/[,;:]$/.test(scene.description.trim()), `trailing clause comma: ${scene.description.slice(-60)}`);
  }
});

test("loosely-defined copula statements route to quote-spotlight definition scenes", () => {
  const text = [
    "# Lesson Opening",
    "This lesson reviews key literary terms that appear frequently in examinations today.",
    "",
    "# Definitions",
    "A folktale is a traditional story passed down through generations by word of mouth.",
    "A dynamic character changes significantly during the course of a story's events.",
    "",
    "# Closing",
    "Review these definitions before the examination session begins tomorrow."
  ].join("\n");
  const storyboard = buildLocalStoryboard(text, { targetScenes: 3 });
  const definitionScenes = storyboard.scenes.filter((s) => /folktale|dynamic character/.test(s.description));
  assert.ok(definitionScenes.length >= 1, "expected at least one definition scene");
  assert.ok(definitionScenes.every((s) => s.layout === "quote-spotlight" || s.kind === "title"), `definition routing: ${definitionScenes.map((s) => `${s.kind}/${s.layout}`).join(", ")}`);
});

test("question with short options routes to a quiz diagram with the intact question", () => {
  const text = [
    "# Quiz Time",
    "Let us test your understanding of plot elements with one question now.",
    "",
    "# Question One",
    "Which element of the plot does the opening blow of wind reveal?",
    "Foreshadowing the storm ahead.",
    "The climax of the story.",
    "The theme of survival.",
    "The falling action scene.",
    "",
    "# Wrap Up",
    "Check your answers against the key before you leave the classroom today."
  ].join("\n");
  const storyboard = buildLocalStoryboard(text, { targetScenes: 3 });
  const questionScene = storyboard.scenes.find((s) => s.description.includes("Which element"));
  assert.ok(questionScene, "question scene missing");
  assert.equal(questionScene.kind, "diagram");
  assert.equal(questionScene.diagramType, "quiz");
  assert.ok(questionScene.visualText.includes("Which element"), `question visualText truncated: ${questionScene.visualText}`);
});

test("glossary-style segments route to vocabulary term cards", () => {
  const text = [
    "# Lesson Opening",
    "Today we will learn a small set of everyday nouns with pictures attached.",
    "",
    "# New Words",
    "rabbit = أرنب",
    "book = كتاب",
    "garden = حديقة",
    "window = نافذة",
    "",
    "# Closing",
    "Practice these words out loud before the next lesson begins tomorrow."
  ].join("\n");
  const storyboard = buildLocalStoryboard(text, { targetScenes: 3 });
  const vocabScene = storyboard.scenes.find((s) => s.diagramType === "vocabulary");
  assert.ok(vocabScene, "expected a vocabulary scene");
  assert.equal(vocabScene.kind, "diagram");
  assert.ok((vocabScene.terms || []).some((t) => t.term === "rabbit" && (t.meaning || "").includes("أرنب")), `terms: ${JSON.stringify(vocabScene.terms)}`);
  assert.ok((vocabScene.terms || []).length >= 3);
});

test("enumerated examples route to a flowchart sequence, single example stays media", () => {
  const text = [
    "# Opening",
    "Water changes state in several familiar ways around us every day here.",
    "",
    "# Examples In Daily Life",
    "For example, ice melts into water when the kitchen warms up slowly.",
    "For example, water boils into steam when the kettle reaches full heat.",
    "For example, steam condenses into droplets on a cold window pane.",
    "",
    "# Closing",
    "Observe these changes carefully during your next science lesson at school."
  ].join("\n");
  const storyboard = buildLocalStoryboard(text, { targetScenes: 3 });
  const exampleScene = storyboard.scenes.find((s) => s.description.includes("For example"));
  assert.ok(exampleScene, "example scene missing");
  assert.equal(exampleScene.kind, "diagram");
  assert.equal(exampleScene.diagramType, "flowchart");
});
