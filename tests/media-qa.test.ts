import assert from "node:assert/strict";
import { test } from "node:test";
import {
  aspectClass,
  assetNameFromUrl,
  isRenderableStageUrl,
  mediaQueryTokens,
  semanticMatch,
  validatePlanMedia,
  validatePlanMediaAsync,
  validateSceneMedia,
  validateVocabularyTerms,
  verifyAssetUrl
} from "../video-engine/media-qa.mjs";
import {
  auditFrame,
  mediaSlotFor,
  sceneWindows
} from "../video-engine/scene-qa.mjs";

test("semanticMatch requires early title evidence, not just any tag hit", () => {
  const good = semanticMatch(
    { title: "Sunlight Through Green Leaves.jpg" },
    "green leaves sunlight"
  );
  assert.equal(good.strong, true);
  assert.ok(good.score >= 3);

  const buried = semanticMatch(
    { title: "Neon Heart Speech Bubble Fire Border Clip" },
    "green leaves sunlight"
  );
  assert.equal(buried.strong, false);
  assert.equal(buried.score, 0);

  // Generic-only queries collapse to zero specific tokens.
  assert.deepEqual(mediaQueryTokens("teacher classroom education"), []);
});

test("validatePlanMedia rejects wrong photo, empty slot, diagram abuse", () => {
  const wrongPhoto = {
    schemaVersion: 1,
    scenes: [
      {
        id: 1,
        kind: "image",
        layout: "split-media",
        title: "River",
        mediaQuery: "river flowing green valley",
        assetUrl: "https://upload.wikimedia.org/wikipedia/commons/x.jpg",
        assetName: "Classroom teacher school.jpg"
      }
    ]
  };
  const bad = validatePlanMedia(wrongPhoto);
  assert.equal(bad.ok, false);
  assert.ok(bad.issues.some((i) => /does not match query/.test(i)));

  const emptySlot = {
    schemaVersion: 1,
    scenes: [
      { id: 1, kind: "image", layout: "split-media", title: "River", mediaQuery: "river valley" }
    ]
  };
  const missing = validatePlanMedia(emptySlot, { requireMediaForKinds: ["image"] });
  assert.equal(missing.ok, false);
  assert.ok(missing.issues.some((i) => /media required but missing/.test(i)));

  const diagramWithPhoto = {
    schemaVersion: 1,
    scenes: [
      {
        id: 1,
        kind: "diagram",
        diagramType: "flowchart",
        layout: "diagram-visual",
        title: "Steps",
        bullets: ["one", "two"],
        assetUrl: "https://upload.wikimedia.org/wikipedia/commons/x.jpg"
      }
    ]
  };
  const badDiagram = validatePlanMedia(diagramWithPhoto);
  assert.equal(badDiagram.ok, false);
  assert.ok(badDiagram.issues.some((i) => /must not carry stock media/.test(i)));

  const portraitInSplit = {
    id: 2,
    kind: "image",
    layout: "split-media",
    mediaFit: "contain",
    title: "Leaves",
    mediaQuery: "green leaves",
    assetUrl: "https://upload.wikimedia.org/wikipedia/commons/x.jpg",
    assetName: "Green Leaves Canopy.jpg",
    assetWidth: 800,
    assetHeight: 1200
  };
  assert.ok(validateSceneMedia(portraitInSplit).some((i) => /empty side bars|portrait source/.test(i)));
});

test("assetNameFromUrl uses Wikimedia filenames as match evidence", () => {
  assert.equal(
    assetNameFromUrl("https://thumb.wikimedia.org/wikipedia/commons/thumb/2/27/Green_leaves_and_plants_growing_on_forest_floor.jpg/1920px-Green_leaves_and_plants_growing_on_forest_floor.jpg"),
    "Green leaves and plants growing on forest floor"
  );
  assert.equal(
    assetNameFromUrl("https://upload.wikimedia.org/wikipedia/commons/1/11/A_stoma_on_croton_leaf.jpg"),
    "A stoma on croton leaf"
  );
  assert.equal(assetNameFromUrl("https://live.staticflickr.com/2694/5860601572_3c163a1daa.jpg"), "");

  // No assetName, but the Wikimedia filename proves the match: gate passes.
  const nameless = validateSceneMedia({
    id: 9, kind: "image", layout: "split-media", mediaFit: "cover", title: "Leaves",
    mediaQuery: "green leaves sunlight",
    assetUrl: "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/27/Green_leaves_and_plants_growing_on_forest_floor_in_a_shaded_area.jpg/1920px-Green_leaves_and_plants_growing_on_forest_floor_in_a_shaded_area.jpg",
    assetWidth: 1920, assetHeight: 1080
  });
  assert.ok(!nameless.some((i) => /assetName|does not match/.test(i)), nameless.join("; "));

  // Opaque CDN URL without assetName still fails closed.
  const opaque = validateSceneMedia({
    id: 10, kind: "image", layout: "split-media", mediaFit: "cover", title: "Leaves",
    mediaQuery: "green leaves sunlight",
    assetUrl: "https://live.staticflickr.com/2694/5860601572_3c163a1daa.jpg",
    assetWidth: 1920, assetHeight: 1080
  });
  assert.ok(opaque.some((i) => /no assetName/.test(i)), opaque.join("; "));
});

test("validatePlanMedia passes a matching landscape photo and a diagram", () => {
  const good = {
    schemaVersion: 1,
    scenes: [
      {
        id: 1,
        kind: "image",
        layout: "split-media",
        mediaFit: "cover",
        title: "Leaves",
        mediaQuery: "green leaves sunlight",
        assetUrl: "https://upload.wikimedia.org/wikipedia/commons/x.jpg",
        assetName: "Sunlight Through Green Leaves.jpg",
        assetWidth: 1920,
        assetHeight: 1080
      },
      {
        id: 2,
        kind: "diagram",
        diagramType: "flowchart",
        layout: "diagram-visual",
        title: "Steps",
        bullets: ["Sunlight hits chlorophyll", "Roots absorb water"]
      }
    ]
  };
  const result = validatePlanMedia(good);
  assert.equal(result.ok, true, result.issues.join("; "));
});

test("vocabulary terms: requireTermImages flags missing pictures", () => {
  const scene = {
    id: 3,
    kind: "diagram",
    diagramType: "vocabulary",
    terms: [
      { term: "rabbit", imageUrl: "https://upload.wikimedia.org/wikipedia/commons/r.jpg" },
      { term: "book" }
    ]
  };
  const strict = validateVocabularyTerms(scene, { requireTermImages: true });
  // Strict term mode also fails closed on a picture with no stored title
  // (pre-imageTitle plans cannot prove the rabbit picture matches).
  assert.equal(strict.length, 2);
  assert.match(strict[0], /"rabbit".*no stored title/);
  assert.match(strict[1], /"book" has no picture/);
  assert.equal(validateVocabularyTerms(scene).length, 0);

  // A stored title that does not match the term is rejected even outside
  // strict term mode.
  const wrongPicture = validateVocabularyTerms({
    id: 3, kind: "diagram", diagramType: "vocabulary",
    terms: [{ term: "rabbit", imageUrl: "https://upload.wikimedia.org/wikipedia/commons/r.jpg", imageTitle: "Classroom teacher school students" }]
  });
  assert.equal(wrongPicture.length, 1);
  assert.match(wrongPicture[0], /does not match the term/);
});

test("isRenderableStageUrl allows stock hosts and rejects arbitrary hosts", () => {
  assert.equal(isRenderableStageUrl("https://upload.wikimedia.org/wikipedia/commons/a.jpg"), true);
  assert.equal(isRenderableStageUrl("https://thumb.wikimedia.org/wikipedia/commons/thumb/a.jpg/640px-a.jpg"), true);
  assert.equal(isRenderableStageUrl("https://live.staticflickr.com/123/photo.jpg"), true);
  assert.equal(isRenderableStageUrl("https://evil-flickr.example.com/photo.jpg"), false);
  assert.equal(isRenderableStageUrl("http://upload.wikimedia.org/a.jpg"), false);
  assert.equal(isRenderableStageUrl("https://upload.wikimedia.org/a.svg"), false);
  assert.equal(isRenderableStageUrl("not-a-url"), false);
});

function syntheticFrame(width: number = 480, height: number = 270, fill: (x: number, y: number, w: number, h: number) => [number, number, number]) {
  const data = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 3;
      const [r, g, b] = fill(x, y, width, height);
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
    }
  }
  return { width, height, data };
}

test("auditFrame rejects an empty (flat) media slot", () => {
  const frame = syntheticFrame(480, 270, () => [18, 24, 38]);
  const { issues } = auditFrame(frame, {
    id: 1, kind: "image", layout: "split-media", assetUrl: "https://upload.wikimedia.org/x.jpg"
  }, { portrait: false });
  assert.ok(issues.some((i) => /flat\/empty|blank/.test(i)), issues.join("; "));
});

test("auditFrame accepts a smooth isoluminant colored photo filling the slot", () => {
  // Outside panel is dark blue-gray. Inside the slot: smooth pink/red
  // gradient whose luminance stays close to the panel band (blue panel
  // luminance ~0.22, pink luminance varies 0.18-0.30 with almost no
  // cell-to-cell luminance steps). Luminance-only fill scoring rejected
  // this shape (the real stoma/river frames); RGB distance must catch it.
  // The slot now mirrors RTL geometry, so use an RTL scene (panel left).
  const frame = syntheticFrame(480, 270, (x, y, w, h) => {
    const inSlot = x > w * 0.07 && x < w * 0.47 && y > h * 0.15 && y < h * 0.72;
    if (!inSlot) return [40, 70, 130];
    const t = (x / w + y / h) / 2;
    return [Math.round(150 + 60 * t), Math.round(70 + 30 * t), Math.round(110 + 40 * t)];
  });
  const { checks, issues } = auditFrame(frame, {
    id: 1, kind: "image", layout: "split-media", title: "دورة الماء", assetUrl: "https://upload.wikimedia.org/x.jpg"
  }, { portrait: false });
  assert.ok(checks.slotFillRatio >= 0.65, JSON.stringify(checks));
  assert.ok(!issues.some((i) => /filled/.test(i)), issues.join("; "));
});

test("auditFrame accepts a textured photo filling the slot", () => {
  const frame = syntheticFrame(480, 270, (x, y, w, h) => {
    const inSlot = x > w * 0.56 && x < w * 0.94 && y > h * 0.16 && y < h * 0.79;
    if (!inSlot) return [18, 24, 38];
    const v = 60 + ((x * 7 + y * 13) % 140);
    return [v, Math.min(255, v + 30), Math.max(0, v - 20)];
  });
  const { checks, issues } = auditFrame(frame, {
    id: 1, kind: "image", layout: "split-media", assetUrl: "https://upload.wikimedia.org/x.jpg"
  }, { portrait: false });
  assert.equal(issues.length, 0, issues.join("; "));
  assert.ok(checks.slotFillRatio > 0.8);
});

test("auditFrame rejects a flat text block covering the slot", () => {
  const frame = syntheticFrame(480, 270, (x, y, w, h) => {
    const inSlot = x > w * 0.56 && x < w * 0.94 && y > h * 0.16 && y < h * 0.79;
    if (!inSlot) return [18, 24, 38];
    // Flat white "pill" covering the middle of the slot (text over picture).
    if (y > h * 0.40 && y < h * 0.62 && x > w * 0.60 && x < w * 0.90) return [245, 245, 245];
    const v = 60 + ((x * 7 + y * 13) % 140);
    return [v, v + 30, v - 20];
  });
  const { checks, issues } = auditFrame(frame, {
    id: 1, kind: "image", layout: "split-media", assetUrl: "https://upload.wikimedia.org/x.jpg"
  }, { portrait: false });
  assert.ok(checks.slotTextBlock === true || issues.some((i) => /text block|text covering/.test(i)), JSON.stringify({ checks, issues }));
});

test("mediaSlotFor mirrors the split-media geometry (LTR right, RTL left)", () => {
  const landscape = mediaSlotFor({ layout: "split-media", assetUrl: "x" }, false)!;
  assert.ok(landscape.x0 > 0.5 && landscape.x1 > 0.9);
  const portrait = mediaSlotFor({ layout: "split-media", assetUrl: "x" }, true)!;
  assert.ok(portrait.y0 > 0.3 && portrait.y1 < 0.75);
  assert.equal(mediaSlotFor({ layout: "recap-checklist" }, false), null);
  // Arabic/RTL scenes flip the grid: media panel is the first (left) track.
  const rtlSlot = mediaSlotFor({
    layout: "split-media", assetUrl: "x", title: "دورة الماء في الطبيعة", bullets: ["التبخر يبدأ"]
  }, false)!;
  assert.ok(rtlSlot.x0 < 0.2 && rtlSlot.x1 < 0.5, JSON.stringify(rtlSlot));

  // Narration-only Arabic (English title): the renderer's weighted
  // narration test must flip the slot too, so QA audits the panel the
  // renderer actually drew.
  const narrationRtl = mediaSlotFor({
    layout: "split-media", assetUrl: "x", title: "Lesson",
    description: "هذا شرح مفصل ومبسط لدرس اليوم الذي سنتعلمه معا خطوة بخطوة"
  }, false)!;
  assert.ok(narrationRtl.x0 < 0.2 && narrationRtl.x1 < 0.5, JSON.stringify(narrationRtl));

  // Big captions reserve 23% of WIDTH (=41% of height at 16:9) in the
  // renderer, so the panel ends near y=0.54 — not the legacy 0.72, which
  // sampled scene background below the panel as a fake "text block".
  const bigCaption = mediaSlotFor({
    layout: "split-media", assetUrl: "x", title: "T", captionStyle: "big",
    captions: [{ startMs: 0, endMs: 1000, text: "hi" }], description: "hi"
  }, false, { width: 1920, height: 1080 })!;
  assert.ok(bigCaption.y1 > 0.50 && bigCaption.y1 < 0.58, JSON.stringify(bigCaption));
  assert.ok(bigCaption.y0 > 0.13 && bigCaption.y0 < 0.21, JSON.stringify(bigCaption));
  const standardCaption = mediaSlotFor({
    layout: "split-media", assetUrl: "x", title: "T", captionStyle: "standard",
    captions: [{ startMs: 0, endMs: 1000, text: "hi" }], description: "hi"
  }, false, { width: 1920, height: 1080 })!;
  assert.ok(standardCaption.y1 > 0.68 && standardCaption.y1 < 0.76, JSON.stringify(standardCaption));
});

test("auditFrame does not flag a full-bleed natural band as a text block", () => {
  const frame = syntheticFrame(480, 270, (x, y, w, h) => {
    const inSlot = x > w * 0.56 && x < w * 0.94 && y > h * 0.16 && y < h * 0.79;
    if (!inSlot) return [18, 24, 38];
    // Flat SKY band spanning the slot edge-to-edge (natural horizon).
    if (y > h * 0.40 && y < h * 0.52) return [245, 245, 245];
    const v = 60 + ((x * 7 + y * 13) % 140);
    return [v, v + 30, v - 20];
  });
  const { checks } = auditFrame(frame, {
    id: 1, kind: "image", layout: "split-media", assetUrl: "https://upload.wikimedia.org/x.jpg"
  }, { portrait: false });
  assert.equal(checks.slotTextBlock, false, JSON.stringify(checks));
});

test("aspectClass + unknown-size split-media gate fail closed", () => {
  assert.equal(aspectClass(1920, 1080), "landscape");
  assert.equal(aspectClass(800, 1200), "portrait");
  assert.equal(aspectClass(1000, 1000), "square");
  assert.equal(aspectClass(undefined, undefined), "unknown");

  const unknownSize = validateSceneMedia({
    id: 9, kind: "image", layout: "split-media", title: "Leaves",
    mediaQuery: "green leaves sunlight",
    assetUrl: "https://upload.wikimedia.org/wikipedia/commons/x.jpg",
    assetName: "Sunlight Through Green Leaves.jpg"
  });
  assert.ok(unknownSize.some((i) => /unknown dimensions/.test(i)), unknownSize.join("; "));
});

test("verifyAssetUrl + async plan gate catch dead assets", async () => {
  const deadFetch = async () => ({
    ok: false,
    status: 404,
    headers: { get: () => "text/html" },
    body: { cancel: async () => undefined }
  });
  const dead = await verifyAssetUrl("https://upload.wikimedia.org/dead.jpg", { fetchImpl: deadFetch });
  assert.equal(dead.ok, false);
  assert.equal(dead.status, 404);

  const liveFetch = async () => ({
    ok: true,
    status: 200,
    headers: { get: (name: string) => (name.toLowerCase() === "content-type" ? "image/jpeg" : null) },
    body: { cancel: async () => undefined }
  });
  const live = await verifyAssetUrl("https://upload.wikimedia.org/alive.jpg", { fetchImpl: liveFetch });
  assert.equal(live.ok, true);

  const project = {
    schemaVersion: 1,
    scenes: [{
      id: 1, kind: "image", layout: "split-media", mediaFit: "cover",
      title: "Leaves", mediaQuery: "green leaves sunlight",
      assetUrl: "https://upload.wikimedia.org/dead.jpg",
      assetName: "Sunlight Through Green Leaves.jpg",
      assetWidth: 1920, assetHeight: 1080
    }]
  };
  const gated = await validatePlanMediaAsync(project, { fetchImpl: deadFetch });
  assert.equal(gated.ok, false);
  assert.ok(gated.issues.some((i) => /asset unreachable/.test(i)), gated.issues.join("; "));
});

test("sceneWindows uses max(manual, audio+tail) like the renderer", () => {
  const windows = sceneWindows([
    { id: 1, duration: "00:10", audioDurationSec: 4 },
    { id: 2, duration: "00:05", audioDurationSec: 12 }
  ]);
  assert.equal(windows[0].durationSec, 10);
  assert.ok(Math.abs(windows[1].durationSec - 12.4) < 0.01);
  assert.equal(windows[1].startSec, 10);
});
