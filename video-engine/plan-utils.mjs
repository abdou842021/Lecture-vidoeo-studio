/**
 * Shared, dependency-free helpers for the stage-by-stage lecture renderer.
 *
 * Stages (deterministic, cache-friendly):
 *   planner  -> resolve style preset + word-anchored visual cues into <project>.plan.json
 *   tts      -> synthesize missing narration via the studio API into public/render-assets
 *   images   -> attach suitable stock media via the studio API media search
 *   compose  -> render the plan to MP4 (Remotion)
 */

import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const STYLE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "config", "styles");
const VISUAL_CUE_TYPES = ["highlight", "arrow", "zoom", "fade_in", "underline"];
export const STAGES = ["all", "planner", "tts", "images", "compose", "qa"];
export const SCENE_QA_STAGES = ["qa"];

export function parseCliArgs(argv = process.argv.slice(2)) {
  // --help short-circuits EVERYTHING (even "--bogus --help" or
  // "--stage --help", which would otherwise throw during parsing,
  // making the usage unreachable exactly when the user needs it).
  if (argv.some((a) => a === "-h" || a === "--help")) {
    return {
      help: true,
      inputPath: undefined,
      outputPath: undefined,
      stage: "all",
      strict: false,
      noStrict: false,
      qaReportPath: undefined,
      planPath: undefined,
      serverUrl: String(process.env.STUDIO_API_URL || "http://localhost:3000").replace(/\/+$/, "")
    };
  }
  const positional = [];
  let stage = "all";
  let outPath;
  let planPath;
  let qaReportPath;
  // Last-flag-wins for --strict/--no-strict (order-insensitive pair was a bug).
  let strictMode = null;
  let serverUrl = process.env.STUDIO_API_URL || "http://localhost:3000";
  let help = false;

  const takeValue = (flag, inlineValue, index) => {
    if (inlineValue !== undefined) {
      if (!inlineValue) throw new Error(`${flag} requires a value.`);
      return { value: inlineValue, nextIndex: index };
    }
    const next = argv[index + 1];
    if (next === undefined || String(next).startsWith("-") || String(next).startsWith("--")) {
      throw new Error(`${flag} requires a value.`);
    }
    return { value: String(next), nextIndex: index + 1 };
  };

  for (let i = 0; i < argv.length; i += 1) {
    const raw = String(argv[i]);
    if (raw === "-h" || raw === "--help") { help = true; continue; }
    if (raw === "--stage" || raw.startsWith("--stage=")) {
      const inline = raw.includes("=") ? raw.slice("--stage=".length) : undefined;
      const { value, nextIndex } = takeValue("--stage", inline, i);
      i = nextIndex;
      stage = value.trim().toLowerCase();
      if (stage === "plan") stage = "planner";
      if (stage === "verify" || stage === "check") stage = "qa";
      continue;
    }
    if (raw === "--out" || raw.startsWith("--out=")) {
      const inline = raw.includes("=") ? raw.slice("--out=".length) : undefined;
      const { value, nextIndex } = takeValue("--out", inline, i);
      outPath = value;
      i = nextIndex;
      continue;
    }
    if (raw === "--plan" || raw.startsWith("--plan=")) {
      const inline = raw.includes("=") ? raw.slice("--plan=".length) : undefined;
      const { value, nextIndex } = takeValue("--plan", inline, i);
      planPath = value;
      i = nextIndex;
      continue;
    }
    if (raw === "--server" || raw.startsWith("--server=")) {
      const inline = raw.includes("=") ? raw.slice("--server=".length) : undefined;
      const { value, nextIndex } = takeValue("--server", inline, i);
      serverUrl = value;
      i = nextIndex;
      continue;
    }
    if (raw === "--strict" || raw === "--strict=true") { strictMode = true; continue; }
    if (raw === "--strict=false") { strictMode = false; continue; }
    if (raw === "--no-strict") { strictMode = false; continue; }
    if (raw === "--qa-report" || raw.startsWith("--qa-report=")) {
      const inline = raw.includes("=") ? raw.slice("--qa-report=".length) : undefined;
      const { value, nextIndex } = takeValue("--qa-report", inline, i);
      qaReportPath = value;
      i = nextIndex;
      continue;
    }
    if (raw.startsWith("-")) throw new Error("Unknown option: " + raw);
    positional.push(raw);
  }

  if (!help && !STAGES.includes(stage)) {
    throw new Error(`Invalid --stage "${stage}". Use planner, tts, images, compose, or qa (omit for all).`);
  }
  const inputPath = positional[0];
  const outputPath = outPath || positional[1];
  const derivedPlan = inputPath
    ? (inputPath.toLowerCase().endsWith(".json")
        ? path.join(path.dirname(inputPath), path.basename(inputPath).replace(/\.json$/i, "") + ".plan.json")
        : inputPath + ".plan.json")
    : undefined;
  return {
    help,
    inputPath,
    outputPath,
    stage,
    strict: strictMode === true,
    noStrict: strictMode === false,
    qaReportPath,
    planPath: planPath || derivedPlan,
    serverUrl: String(serverUrl || "http://localhost:3000").replace(/\/+$/, "")
  };
}

export function loadStylePreset(key) {
  const normalized = String(key ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (!normalized) return null;
  if (!/^[a-z0-9_]+$/.test(normalized)) throw new Error(`Unsupported style preset "${key}".`);
  const file = path.join(STYLE_DIR, `${normalized}.json`);
  if (!fsSync.existsSync(file)) {
    const available = fsSync.existsSync(STYLE_DIR)
      ? fsSync.readdirSync(STYLE_DIR).filter((name) => name.endsWith(".json")).map((name) => name.replace(/\.json$/, ""))
      : [];
    throw new Error(`Unsupported style preset "${key}". Available presets: ${available.join(", ") || "none"}.`);
  }
  const preset = JSON.parse(fsSync.readFileSync(file, "utf8"));
  if (!preset || preset.key !== normalized || !preset.backgroundFor || !preset.accentColor) {
    throw new Error(`Style preset file "${normalized}.json" is invalid.`);
  }
  return preset;
}

export function applyStylePreset(project, preset) {
  if (!preset) return project;
  return {
    ...project,
    stylePreset: preset.key,
    scenes: (project.scenes ?? []).map((scene) => ({
      ...scene,
      background: preset.backgroundFor?.[scene.kind] ?? scene.background ?? "navy",
      accentColor: preset.accentColor,
      transition: preset.transition ?? scene.transition,
      ...(preset.mediaMotion ? { mediaMotion: preset.mediaMotion } : {}),
      ...(preset.mediaFilter ? { mediaFilter: preset.mediaFilter } : {}),
      ...(preset.fontScale ? { fontScale: preset.fontScale } : {}),
      ...(preset.captionStyle ? { captionStyle: preset.captionStyle } : {}),
      ...(preset.captionPosition ? { captionPosition: preset.captionPosition } : {}),
      ...(preset.captionSize ? { captionSize: preset.captionSize } : {})
    }))
  };
}

export function cleanWordTimings(raw, cap = 4000) {
  if (!Array.isArray(raw)) return [];
  const cleaned = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const w = String(item.w ?? item.word ?? "").trim().slice(0, 60);
    const startMs = Number(item.startMs);
    const endMs = Number(item.endMs);
    if (!w || !Number.isFinite(startMs) || !Number.isFinite(endMs)) continue;
    const start = Math.max(0, startMs);
    cleaned.push({ w, startMs: start, endMs: Math.max(start, endMs) });
    if (cleaned.length >= cap) break;
  }
  return cleaned;
}

export function countNarrationWords(text) {
  return String(text ?? "").trim().split(/\s+/).filter(Boolean).length;
}

function normalizeCueTarget(target) {
  return String(target ?? "").toLowerCase().trim().replace(/_+/g, "-").replace(/\s+/g, " ").slice(0, 60);
}

export function normalizeVisualCues(raw, narrationWordCount) {
  if (!Array.isArray(raw)) return [];
  const maxWordIndex =
    typeof narrationWordCount === "number" && Number.isFinite(narrationWordCount) && narrationWordCount > 0
      ? Math.floor(narrationWordCount) - 1
      : undefined;
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const type = String(item.type ?? "").trim().toLowerCase();
    if (!VISUAL_CUE_TYPES.includes(type)) continue;
    const target = normalizeCueTarget(item.target);
    if (!target) continue;
    const rawStart = Number(item.startWord);
    const rawStartMs = Number(item.startMs);
    const rawEndMs = Number(item.endMs);
    const hasExplicitMs = Number.isFinite(rawStartMs) && Number.isFinite(rawEndMs);
    if (!Number.isFinite(rawStart) && !hasExplicitMs) continue;
    const startMs = hasExplicitMs ? Math.max(0, rawStartMs) : undefined;
    const endMs = hasExplicitMs && startMs !== undefined ? Math.max(startMs + 280, rawEndMs) : undefined;
    let startWord = Number.isFinite(rawStart) ? Math.max(0, Math.floor(rawStart)) : 0;
    let endWord = Number(item.endWord);
    endWord = Number.isFinite(endWord) ? Math.max(startWord, Math.floor(endWord)) : startWord;
    if (maxWordIndex !== undefined && Number.isFinite(rawStart)) {
      startWord = Math.min(startWord, maxWordIndex);
      endWord = Math.min(Math.max(startWord, endWord), maxWordIndex);
    } else if (maxWordIndex !== undefined) {
      startWord = Math.min(startWord, maxWordIndex);
    }
    const key = `${type}|${target}|${startWord}|${endWord}|${startMs ?? ""}|${endMs ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      type,
      target,
      startWord,
      endWord,
      ...(startMs !== undefined && endMs !== undefined ? { startMs: Math.round(startMs), endMs: Math.round(endMs) } : {})
    });
    if (out.length >= 6) break;
  }
  return out;
}

function tokenizeForMatch(text) {
  return String(text ?? "")
    .toLowerCase()
    .split(/\s+/)
    .map((token) => token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
    .filter((token) => token.length >= 2);
}

function wordsLooseMatch(spoken, wanted) {
  if (spoken === wanted) return true;
  if (wanted.length >= 4 && (spoken.startsWith(wanted) || wanted.startsWith(spoken))) return true;
  if (wanted.length >= 5 && spoken.length >= 4 && spoken.slice(0, 4) === wanted.slice(0, 4)) return true;
  return false;
}

/** Deterministic fallback cues mirroring lib/visual-cues.ts buildAutoCues. */
export function buildAutoCues(input) {
  // Indices align with spoken-word positions (whitespace tokens), including
  // short words ignored for matching such as "a" / "I".
  const rawWords = String(input.narration ?? "").trim().split(/\s+/).filter(Boolean);
  const matchWords = rawWords.map((token) => token.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""));
  if (!rawWords.length) return [];
  const lastIndex = rawWords.length - 1;
  const findWordIndex = (phrase) => {
    const wanted = tokenizeForMatch(phrase);
    if (!wanted.length) return -1;
    for (let i = 0; i <= matchWords.length - wanted.length; i += 1) {
      let ok = true;
      for (let j = 0; j < wanted.length; j += 1) {
        if (!matchWords[i + j] || !wordsLooseMatch(matchWords[i + j], wanted[j])) { ok = false; break; }
      }
      if (ok) return i;
    }
    return -1;
  };
  const cues = [];
  if (input.diagramType === "vocabulary" && Array.isArray(input.terms) && input.terms.length) {
    input.terms.slice(0, 6).forEach((entry, i) => {
      const term = typeof entry === "string" ? entry : entry?.term;
      const phraseWords = tokenizeForMatch(term);
      if (!phraseWords.length) return;
      const index = findWordIndex(term);
      if (index < 0) return;
      cues.push({ type: "highlight", target: `term:${i}`, startWord: index, endWord: Math.min(lastIndex, index + phraseWords.length - 1) });
    });
    if (cues.length) return cues.slice(0, 6);
  }
  const titleTokens = tokenizeForMatch(input.title ?? "").sort((a, b) => b.length - a.length);
  for (const token of titleTokens) {
    const minLen = /[\u0600-\u06FF]/.test(token) ? 3 : 4;
    if (token.length < minLen) continue;
    const index = findWordIndex(token);
    if (index >= 0) {
      // Match lib/visual-cues.ts exactly: endWord spans hyphen parts only.
      cues.push({ type: "highlight", target: "title", startWord: index, endWord: Math.min(lastIndex, index + Math.max(0, token.split("-").length - 1)) });
      break;
    }
  }
  if (Array.isArray(input.bullets) && input.bullets.length) {
    const bulletTokens = tokenizeForMatch(input.bullets[0]).sort((a, b) => b.length - a.length);
    for (const token of bulletTokens) {
      const minLen = /[\u0600-\u06FF]/.test(token) ? 3 : 4;
      if (token.length < minLen) continue;
      const index = findWordIndex(token);
      if (index >= 0) {
        cues.push({ type: "underline", target: "bullet:0", startWord: index, endWord: Math.min(lastIndex, index + 1) });
        break;
      }
    }
  }
  return cues.slice(0, 2);
}

/** Resolve a project file into a deterministic plan (preset applied, cues normalized). */
export function buildPlan(project) {
  if (!project || typeof project !== "object") throw new Error("Project file must contain a JSON object.");
  if (project.schemaVersion !== 1 || !Array.isArray(project.scenes) || project.scenes.length === 0) {
    throw new Error("Unsupported project file: expected schemaVersion 1 and at least one scene.");
  }
  let planned = JSON.parse(JSON.stringify(project));
  const preset = planned.stylePreset ? loadStylePreset(planned.stylePreset) : null;
  if (preset) planned = applyStylePreset(planned, preset);

  planned.scenes = planned.scenes.map((scene, index) => {
    const next = { ...scene };
    const narration = String(next.description ?? next.narration ?? "");
    const wordTimings = cleanWordTimings(next.wordTimings);
    if (wordTimings.length) next.wordTimings = wordTimings;
    else delete next.wordTimings;
    const wordCount = countNarrationWords(narration);
    const explicit = normalizeVisualCues(next.visualCues, wordCount);
    const cues = explicit.length
      ? explicit
      : normalizeVisualCues(
          buildAutoCues({
            narration,
            title: next.title,
            bullets: Array.isArray(next.bullets) ? next.bullets.map(String) : undefined,
            terms: Array.isArray(next.terms) ? next.terms : undefined,
            diagramType: typeof next.diagramType === "string" ? next.diagramType : undefined
          }),
          wordCount
        );
    if (cues.length) next.visualCues = cues;
    else delete next.visualCues;
    if (next.id === undefined) next.id = index + 1;
    return next;
  });
  return planned;
}


// RMS peaks per bar from mono s16le PCM (pure; unit-tested). Used for the
// waveform diagram so bars reflect the actual narration energy.
export function computePeaksFromPcm(samples, bars = 36) {
  const count = Math.max(1, Math.floor(bars));
  if (!samples || samples.length === 0) return [];
  const perBar = Math.max(1, Math.floor(samples.length / count));
  const peaks = [];
  for (let b = 0; b < count; b++) {
    const start = b * perBar;
    const end = b === count - 1 ? samples.length : Math.min(samples.length, start + perBar);
    let sum = 0;
    for (let i = start; i < end; i++) {
      const v = samples[i] / 32768;
      sum += v * v;
    }
    peaks.push(end > start ? Math.sqrt(sum / (end - start)) : 0);
  }
  const max = Math.max(...peaks, 0);
  return peaks.map((v) => Math.round((max > 0 ? v / max : 0) * 1000) / 1000);
}

export async function computeAudioPeaks(ffmpegPath, filePath, bars = 36) {
  const { spawn } = await import("node:child_process");
  const chunks = [];
  let total = 0;
  await new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, [
      "-nostats", "-i", filePath,
      "-ac", "1", "-ar", "8000",
      "-f", "wav", "-c:a", "pcm_s16le", "pipe:1",
    ], { windowsHide: true });
    child.stdout.on("data", (c) => {
      total += c.length;
      if (total > 64 * 1024 * 1024) { child.kill(); reject(new Error("audio too long for peak scan")); return; }
      chunks.push(c);
    });
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error("peak scan failed (exit " + code + ")"))));
  });
  const buf = Buffer.concat(chunks);
  // Skip the WAV header: payload starts after the "data" subchunk header.
  const dataIdx = buf.indexOf("data");
  const pcm = dataIdx >= 0 && dataIdx + 8 <= buf.length ? buf.subarray(dataIdx + 8) : buf;
  const ab = pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.length);
  return computePeaksFromPcm(new Int16Array(ab), bars);
}

export async function runTtsStage({ project, baseUrl = "http://localhost:3000", publicDir, fetchImpl = fetch, log = () => {}, ffmpegPath = undefined }) {
  const base = String(baseUrl).replace(/\/+$/, "");
  const plan = JSON.parse(JSON.stringify(project));
  const slug = String(plan.name || "lecture").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "lecture";
  let synthesized = 0;
  let skipped = 0;
  plan.scenes = Array.isArray(plan.scenes) ? plan.scenes : [];
  for (const scene of plan.scenes) {
    if (!scene || typeof scene !== "object") continue;
    if (scene.audioSrc || (scene.kind === "audio" && scene.assetUrl) || scene.ttsAudioUrl) { skipped += 1; continue; }
    const text = String(scene.description || scene.narration || "").trim();
    if (!text) { skipped += 1; continue; }
    let response;
    try {
      response = await fetchImpl(`${base}/api/video/tts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          voice: scene.narrationVoice || plan.defaultVoice || "auto",
          rate: scene.narrationRate || plan.defaultRate || "+0%",
          pitch: scene.narrationPitch || plan.defaultPitch || "+0Hz"
        })
      });
    } catch (error) {
      throw new Error(`TTS stage could not reach ${base} (${error instanceof Error ? error.message : String(error)}). Start the studio server with "npm run dev" or pass --server <url>.`);
    }
    if (!response.ok) {
      let detail = "";
      try { detail = (await response.json())?.error || ""; } catch { /* non-JSON error body */ }
      throw new Error(`TTS stage failed for scene "${scene.title || scene.id}": HTTP ${response.status}${detail ? " — " + detail : ""}`);
    }
    const payload = await response.json();
    const match = /^data:(audio\/(?:mpeg|wav));base64,(.+)$/i.exec(String(payload?.audioDataUrl || ""));
    if (!match) throw new Error(`TTS stage received no audio for scene "${scene.title || scene.id}".`);
    const ext = match[1].toLowerCase().includes("wav") ? "wav" : "mp3";
    const idSafe = String(scene.id ?? synthesized + 1).replace(/[^a-zA-Z0-9_-]/g, "_");
    const relUrl = `/render-assets/${slug}/scene-${idSafe}.${ext}`;
    const target = path.join(publicDir, "render-assets", slug, `scene-${idSafe}.${ext}`);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, Buffer.from(match[2], "base64"));
    scene.audioSrc = relUrl;
    if (Number.isFinite(Number(payload?.durationSeconds))) scene.audioDurationSec = Number(payload.durationSeconds);
    if (Array.isArray(payload?.captions) && payload.captions.length) scene.captions = payload.captions;
    if (payload?.voice) scene.ttsVoice = String(payload.voice);
    scene.captionKaraoke = true;
    if (ffmpegPath) {
      const peaks = await computeAudioPeaks(ffmpegPath, target).catch(() => null);
      if (peaks && peaks.length) scene.audioPeaks = peaks;
    }
    synthesized += 1;
    log(`TTS scene ${idSafe}: ${relUrl} (${scene.audioDurationSec ?? "?"}s, voice ${scene.ttsVoice ?? "?"})`);
  }
  return { project: plan, synthesized, skipped };
}

async function searchMedia(fetchImpl, base, query) {
  let response;
  try {
    response = await fetchImpl(`${base}/api/media/search?q=${encodeURIComponent(query)}`);
  } catch (error) {
    throw new Error(`Images stage could not reach ${base} (${error instanceof Error ? error.message : String(error)}). Start the studio server with "npm run dev" or pass --server <url>.`);
  }
  if (!response.ok) throw new Error(`Images stage search failed for "${query}": HTTP ${response.status}`);
  const payload = await response.json();
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.results)) return payload.results;
  return [];
}

const RENDERABLE_IMAGE_HOSTS = [
  "images.unsplash.com",
  "plus.unsplash.com",
  "images.pexels.com",
  "videos.pexels.com",
  "cdn.pixabay.com",
  "upload.wikimedia.org",
  "thumb.wikimedia.org",
  "live.staticflickr.com",
  "farm.staticflickr.com",
  "staticflickr.com"
];

function isRenderableStageUrl(value) {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      RENDERABLE_IMAGE_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith("." + host))
    );
  } catch {
    return false;
  }
}

export async function runImagesStage({ project, baseUrl = "http://localhost:3000", fetchImpl = fetch, log = () => {}, maxScenes = 60 }) {
  const base = String(baseUrl).replace(/\/+$/, "");
  const plan = JSON.parse(JSON.stringify(project));
  plan.scenes = Array.isArray(plan.scenes) ? plan.scenes : [];
  const usedUrls = new Set();
  let attached = 0;
  let searched = 0;

  const pick = (results, preferredKind) => {
    // Same renderable-host gate as the web director path: arbitrary hosts
    // (Openverse origins, Pixabay photo previews) must never reach the plan,
    // or the CLI render diverges from (and breaks) the web export.
    //
    // Strong gate (port of lib/media-matcher relevance): a candidate must
    // also MATCH the scene query — early title tokens, not just any tag hit.
    // The images stage historically took results[0] here, which is how the
    // "classroom photo for a water-cycle scene" failure shipped.
    const queryFor = pick.query || "";
    const tokens = queryFor.toLowerCase().match(/[\p{L}\p{N}-]+/gu) ?? [];
    const specific = tokens.filter((t) => t.length > 2 && !["the", "and", "with", "for", "from", "use", "using"].includes(t));
    const matchesQuery = (asset) => {
      const words = String(asset?.title ?? "").toLowerCase().match(/[\p{L}\p{N}-]+/gu) ?? [];
      // Empty/placeholder titles (incl. provider placeholders like
      // "Pexels video") carry NO semantic evidence. The web matcher lets
      // them through by design; the strict CLI gate must fail closed —
      // otherwise an untitled junk asset bypasses the gate entirely.
      // Checked BEFORE the empty-query shortcut: a stopword-only query
      // must not resurrect untitled assets either.
      const placeholder = /^(pexels|pixabay|unsplash|wikimedia commons|openverse)(\s+(photo|video|image|file))?$/i.test(String(asset?.title ?? "").trim());
      if (!words.length || placeholder) return false;
      if (!specific.length) return true;
      const early = words.slice(0, 6);
      let score = 0;
      for (const token of specific) {
        const idx = words.indexOf(token);
        if (idx >= 0) score += idx < 6 ? 2 : 1;
        else if (token.length >= 9 && words.some((w) => w.startsWith(token.slice(0, 8)))) score += 2;
      }
      return specific.some((token) => token.length >= 9 && words.includes(token) && score >= 2) ||
        (specific.some((token) => early.includes(token)) && (specific.length === 1 ? score >= 2 : score >= 3));
    };
    const usable = (Array.isArray(results) ? results : []).filter(
      (asset) =>
        asset &&
        typeof asset.mediaUrl === "string" &&
        isRenderableStageUrl(asset.mediaUrl) &&
        !usedUrls.has(asset.mediaUrl) &&
        matchesQuery(asset)
    );
    if (!usable.length) return null;
    // Prefer landscape sources for wide slots (split-media panels crop or
    // letterbox portrait photos — the exact empty-bar failure QA catches).
    // Portrait-only or unknown-dimension results must NOT attach here:
    // the strict plan gate rejects them anyway, so attaching them only
    // trades a clean "no media" for a guaranteed render failure.
    const landscape = usable.filter(
      (a) => Number.isFinite(Number(a.width)) && Number.isFinite(Number(a.height)) && Number(a.width) > Number(a.height) * 1.15
    );
    if (!landscape.length) return null;
    const preferred = landscape.find((asset) => asset.kind === preferredKind);
    return preferred || landscape[0];
  };

  for (const scene of plan.scenes.slice(0, maxScenes)) {
    if (!scene || typeof scene !== "object") continue;
    if (scene.kind === "diagram") {
      if (scene.diagramType === "vocabulary" && Array.isArray(scene.terms)) {
        for (const term of scene.terms) {
          if (!term || typeof term.term !== "string" || !term.term.trim() || term.imageUrl) continue;
          const query = /[\u0600-\u06FF]/.test(term.term) ? (scene.mediaQuery || term.term) : term.term;
          searched += 1;
          pick.query = query;
          const picked = pick(await searchMedia(fetchImpl, base, query), "image");
          if (!picked) continue;
          term.imageUrl = picked.mediaUrl;
          // Store the picked title so the strict plan gate can prove the
          // picture matches the term later (media-qa semantic check).
          term.imageTitle = picked.title;
          usedUrls.add(picked.mediaUrl);
          attached += 1;
          log(`Image term "${term.term}": ${picked.provider} ${picked.mediaUrl}`);
        }
      }
      continue;
    }
    if (scene.assetUrl) continue;
    const query = String(scene.mediaQuery || scene.title || "").trim();
    if (!query) continue;
    const preferredKind = scene.preferredMedia === "video" || scene.kind === "video" ? "video" : "image";
    searched += 1;
    pick.query = query;
    const picked = pick(await searchMedia(fetchImpl, base, query), preferredKind);
    if (!picked) continue;
    if (picked.kind === "video" || picked.kind === "image") scene.kind = picked.kind;
    scene.assetUrl = picked.mediaUrl;
    scene.assetName = picked.title;
    scene.assetProvider = picked.provider;
    scene.assetSourceUrl = picked.sourceUrl;
    scene.assetLicense = picked.license;
    scene.assetLicenseUrl = picked.licenseUrl;
    scene.assetAuthor = picked.author;
    if (Number.isFinite(Number(picked.width))) scene.assetWidth = Number(picked.width);
    if (Number.isFinite(Number(picked.height))) scene.assetHeight = Number(picked.height);
    if (!scene.mediaFit) scene.mediaFit = "cover";
    if (!scene.diagramType && !["hero-title", "diagram-visual", "recap-checklist"].includes(String(scene.layout))) scene.layout = "split-media";
    if (!scene.mediaMotion) scene.mediaMotion = "zoom-in";
    usedUrls.add(picked.mediaUrl);
    attached += 1;
    log(`Image scene "${scene.title || scene.id}": ${picked.provider} ${picked.mediaUrl}`);
  }
  return { project: plan, attached, searched };
}
