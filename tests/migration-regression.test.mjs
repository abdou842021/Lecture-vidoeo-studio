import test from "node:test";
import { validateCloudProjectSave } from "../lib/cloud-project-validation.ts";
import { applyEducationalPreset, EDUCATIONAL_PRESETS } from "../lib/educational-presets.ts";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { inspectEducationalVideo } from "../lib/video-quality.ts";
import { contrastRatio, getLessonTheme, LESSON_THEME_IDS } from "../lib/lesson-themes.ts";

import {
  addSceneLayer,
  createSceneVisualLayer,
  moveSceneLayer,
  moveSceneLayerToPointer,
  normalizeSceneLayers,
  nudgeSceneLayer,
  removeSceneLayer,
  updateSceneLayer,
} from "../lib/scene-layer-editor.ts";
import {
  buildVideoTimeline,
  frameToMilliseconds,
  millisecondsToFrame,
  resizeTimelineClipDurationMs,
  resolveNarratedSceneDurationMs,
} from "../lib/video-timeline.ts";
import {
  buildVideoMediaCredits,
  buildVideoProjectManifest,
  buildVideoSubRip,
} from "../lib/project-export-artifacts.ts";
import {
  buildSceneSearchQuery,
  mediaSearchTerms,
  rankSceneMediaResults,
  selectBestSceneMediaResult,
  selectMediaRendition,
} from "../lib/media-intelligence.ts";

function scene(overrides = {}) {
  return {
    id: "scene-1",
    title: "A lesson",
    bullets: ["First point"],
    durationInFrames: 90,
    visualKind: "concept",
    ...overrides,
  };
}

test("all lesson themes preserve readable text and accent contrast with a safe fallback", () => {
  for (const id of LESSON_THEME_IDS) {
    const theme = getLessonTheme(id);
    assert.ok(contrastRatio(theme.foreground, theme.background) >= 4.5, `${id} foreground contrast`);
    assert.ok(contrastRatio(theme.accent, theme.background) >= 3, `${id} accent contrast`);
    assert.ok(theme.diagramPalette.length >= 4, `${id} diagram palette`);
  }
  assert.equal(getLessonTheme().id, "clear-light");
  assert.equal(getLessonTheme("unknown-theme").id, "clear-light");
});

test("scene layers are normalized, bounded, and de-duplicated", () => {
  const layers = normalizeSceneLayers([
    { id: "a", kind: "text", text: "Title", x: 140, y: -5, width: 40, height: 20, fontSize: 28, color: "#ffffff", backgroundColor: "transparent", opacity: 2, rotation: 240, zIndex: 90, align: "center" },
    { id: "a", kind: "callout", text: "Duplicate", x: 0, y: 0, width: 20, height: 10, fontSize: 20, color: "#ffffff", backgroundColor: "#2457a6", opacity: 1, rotation: 0, zIndex: 1, align: "left" },
    { id: "bad", kind: "text", text: 12 },
  ]);
  assert.equal(layers.length, 1);
  assert.equal(layers[0].x, 60);
  assert.equal(layers[0].y, 0);
  assert.equal(layers[0].opacity, 1);
  assert.equal(layers[0].rotation, 180);
  assert.equal(layers[0].zIndex, 40);
});

test("scene layer CRUD and ordering preserve immutable scene data", () => {
  const original = scene();
  const first = createSceneVisualLayer("text", "layer-a");
  const second = createSceneVisualLayer("callout", "layer-b", 1);
  const added = addSceneLayer(addSceneLayer(original, first), second);
  assert.equal(original.layers, undefined);
  assert.equal(added.layers.length, 2);
  const updated = updateSceneLayer(added, "layer-a", { text: "Updated title" });
  assert.equal(updated.layers[0].text, "Updated title");
  const moved = moveSceneLayer(updated, "layer-a", 1);
  assert.equal(moved.layers[0].id, "layer-b");
  const removed = removeSceneLayer(moved, "layer-b");
  assert.deepEqual(removed.layers.map((item) => item.id), ["layer-a"]);
  assert.throws(() => updateSceneLayer(added, "missing", { text: "x" }), /Layer not found/);
});

test("pointer movement and keyboard nudging keep layers inside the canvas", () => {
  const layer = { ...createSceneVisualLayer("text", "layer"), x: 10, y: 10, width: 30, height: 20 };
  const moved = moveSceneLayerToPointer(layer, 190, 190, { left: 0, top: 0, width: 200, height: 200 });
  assert.deepEqual([moved.x, moved.y], [70, 80]);
  const nudged = nudgeSceneLayer(moved, "ArrowRight", 5);
  assert.equal(nudged.x, 70);
  assert.equal(nudgeSceneLayer(nudged, "ArrowUp", 5).y, 75);
});

test("video timeline is contiguous and uses safe frame-rate fallbacks", () => {
  const result = buildVideoTimeline([scene(), scene({ id: "scene-2", durationInFrames: 45 })], 0);
  assert.deepEqual(result.scenes.map((item) => [item.from, item.durationInFrames]), [[0, 90], [90, 45]]);
  assert.equal(result.durationInFrames, 135);
  assert.equal(result.durationMs, 4500);
  assert.equal(millisecondsToFrame(1000, 30), 30);
  assert.equal(frameToMilliseconds(45, 30), 1500);
});

test("narration timing and timeline resizing respect duration bounds", () => {
  assert.equal(resolveNarratedSceneDurationMs(3000, 5000), 5350);
  assert.equal(resolveNarratedSceneDurationMs(3000, 0), 3000);
  assert.equal(resizeTimelineClipDurationMs(5000, 10, 100), 6000);
  assert.equal(resizeTimelineClipDurationMs(500, -5000, 100), 1000);
});

test("bilingual media query extraction and relevance ranking select meaningful assets", () => {
  assert.deepEqual(mediaSearchTerms("The photosynthesis and chlorophyll"), ["photosynthesis", "chlorophyll"]);
  const query = buildSceneSearchQuery("Photosynthesis", "Plants use light energy to make glucose.", "chlorophyll");
  assert.match(query, /Photosynthesis/);
  const ranked = rankSceneMediaResults("photosynthesis chlorophyll", [
    { title: "City skyline", creator: "Urban collection", width: 1920, height: 1080 },
    { title: "Chlorophyll in photosynthesis", creator: "Plant science", width: 1920, height: 1080 },
  ]);
  assert.equal(ranked[0].title, "Chlorophyll in photosynthesis");
  assert.equal(selectBestSceneMediaResult(ranked, 21)?.title, "Chlorophyll in photosynthesis");
  assert.equal(selectBestSceneMediaResult([{ matchScore: 95, matchLabel: "Provider order" }]), null);
});

test("educational preflight flags broken graph links and out-of-range visual teaching cues", () => {
  const base = { id: "lesson", title: "Lesson", bullets: ["First", "Second"], durationInFrames: 90, visualKind: "process" };
  const report = inspectEducationalVideo([{
    ...base,
    diagram: { nodes: [{ id: "a", label: "A" }, { id: "b", label: "B" }], edges: [{ from: "a", to: "missing" }] },
    cues: [{ atMs: 4000, kind: "show-caption", text: "Late" }],
    grammarVisual: { stage: "practice", translations: [], answer: { english: "Answer", arabic: "Translation", revealAtMs: 4000 } },
  }]);
  const codes = report.issues.map((issue) => issue.code);
  assert.ok(codes.includes("scene.diagram.edges.invalid"));
  assert.ok(codes.includes("scene.cue.timing"));
  assert.ok(codes.includes("scene.grammar.answer.timing"));
});

test("portable project manifests preserve semantic diagrams, cues and grammar teaching data", () => {
  const scene = {
    id: "grammar-1", title: "Present continuous", subtitle: "Actions happening now",
    bullets: ["Subject + be + verb-ing"], narration: "Explain the present continuous.",
    durationInFrames: 150, visualKind: "process", layout: "diagram-visual",
    diagramType: "flowchart",
    diagram: { nodes: [{ id: "subject", label: "Subject", x: 20, y: 40 }, { id: "verb", label: "Be + verb-ing", x: 80, y: 40 }], edges: [{ from: "subject", to: "verb", label: "combines with" }] },
    cues: [{ atMs: 1200, kind: "highlight-node", target: "verb" }],
    grammarVisual: { stage: "practice", translations: ["Choose the correct form", "اختر الصيغة الصحيحة"], answer: { english: "She is reading.", arabic: "إنها تقرأ.", revealAtMs: 3500 } }
  };
  const manifest = buildVideoProjectManifest({ title: "Grammar lesson", scenes: [scene] });
  assert.deepEqual(manifest.scenes[0].diagram, scene.diagram);
  assert.deepEqual(manifest.scenes[0].cues, scene.cues);
  assert.deepEqual(manifest.scenes[0].grammarVisual, scene.grammarVisual);
});

test("automatic media matching forwards portrait and square ratios to both search attempts", async () => {
  const matcher = await readFile(new URL("../lib/media-matcher.ts", import.meta.url), "utf8");
  assert.equal((matcher.match(/searchFreeMedia\(query, options\.aspectRatio \?\? "16:9"\)/g) ?? []).length, 1);
  assert.equal((matcher.match(/searchFreeMedia\(fallbackQuery, options\.aspectRatio \?\? "16:9"\)/g) ?? []).length, 1);
});
test("AI bridge retains requested aspect ratio and full stock-media attribution", async () => {
  const route = await readFile(new URL("../app/api/bridge/projects/route.ts", import.meta.url), "utf8");
  assert.match(route, /aspectRatio\s*[,}]/);
  assert.match(route, /aspectRatio\s*\n\s*\}\);/);
  for (const field of ["assetAuthor", "assetAuthorUrl", "assetProvider", "assetSourceUrl", "assetLicense", "assetLicenseUrl"]) {
    assert.match(route, new RegExp("scene\\." + field + "\\s*="));
  }
  assert.match(route, /safeHttpsUrl\(raw\?\.assetSourceUrl\)/);
});

test("English and Arabic interface localization is mounted and exposed in studio navigation", async () => {
  const dictionary = await readFile(new URL("../lib/i18n.tsx", import.meta.url), "utf8");
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const layout = await readFile(new URL("../app/layout.tsx", import.meta.url), "utf8");
  assert.ok(dictionary.includes('aiDirector: "AI Director"'));
  assert.ok(dictionary.includes('aiDirector: "المخرج الذكي"'));
  assert.ok(dictionary.includes('interfaceLanguage: "Interface language"'));
  assert.ok(page.includes("InterfaceLanguageToggle"));
  assert.ok(page.includes('t("projects")'));
  assert.ok(layout.includes("<AppProviders>{children}</AppProviders>"));
});

test("portable project backup includes local binary media and restores it on import", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  for (const fragment of [
    "async function downloadProject()",
    "schemaVersion: 2",
    "listProjectMedia(currentProjectId)",
    "dataBase64: btoa(binary)",
    "function importProject(file?: File)",
    "await saveProjectMedia(importedProjectId, item.kind, item.file, item.sceneId)",
    "await clearProjectMedia(importedProjectId)",
    "100 * 1024 * 1024"
  ]) assert.ok(page.includes(fragment), "missing portable backup behavior: " + fragment);
});

test("cloud connection panel uses owner-only OTP sign-in and never enables public signup", async () => {
  const panel = await readFile(new URL("../components/CloudConnectionPanel.tsx", import.meta.url), "utf8");
  const client = await readFile(new URL("../lib/supabase-browser.ts", import.meta.url), "utf8");
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.ok(panel.includes("shouldCreateUser: false"));
  assert.ok(panel.includes("signInWithOtp"));
  assert.ok(panel.includes("lecture-video-private"));
  assert.ok(panel.includes('from("projects")'));
  assert.ok(panel.includes("/api/studio/diagnostics"));
  assert.ok(client.includes("NEXT_PUBLIC_SUPABASE_URL"));
  assert.ok(client.includes("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"));
  assert.ok(page.includes("<CloudConnectionPanel />"));
  assert.ok(panel.includes("Live synchronization requires the separate Lecture Video Studio Supabase project"));
});

test("AI Director propagates the project aspect ratio into generated and stock scene media", async () => {
  const director = await readFile(new URL("../lib/video-director.ts", import.meta.url), "utf8");
  const route = await readFile(new URL("../app/api/video/auto-produce/route.ts", import.meta.url), "utf8");
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.ok(director.includes('aspectRatio?: "16:9" | "9:16" | "1:1"'));
  assert.ok(director.includes('generateCloudflareImage(scene.imagePrompt, options.aspectRatio ?? "16:9")'));
  assert.ok(director.includes('aspectRatio: options.aspectRatio ?? "16:9"'));
  assert.ok(route.includes("aspectRatio: body?.aspectRatio"));
  assert.ok(page.includes("aspectRatio,\n          autoVoice: directorAutoVoice"));
});

test("generated educational images honor the selected project aspect ratio", async () => {
  const matcher = await readFile(new URL("../lib/media-matcher.ts", import.meta.url), "utf8");
  const route = await readFile(new URL("../app/api/media/generate-image/route.ts", import.meta.url), "utf8");
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.ok(matcher.includes('aspectRatio: "16:9" | "9:16" | "1:1" = "16:9"'));
  assert.ok(matcher.includes("vertical composition"));
  assert.ok(matcher.includes("square composition"));
  assert.ok(route.includes("generateCloudflareImage(prompt, aspectRatio)"));
  assert.ok(page.includes("aspectRatio })"));
});

test("Next.js route and global error boundaries provide safe recovery actions", async () => {
  const routeError = await readFile(new URL("../app/error.tsx", import.meta.url), "utf8");
  const globalError = await readFile(new URL("../app/global-error.tsx", import.meta.url), "utf8");
  assert.ok(routeError.includes("reset()"));
  assert.ok(routeError.includes('href="/"'));
  assert.ok(globalError.includes("<html lang="));
  assert.ok(globalError.includes("reset()"));
});

test("cloud project library saves and restores owner-scoped scenes and private media", async () => {
  const cloud = await readFile(new URL("../lib/cloud-projects.ts", import.meta.url), "utf8");
  const library = await readFile(new URL("../components/CloudProjectLibrary.tsx", import.meta.url), "utf8");
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.ok(cloud.includes('eq("owner_id", user.id)'));
  assert.ok(cloud.includes('from("projects")'));
  assert.ok(cloud.includes('from("scenes")'));
  assert.ok(cloud.includes('from("assets")'));
  assert.ok(cloud.includes('createSignedUrl'));
  assert.ok(cloud.includes('listProjectMedia(localProjectId)'));
  assert.ok(cloud.includes('value.includes("/storage/v1/object/sign/")'));
  assert.ok(cloud.includes('[?&]token='));
  const createNewProject = page.slice(page.indexOf("function createNewProject"), page.indexOf("function openSavedProject"));
  assert.ok(createNewProject.includes("setCloudProjectId(undefined)"), "new local projects must not overwrite the previous cloud project");
  assert.ok(cloud.includes('localMediaKey'));
  assert.ok(cloud.includes('uploadCloudSourceFile'));
  assert.ok(cloud.includes('updateCloudSourceExtraction'));
  assert.ok(cloud.includes('deleteCloudSourceFile'));
  assert.ok(library.includes('"/api/documents/extract"'));
  assert.ok(library.includes('saveProjectMedia(restoreLocalId, "scene-media"'));
  assert.ok(library.includes("onRestore({"));
  assert.ok(library.includes("await clearProjectMedia(previousLocalId)"), "previous restore cache is cleared only after the new media set is staged");
  assert.ok(library.includes("deleteCloudProject"));
  assert.ok(library.includes("View extracted text"));
  assert.ok(library.includes("migrateAllLocalProjects"));
  assert.ok(library.includes("saveCloudProject(local.snapshot"));
  assert.ok(page.includes("localProjects={["));
  assert.ok(page.includes("onBulkSaved={(updates)"));
  assert.ok(page.includes("<CloudProjectLibrary"));
  assert.ok(page.includes("cloudProjectId"));
  assert.ok(page.includes("handleCloudProjectRestore"));
});

test("cloud workspace migration defines owner isolation and private asset storage", async () => {
  const migration = await readFile(new URL("../supabase/migrations/202612120001_lecture_video_cloud_workspace.sql", import.meta.url), "utf8");
  for (const table of ["projects", "scenes", "assets", "source_files"]) {
    assert.ok(migration.includes("alter table public." + table + " enable row level security"));
    assert.ok(migration.includes("on public." + table + " for all"));
  }
  assert.ok(migration.includes("lecture-video-private"));
  assert.ok(migration.includes("values ('lecture-video-private', 'lecture-video-private', false"));
  assert.ok(migration.includes("(storage.foldername(name))[1] = auth.uid()::text"));
});

test("mixed scanned PDFs OCR only missing pages while preserving selectable text", async () => {
  const route = await readFile(new URL("../app/api/documents/extract/route.ts", import.meta.url), "utf8");
  assert.ok(route.includes('else if (pages.some(page => !page.trim()))'));
  assert.ok(route.includes('extractImageOcr(buffer, "application/pdf")'));
  assert.ok(route.includes('recognizedPages.get(index + 1)'));
  assert.ok(route.includes('if (pages[index].trim()) continue'));
  assert.ok(route.includes("original selectable text was preserved"));
  assert.ok(route.includes("Configure GEMINI_API_KEY to OCR the scanned pages"));
});

test("media rendition selection prefers the requested orientation and adequate dimensions", () => {
  const selected = selectMediaRendition([
    { url: "wide.jpg", width: 1920, height: 1080 },
    { url: "portrait.jpg", width: 1080, height: 1920 },
    { url: "square.jpg", width: 1000, height: 1000 },
  ], "9:16");
  assert.equal(selected.url, "portrait.jpg");
});


test("scene-timed SRT export uses cumulative frame durations and sanitizes cue text", () => {
  const result = buildVideoSubRip([
    scene({ id: "one", durationInFrames: 90, subtitle: "Opening lesson" }),
    scene({ id: "two", durationInFrames: 60, subtitle: "Second --> idea" }),
    scene({ id: "three", durationInFrames: 30, subtitle: "   " }),
  ]);
  assert.match(result, /00:00:00,000 --> 00:00:03,000/);
  assert.match(result, /00:00:03,000 --> 00:00:05,000/);
  assert.match(result, /Second → idea/);
  assert.equal((result.match(/ --> /g) ?? []).length, 2);
});

test("project manifest is portable and excludes private URLs and storage paths", () => {
  const result = buildVideoProjectManifest({
    title: "Lesson project",
    aspectRatio: "9:16",
    generatedAt: "2026-12-11T00:00:00.000Z",
    scenes: [
      scene({
        id: "opening",
        subtitle: "Introduction",
        narration: "Explain the main idea.",
        mediaSrc: "https://private.example/signed?token=secret",
        audioSrc: "blob:temporary-audio",
        mediaType: "image",
        captions: [{ startMs: 0, endMs: 1000, text: "A caption" }],
        layers: [createSceneVisualLayer("text", "layer-1")],
      }),
    ],
  });
  assert.equal(result.project.sceneCount, 1);
  assert.equal(result.project.aspectRatio, "9:16");
  assert.equal(result.scenes[0].durationMs, 3000);
  const serialized = JSON.stringify(result);
  assert.doesNotMatch(serialized, /private\.example|temporary-audio|storagePath|signed\?token/);
  assert.match(serialized, /A caption/);
});

test("media credits deduplicate identical sources and disclose missing metadata", () => {
  const result = buildVideoMediaCredits([
    { creator: "Creator A", provider: "Provider", license: "CC BY", sourceUrl: "https://media.example/a" },
    { creator: "Duplicate", provider: "Provider", license: "CC BY", sourceUrl: "https://media.example/a" },
    { provider: "Archive" },
  ]);
  assert.equal((result.match(/https:\/\/media\.example\/a/g) ?? []).length, 1);
  assert.match(result, /Creator A/);
  assert.match(result, /Creator not listed/);
  assert.match(buildVideoMediaCredits([]), /No external media attribution/);
});

test("Remotion diagram renderer keeps timed highlight-node cues reachable", async () => {
  const renderer = await readFile(new URL("../video-engine/remotion/EducationalVideo.tsx", import.meta.url), "utf8");
  assert.equal((renderer.match(/if \(scene\.diagram && scene\.diagram\.nodes\.length >= 1\)/g) ?? []).length, 1);
  assert.match(renderer, /cue\.kind === "highlight-node"/);
  assert.match(renderer, /stroke=\{highlighted \? "#ffffff" : "transparent"\}/);
});


test("educational presets cover all teaching structures and preserve existing scene content", () => {
  assert.equal(EDUCATIONAL_PRESETS.length, 9);
  const original = scene({
    title: "Keep this title",
    bullets: ["Keep this explanation"],
    narration: "Keep the teacher narration.",
    mediaSrc: "https://media.example/lesson.jpg",
    durationInFrames: 30,
    layers: [{ id: "overlay", kind: "text", text: "Keep overlay", x: 10, y: 10, width: 30, height: 10, fontSize: 24, color: "#ffffff", backgroundColor: "transparent", opacity: 1, rotation: 0, zIndex: 1, align: "center" }],
  });
  for (const preset of EDUCATIONAL_PRESETS) {
    const applied = applyEducationalPreset(original, preset.id);
    assert.equal(applied.id, original.id, preset.id + " preserves scene identity");
    assert.equal(applied.title, original.title, preset.id + " preserves title");
    assert.equal(applied.narration, original.narration, preset.id + " preserves narration");
    assert.equal(applied.mediaSrc, original.mediaSrc, preset.id + " preserves media");
    assert.deepEqual(applied.bullets, original.bullets, preset.id + " preserves existing bullets");
    assert.deepEqual(applied.layers, original.layers, preset.id + " preserves overlays");
    assert.equal(applied.layout, preset.layout);
    assert.equal(applied.visualKind, preset.visualKind);
    assert.ok(applied.durationInFrames >= preset.suggestedDurationSeconds * 30);
  }
  assert.equal(original.layout, undefined, "applying a preset must not mutate the original scene");
});

test("educational presets fill only empty bullet lists and reject unknown identifiers", () => {
  const blank = scene({ bullets: [], durationInFrames: 30 });
  const applied = applyEducationalPreset(blank, "process");
  assert.deepEqual(applied.bullets, EDUCATIONAL_PRESETS.find((item) => item.id === "process").suggestedBullets);
  assert.equal(blank.bullets.length, 0);
  assert.throws(() => applyEducationalPreset(blank, "not-a-preset"), /Unknown educational scene preset/);
});


test("educational presets carry the source teaching themes and semantic diagram structures", () => {
  const byId = (id) => EDUCATIONAL_PRESETS.find((item) => item.id === id);
  assert.equal(byId("key-ideas").themeId, "calm-blue");
  for (const id of ["process", "comparison", "cause-effect"]) {
    const preset = byId(id);
    assert.ok(preset.diagram, id + " includes a semantic diagram");
    assert.ok(preset.diagram.nodes.length >= 2, id + " has enough diagram nodes");
    const nodeIds = new Set(preset.diagram.nodes.map((node) => node.id));
    assert.ok(preset.diagram.edges.every((edge) => nodeIds.has(edge.from) && nodeIds.has(edge.to)), id + " edges resolve");
  }
  const applied = applyEducationalPreset(scene({ bullets: [] }), "process");
  assert.equal(applied.themeId, "calm-blue");
  assert.equal(applied.diagram.nodes.length, 3);
  assert.equal(applied.diagram.edges.length, 2);
});

test("applying a diagram preset preserves an existing user-authored semantic graph", () => {
  const existing = { nodes: [{ id: "custom-a", label: "Custom A" }, { id: "custom-b", label: "Custom B" }], edges: [{ from: "custom-a", to: "custom-b" }] };
  const applied = applyEducationalPreset(scene({ diagram: existing }), "process");
  assert.deepEqual(applied.diagram, existing);
  assert.notEqual(applied.diagram, existing);
});

test("applying an educational preset also applies its selected lesson theme", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const applyBlock = page.slice(page.indexOf("function applyLearningPreset"), page.indexOf("function beginTimelineTrim"));
  assert.match(applyBlock, /background:\s*preset\.background/);
  assert.match(applyBlock, /themeId:\s*preset\.themeId/);
  assert.match(applyBlock, /accentColor:\s*preset\.accent/);
});

test("scanned lecture PDFs use Gemini document OCR when no selectable text exists", async () => {
  const route = await readFile(new URL("../app/api/documents/extract/route.ts", import.meta.url), "utf8");
  assert.match(route, /extractImageOcr\(buffer, "application\/pdf"\)/);
  assert.match(route, /mimeType === "application\/pdf"/);
  assert.match(route, /Separate pages with clear \[Page N\] markers/);
  assert.match(route, /original selectable text was preserved/);
  assert.match(route, /Configure GEMINI_API_KEY to OCR the scanned pages/);
  assert.match(route, /recognizedPages\.get\(index \+ 1\)/);
  assert.match(route, /if \(pages\[index\]\.trim\(\)\) continue/);
  assert.match(route, /Selectable text was preserved, but OCR of scanned pages failed/);
});


test("media library supports relevance-ranked batch filling of missing scene media", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const library = await readFile(new URL("../components/FreeMediaLibrary.tsx", import.meta.url), "utf8");
  assert.match(page, /async function fillMissingMedia/);
  assert.match(page, /rankMediaForQuery\(query, candidates, aspectRatio\)/);
  assert.match(page, /assetSourceUrl: best\.sourceUrl/);
  assert.match(page, /assetLicenseUrl: best\.licenseUrl/);
  assert.match(page, /slice\(0, 25\)/);
  assert.match(page, /fetch\("\/api\/media\/generate-image"/);
  assert.match(page, /generatedImages < 12/);
  assert.match(page, /imageFallbackUnavailable/);
  assert.match(page, /later unmatched scenes were skipped/);
  assert.match(page, /X-Generated-Image-Id/);
  assert.match(page, /AI illustration\(s\) where stock media had no suitable match/);
  assert.match(library, /onFillMissing: \(kind: "image" \| "video"\) => Promise<void>/);
  assert.match(library, /Find images/);
  assert.match(library, /Find video/);
});


test("batch media fill rejects weak matches and avoids reusing one source URL", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /asset\.matchScore >= 21 && asset\.matchLabel !== "Provider order"/);
  assert.match(page, /const usedUrls = new Set\(scenes\.flatMap/);
  assert.match(page, /!usedUrls\.has\(asset\.mediaUrl\)/);
});

test("quality review preserves semantic diagrams, visual cues, grammar answers, and accent colors", async () => {
  const route = await readFile(new URL("../app/api/video/quality/route.ts", import.meta.url), "utf8");
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  for (const field of ["diagram: normalizeDiagram(item.diagram)", "cues: normalizeCues(item.cues)", "grammarVisual: normalizeGrammarVisual(item.grammarVisual)", "accent: typeof item.accent === \"string\""]) {
    assert.ok(route.includes(field), "quality route must retain " + field);
  }
  assert.ok(route.includes("edges: value.edges.slice(0, 16)"));
  assert.ok(route.includes("revealAtMs: Number(answer.revealAtMs)"));
  assert.ok(route.includes("atMs: Number(cue.atMs)"));
  assert.equal((page.match(/accent: scene\.accentColor/g) ?? []).length, 3, "manual review, export preflight, and portable manifest must retain the active accent color");
});


test("generated narration is cached locally and reused for backup, cloud sync, and render", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /ttsAudioFileName\?: string/);
  assert.match(page, /async function cacheGeneratedNarration\([\s\S]*?saveProjectMedia\(currentProjectId, "scene-audio", file, sceneId\)/);
  assert.match(page, /audioFiles\[scene\.id\]\?\.name === scene\.ttsAudioFileName/);
  assert.match(page, /scene\.ttsAudioFileName === file\.name[\s\S]*?asset-audio-/);
  assert.match(page, /audioItem\.file\.name === scene\.ttsAudioFileName/);
  assert.match(page, /cachedAudio \? URL\.createObjectURL\(cachedAudio\) : data\.audioUrl/);
  const cloudLibrary = await readFile(new URL("../components/CloudProjectLibrary.tsx", import.meta.url), "utf8");
  assert.match(cloudLibrary, /next\.ttsAudioFileName = file\.name/);
});

test("AI Director carries a bounded learner-audience preference into lesson planning", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const route = await readFile(new URL("../app/api/video/auto-produce/route.ts", import.meta.url), "utf8");
  const director = await readFile(new URL("../lib/video-director.ts", import.meta.url), "utf8");
  assert.match(page, /directorAudience/);
  assert.match(page, /teachingAudience: directorAudience/);
  assert.match(route, /teachingAudience: typeof body\?\.teachingAudience === "string" \? body\.teachingAudience\.slice\(0, 80\)/);
  assert.match(director, /teachingAudience\?: string/);
  assert.match(director, /Target learner audience: \$\{audienceHint\}/);
  assert.match(director, /Adapt vocabulary, explanation depth, pacing, and examples/);
  const i18n = await readFile(new URL("../lib/i18n.tsx", import.meta.url), "utf8");
  assert.match(page, /t\("teachingAudience"\)/);
  assert.match(page, /placeholder=\{t\("teachingAudienceHint"\)\}/);
  assert.match(i18n, /teachingAudience: "Teaching audience \/ learner level"/);
  assert.match(i18n, /teachingAudience: "الفئة المستهدفة \/ مستوى المتعلمين"/);
});

test("portable project manifests retain visual styling and scene transition settings", async () => {
  const helper = await readFile(new URL("../lib/project-export-artifacts.ts", import.meta.url), "utf8");
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  for (const field of ["background: VideoScene[\"background\"]", "accent: string | null", "overlayOpacity: number | null", "fontScale: VideoScene[\"fontScale\"]", "transition: VideoScene[\"transition\"]"]) {
    assert.ok(helper.includes(field), "portable manifest type must include " + field);
  }
  for (const field of ["background: scene.background ?? null", "accent: scene.accent ?? null", "overlayOpacity: Number.isFinite(scene.overlayOpacity)", "fontScale: scene.fontScale ?? null", "transition: scene.transition ?? null"]) {
    assert.ok(helper.includes(field), "portable manifest builder must preserve " + field);
  }
  const manifestBlock = page.slice(page.indexOf("function downloadProjectManifest"), page.indexOf("function downloadMediaCredits"));
  for (const field of ["background: scene.background", "accent: scene.accentColor ?? null", "overlayOpacity: scene.overlayOpacity ?? null", "fontScale: scene.fontScale ?? null", "textAlign: scene.textAlign ?? null", "mediaFit: scene.mediaFit ?? null", "transition: scene.transition", "themeId: scene.themeId ?? null", "captions: (scene.captions ?? []).map", "layers: (scene.layers ?? []).map", "narrationVoice: scene.narrationVoice ?? null", "narrationRate: scene.narrationRate ?? null", "narrationPitch: scene.narrationPitch ?? null", "audioDurationSec: scene.audioDurationSec ?? null", "authorUrl: scene.assetAuthorUrl || null", "licenseUrl: scene.assetLicenseUrl || null", "backgroundMusic: { attached: Boolean(bgMusicFile)"]) {
    assert.ok(manifestBlock.includes(field), "editor manifest must preserve " + field);
  }
});


test("project background music persists through local/cloud restore and is mixed into final MP4", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const cloud = await readFile(new URL("../lib/cloud-projects.ts", import.meta.url), "utf8");
  const route = await readFile(new URL("../app/api/video/render/route.ts", import.meta.url), "utf8");
  const jobs = await readFile(new URL("../lib/render-jobs.ts", import.meta.url), "utf8");
  const renderer = await readFile(new URL("../video-engine/render-long-lecture.mjs", import.meta.url), "utf8");
  assert.ok(page.includes('form.append("project-music", bgMusicFile, bgMusicFile.name)'));
  assert.ok(page.includes('saveProjectMedia(currentProjectId, "music", file)'));
  assert.ok(cloud.includes('item.record.kind === "music"'));
  assert.ok(cloud.includes('backgroundMusicUrl: music.signedUrl'));
  assert.ok(route.includes('key === "project-music"'));
  assert.ok(jobs.includes("project.backgroundMusicPath = musicPath"));
  assert.ok(renderer.includes("Mixing background music track"));
  assert.ok(renderer.includes("amix=inputs=2:duration=first:dropout_transition=2"));
  assert.ok(renderer.includes("const expectsAudio = hasSceneAudio || Boolean(project.backgroundMusicPath)"));
});


test("lecture intake preserves all supported source formats and rejects unsupported legacy files clearly", async () => {
  const route = await readFile(new URL("../app/api/documents/extract/route.ts", import.meta.url), "utf8");
  const reader = await readFile(new URL("../components/DocumentReader.tsx", import.meta.url), "utf8");
  const packageJson = await readFile(new URL("../package.json", import.meta.url), "utf8");
  for (const extension of ["pdf", "docx", "pptx", "txt", "md", "markdown", "csv", "png", "jpg", "jpeg", "webp"]) {
    assert.ok(route.includes(`extension === "${extension}"`), "missing extractor branch for ." + extension);
  }
  assert.ok(route.includes("getDocument("), "PDF selectable-text extraction must remain enabled");
  assert.ok(route.includes("mammoth.extractRawText"), "DOCX text extraction must remain enabled");
  assert.ok(route.includes("function extractPptx("), "PPTX slide text extraction must remain enabled");
  assert.ok(route.includes("new TextDecoder"), "plain text, Markdown and CSV extraction must remain enabled");
  assert.ok(route.includes("extractImageOcr(buffer, mimeType)"), "image OCR must remain enabled");
  assert.ok(route.includes("extractImageOcr(buffer, \"application/pdf\")"), "scanned-PDF OCR must remain enabled");
  assert.ok(route.includes('extension === "doc"'), "legacy DOC must receive a clear conversion message");
  assert.ok(route.includes("MAX_FILE_BYTES = 25 * 1024 * 1024"));
  assert.ok(route.includes("MAX_TEXT_CHARS = 1_500_000"));
  assert.ok(reader.includes('fetch("/api/documents/extract"'));
  assert.ok(reader.includes("multiple"), "multiple lecture files must be accepted in one selection");
  assert.ok(reader.includes("mergeDocuments"), "extracted lectures must be mergeable");
  assert.ok(packageJson.includes('"mammoth"'));
  assert.ok(packageJson.includes('"pdfjs-dist"'));
});

test("cloud project restore validates scene payloads and clamps project settings before changing editor state", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const restore = page.slice(page.indexOf("function handleCloudProjectRestore"), page.indexOf("function deleteSavedProject"));
  assert.match(restore, /validateImportedEditorScenes\(candidate\)/);
  assert.match(restore, /Cloud project was not opened because its scene data is invalid/);
  assert.match(restore, /\["16:9", "9:16", "1:1"\]\.includes\(project\.aspectRatio\)/);
  assert.match(restore, /Math\.max\(0, Math\.min\(0\.8, project\.musicVolume\)\)/);
  assert.match(restore, /setScenes\(restoredScenes\)/);
  assert.match(restore, /setActiveScene\(restoredScenes\[0\]\.id\)/);
});


test("cloud save preflight rejects invalid snapshots before cloud writes", () => {
  const snapshot = {
    name: "Cloud lesson", language: "en", aspectRatio: "16:9",
    showCaptions: true, musicVolume: 0.18,
    scenes: [{
      id: 1, title: "Introduction", duration: "00:12", kind: "title",
      description: "Start the lesson.", visualText: "Welcome",
      background: "navy", transition: "fade",
    }],
  };
  const media = [{
    record: { key: "project:music:project", projectId: "local-1", kind: "music" },
    file: { name: "music.mp3", size: 1024, type: "audio/mpeg" },
  }];
  assert.doesNotThrow(() => validateCloudProjectSave(snapshot, "local-1", media));
  assert.throws(
    () => validateCloudProjectSave(snapshot, "local-1", [{ ...media[0], file: { ...media[0].file, size: 50 * 1024 * 1024 + 1 } }]),
    /exceeds the 50 MB cloud limit/i,
  );
  assert.throws(
    () => validateCloudProjectSave(snapshot, "local-1", [{ ...media[0], record: { ...media[0].record, projectId: "another-project" } }]),
    /invalid project reference/i,
  );
  assert.throws(
    () => validateCloudProjectSave({ ...snapshot, scenes: [snapshot.scenes[0], snapshot.scenes[0]] }, "local-1", []),
    /duplicate ID/i,
  );
  assert.throws(
    () => validateCloudProjectSave(snapshot, "local-1", [{
      record: { key: "scene:media:99", projectId: "local-1", kind: "scene-media", sceneId: 99 },
      file: { name: "orphan.png", size: 100, type: "image/png" },
    }]),
    /scene that no longer exists/i,
  );
});


test("portable manifests preserve full media attribution and credit links", () => {
  const mediaScene = scene({
    mediaSrc: "https://cdn.example.test/lesson-image.jpg",
    mediaType: "image",
    assetName: "Plant cell illustration",
    assetAuthor: "Science Artist",
    assetAuthorUrl: "https://creator.example.test/profile",
    assetProvider: "Pexels",
    assetSourceUrl: "https://www.pexels.com/photo/example",
    assetLicense: "Pexels license",
    assetLicenseUrl: "https://www.pexels.com/license/",
  });
  const manifest = buildVideoProjectManifest({ title: "Biology", scenes: [mediaScene] });
  assert.equal(manifest.scenes[0].assetName, "Plant cell illustration");
  assert.equal(manifest.scenes[0].assetAuthor, "Science Artist");
  assert.equal(manifest.scenes[0].assetAuthorUrl, "https://creator.example.test/profile");
  assert.equal(manifest.scenes[0].assetProvider, "Pexels");
  assert.equal(manifest.scenes[0].assetSourceUrl, "https://www.pexels.com/photo/example");
  assert.equal(manifest.scenes[0].assetLicense, "Pexels license");
  assert.equal(manifest.scenes[0].assetLicenseUrl, "https://www.pexels.com/license/");
  const credits = buildVideoMediaCredits([{
    creator: "Science Artist", provider: "Pexels", license: "Pexels license",
    sourceUrl: "https://www.pexels.com/photo/example",
    authorUrl: "https://creator.example.test/profile",
    licenseUrl: "https://www.pexels.com/license/",
  }]);
  assert.match(credits, /Creator URL: https:\/\/creator\.example\.test\/profile/);
  assert.match(credits, /License URL: https:\/\/www\.pexels\.com\/license\//);
});


test("cloud restore stages media before replacing the previous local cache", async () => {
  const library = await readFile(new URL("../components/CloudProjectLibrary.tsx", import.meta.url), "utf8");
  const restore = library.slice(library.indexOf("async function openProject"), library.indexOf("async function uploadSource"));
  assert.match(restore, /const restoreLocalId = .*crypto\.randomUUID\(\)/);
  assert.ok(restore.indexOf("loadCloudProject(project.id)") < restore.indexOf("saveProjectMedia(restoreLocalId"));
  assert.ok(restore.indexOf("saveProjectMedia(restoreLocalId") < restore.indexOf("onRestore({"));
  assert.ok(restore.indexOf("onRestore({") < restore.indexOf("clearProjectMedia(previousLocalId)"));
  assert.match(restore, /catch \(reason\)[\s\S]*?clearProjectMedia\(restoreLocalId\)/);
  assert.doesNotMatch(restore, /clearProjectMedia\(previousLocalId\);\s*const nextScenes/);
});


test("motion keyframes, narration gain, fades, transition timing and caption themes reach Remotion export", async () => {
  const editor = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const types = await readFile(new URL("../video-engine/remotion/types.ts", import.meta.url), "utf8");
  const composition = await readFile(new URL("../video-engine/remotion/EducationalVideo.tsx", import.meta.url), "utf8");
  const renderer = await readFile(new URL("../video-engine/render-long-lecture.mjs", import.meta.url), "utf8");
  for (const field of ["motionKeyframes", "audioVolume", "audioFadeInFrames", "audioFadeOutFrames", "transitionDurationFrames", "captionTheme"]) {
    assert.ok(editor.includes(field), "editor must expose and persist " + field);
    assert.ok(types.includes(field), "typed scene model must include " + field);
    assert.ok(renderer.includes(field), "render mapper must preserve " + field);
  }
  assert.match(composition, /interpolate\(motionProgress, motionInput/);
  assert.match(composition, /<SceneAudio src=\{audioSrc\} scene=\{scene\} \/>/);
  assert.match(composition, /scene\.captionTheme === "highlight"/);
  assert.match(editor, /t\("motionPlayback"\)/);
});


test("new motion and playback controls have English and Arabic interface labels", async () => {
  const i18n = await readFile(new URL("../lib/i18n.tsx", import.meta.url), "utf8");
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  for (const key of ["motionPlayback", "startScale", "endScale", "endHorizontal", "endVertical", "narrationVolume", "fadeInFrames", "fadeOutFrames", "transitionFrames", "captionStyle", "captionSolid", "captionOutline", "captionHighlight"]) {
    assert.match(i18n, new RegExp("\\b" + key + ":"));
    assert.match(page, new RegExp('t\\("' + key + '"\\)'));
  }
  assert.match(i18n, /motionPlayback: "الحركة وتشغيل الصوت"/);
});


test("multitrack timeline is integrated with real editor scene selection, reorder, duration changes and playback position", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const timeline = await readFile(new URL("../components/AdvancedTimeline.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  const i18n = await readFile(new URL("../lib/i18n.tsx", import.meta.url), "utf8");
  assert.ok(page.includes('import AdvancedTimeline from "@/components/AdvancedTimeline"'));
  assert.ok(page.includes('timelineView === "multitrack"'));
  assert.ok(page.includes("onReorder={reorderTimelineScenes}"));
  assert.ok(page.includes("onDurationChange={changeTimelineSceneDuration}"));
  assert.ok(page.includes("elapsedMs={"));
  assert.ok(page.includes("commit(reordered)"));
  assert.ok(timeline.includes("onDragStart"));
  assert.ok(timeline.includes("aria-keyshortcuts=\"Alt+ArrowLeft Alt+ArrowRight\""));
  assert.ok(timeline.includes("onDrop"));
  assert.ok(timeline.includes("onSelectScene(scene.id)"));
  assert.ok(timeline.includes("onDurationChange(id, timecode"));
  assert.ok(timeline.includes("advanced-playhead"));
  assert.ok(css.includes(".advanced-timeline"));
  for (const key of ["timelineCompact", "timelineMultitrack", "timelineOverlays", "timelineNarration", "timelineDragHint"]) {
    assert.ok(i18n.includes(key + ":"), "missing translation " + key);
  }
});


test("multitrack zoom labels are translated and clip duration respects the renderer's 30-minute limit", async () => {
  const i18n = await readFile(new URL("../lib/i18n.tsx", import.meta.url), "utf8");
  const timeline = await readFile(new URL("../components/AdvancedTimeline.tsx", import.meta.url), "utf8");
  for (const key of ["zoomIn", "zoomOut"]) assert.ok(i18n.includes(key + ":"), "missing translation " + key);
  assert.match(timeline, /Math\.min\(1800, Math\.max\(1,/);
  assert.match(timeline, /Math\.min\(1800, Math\.round\(total\)\)/);
});
