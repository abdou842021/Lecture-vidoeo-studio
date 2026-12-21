import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  applyStylePreset,
  buildPlan,
  loadStylePreset,
  parseCliArgs,
  runImagesStage,
  runTtsStage
} from "../video-engine/plan-utils.mjs";

const sampleProject = {
  schemaVersion: 1,
  name: "Sample Lesson",
  aspectRatio: "16:9",
  scenes: [
    {
      id: 1,
      title: "Photosynthesis",
      duration: "00:08",
      kind: "title",
      description: "Photosynthesis converts light energy into sugar inside plants.",
      visualText: "How plants make food",
      bullets: ["Light energy becomes sugar", "Oxygen is released"],
      background: "navy",
      transition: "fade"
    },
    {
      id: 2,
      title: "Key words",
      duration: "00:12",
      kind: "diagram",
      diagramType: "vocabulary",
      description: "A rabbit lives near the garden and looks at the window.",
      visualText: "New words",
      bullets: ["rabbit: أرنب", "garden: حديقة", "window: نافذة"],
      terms: [{ term: "rabbit" }, { term: "garden" }, { term: "window" }],
      background: "paper",
      transition: "fade"
    }
  ]
};

test("parseCliArgs supports stages, plan/out/server flags and validation", () => {
  const args = parseCliArgs(["lesson.json", "out.mp4"]);
  assert.equal(args.stage, "all");
  assert.equal(args.inputPath, "lesson.json");
  assert.equal(args.outputPath, "out.mp4");
  assert.equal(args.planPath, path.join(".", "lesson.plan.json"));

  const planned = parseCliArgs(["lesson.json", "--stage", "plan"]);
  assert.equal(planned.stage, "planner");
  assert.equal(planned.planPath, path.join(".", "lesson.plan.json"));

  const tts = parseCliArgs(["lesson.json", "--stage=tts", "--server=http://127.0.0.1:3456", "--plan", "state.json"]);
  assert.equal(tts.stage, "tts");
  assert.equal(tts.serverUrl, "http://127.0.0.1:3456");
  assert.equal(tts.planPath, "state.json");

  const compose = parseCliArgs(["lesson.json", "final.mp4", "--stage", "compose"]);
  assert.equal(compose.stage, "compose");
  assert.equal(compose.outputPath, "final.mp4");

  assert.throws(() => parseCliArgs(["lesson.json", "--stage", "bogus"]), /Invalid --stage/);
  assert.throws(() => parseCliArgs(["lesson.json", "--unknown"]), /Unknown option/);
  assert.equal(parseCliArgs(["--help"]).help, true);
});

test("JSON style presets load and apply across the whole project", () => {
  for (const key of ["modern_teal", "dark_pro", "playful_edu"]) {
    const preset = loadStylePreset(key);
    assert.equal(preset.key, key);
    assert.match(preset.accentColor, /^#[0-9a-f]{6}$/i);
    assert.ok(preset.transition);
  }
  assert.throws(() => loadStylePreset("does_not_exist"), /Unsupported style preset/);

  const preset = loadStylePreset("modern_teal");
  const styled = applyStylePreset(sampleProject, preset);
  assert.equal(styled.stylePreset, "modern_teal");
  assert.equal(styled.scenes[0].background, "teal");
  assert.equal(styled.scenes[1].background, "light");
  assert.equal(styled.scenes[0].accentColor, preset.accentColor);
  assert.equal(styled.scenes[0].transition, preset.transition);
  assert.equal(styled.scenes[0].mediaMotion, preset.mediaMotion);
});

test("buildPlan is deterministic, cleans word timings and adds auto visual cues", () => {
  const project = {
    ...sampleProject,
    stylePreset: "playful_edu",
    scenes: [
      { ...sampleProject.scenes[0], wordTimings: [{ w: "Photosynthesis", startMs: 0, endMs: 700 }, { w: "bad", startMs: "x", endMs: 1 }] },
      sampleProject.scenes[1]
    ]
  };
  const first = buildPlan(project);
  const second = buildPlan(JSON.parse(JSON.stringify(project)));
  assert.deepEqual(first, second);
  assert.equal(first.stylePreset, "playful_edu");
  assert.equal(first.scenes[0].background, "paper");
  assert.deepEqual(first.scenes[0].wordTimings, [{ w: "Photosynthesis", startMs: 0, endMs: 700 }]);
  assert.ok(first.scenes[0].visualCues.some((cue: any) => cue.target === "title" && cue.type === "highlight"));
  assert.ok(first.scenes[1].visualCues.some((cue: any) => cue.target === "term:0" && cue.startWord === 1));
  assert.equal((project.scenes[0] as any).visualCues, undefined);
});

test("TTS stage synthesizes only missing narration through the studio API", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lecture-tts-stage-"));
  const calls: Array<{ url: string; body: any }> = [];
  const fakeFetch = (async (url: string, init?: any) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return {
      ok: true,
      status: 200,
      json: async () => ({
        audioDataUrl: "data:audio/mpeg;base64," + Buffer.from("ID3fake-mp3").toString("base64"),
        voice: "en-US-AriaNeural",
        durationSeconds: 4.2,
        captions: [{ startMs: 0, endMs: 4200, text: "sample" }]
      })
    };
  }) as unknown as typeof fetch;
  try {
    const project = { ...sampleProject, scenes: [sampleProject.scenes[0], { ...sampleProject.scenes[1], audioSrc: "/existing.mp3" }] };
    const result = await runTtsStage({ project, baseUrl: "http://studio.test", publicDir: dir, fetchImpl: fakeFetch });
    assert.equal(result.synthesized, 1);
    assert.equal(result.skipped, 1);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "http://studio.test/api/video/tts");
    assert.match(calls[0].body.text, /Photosynthesis/);
    const scene = result.project.scenes[0];
    assert.match(scene.audioSrc, /^\/render-assets\/sample-lesson\/scene-1\.mp3$/);
    assert.equal(scene.audioDurationSec, 4.2);
    assert.equal(scene.ttsVoice, "en-US-AriaNeural");
    assert.equal(scene.captions[0].text, "sample");
    const written = await fs.readFile(path.join(dir, "render-assets", "sample-lesson", "scene-1.mp3"), "utf8");
    assert.equal(written, "ID3fake-mp3");
    assert.equal(result.project.scenes[1].audioSrc, "/existing.mp3");

    const failing = (async () => { throw new Error("ECONNREFUSED"); }) as unknown as typeof fetch;
    await assert.rejects(
      () => runTtsStage({ project: sampleProject, baseUrl: "http://studio.test", publicDir: dir, fetchImpl: failing }),
      /TTS stage could not reach/
    );
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("Images stage attaches stock media and vocabulary term pictures", async () => {
  const calls: string[] = [];
  const fakeFetch = (async (url: string) => {
    calls.push(url);
    const query = new URL(url).searchParams.get("q") || "";
    return {
      ok: true,
      status: 200,
      json: async () => ({
        results: [
          {
            title: `${query} photo`,
            mediaUrl: `https://upload.wikimedia.org/${encodeURIComponent(query)}.jpg`,
            width: 1920,
            height: 1080,
            kind: "image",
            provider: "Wikimedia Commons",
            sourceUrl: "https://commons.wikimedia.org/",
            license: "CC BY",
            licenseUrl: "https://example.org/license",
            author: "Tester"
          }
        ]
      })
    };
  }) as unknown as typeof fetch;

  const result = await runImagesStage({ project: sampleProject, baseUrl: "http://studio.test", fetchImpl: fakeFetch });
  assert.equal(result.searched, 4); // title fallback + 3 vocabulary terms
  assert.equal(result.attached, 4);
  assert.ok(calls.every((url) => url.startsWith("http://studio.test/api/media/search?q=")));
  const firstScene = result.project.scenes[0];
  assert.equal(firstScene.assetUrl, "https://upload.wikimedia.org/Photosynthesis.jpg");
  assert.equal(firstScene.kind, "image");
  assert.equal(firstScene.provider, undefined);
  assert.equal(firstScene.assetProvider, "Wikimedia Commons");
  assert.equal(firstScene.layout, "split-media");
  assert.equal(result.project.scenes[1].terms[0].imageUrl, "https://upload.wikimedia.org/rabbit.jpg");
  assert.equal(result.project.scenes[1].terms[1].imageUrl, "https://upload.wikimedia.org/garden.jpg");
  assert.equal(result.project.scenes[1].terms[2].imageUrl, "https://upload.wikimedia.org/window.jpg");
});
