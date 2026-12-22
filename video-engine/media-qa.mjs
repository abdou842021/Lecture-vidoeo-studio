/**
 * Strict media QA helpers (pure, dependency-free).
 *
 * This module is the first gate of the "strong verification" pipeline:
 *   1. Semantic gate  — an attached stock asset must actually match the
 *      scene query (title/token evidence), never just be the first result.
 *   2. Placement gate — the scene layout must reserve a real picture slot
 *      for the asset; a "split-media" scene without media (or a hero scene
 *      whose photo never renders) is rejected instead of silently degrading.
 *   3. Emptiness gate — a scene that needs media but has none, a vocabulary
 *      term without a picture where one is required, or a caption covering
 *      most of the frame fails QA.
 *
 * The pixel gate (image-slot fill, text-over-image contrast, blank-frame
 * detection) lives in video-engine/scene-qa.mjs and inspects real rendered
 * frames; this module validates the plan before any expensive render.
 */

const GENERIC_TOKENS = new Set([
  "teacher", "classroom", "education", "lecture", "school", "student", "students",
  "lesson", "learning", "study", "studying", "photo", "picture", "image", "video"
]);

const STOPWORDS = new Set([
  "use", "using", "used", "uses", "without", "another", "instead", "via", "per",
  "say", "says", "said", "one", "two", "three", "first", "second", "also", "very",
  "really", "thing", "things", "something", "with", "the", "and", "for", "from"
]);

const UNSUPPORTED_EXT_RE = /\.(svg|tiff?|ogv|oga|pdf|djvu)(?:$|\?)/i;

export function mediaQueryTokens(query) {
  const words = String(query ?? "").toLowerCase().match(/[\p{L}\p{N}-]+/gu) ?? [];
  return [...new Set(words.filter((w) => w.length > 2 && !STOPWORDS.has(w) && !GENERIC_TOKENS.has(w)))];
}

function titleTokens(title) {
  return String(title ?? "").toLowerCase().match(/[\p{L}\p{N}-]+/gu) ?? [];
}

function looseMatch(spoken, wanted) {
  if (!spoken || !wanted) return false;
  if (spoken === wanted) return true;
  if (wanted.length >= 4 && (spoken.startsWith(wanted) || wanted.startsWith(spoken))) return true;
  if (wanted.length >= 5 && spoken.length >= 4 && spoken.slice(0, 4) === wanted.slice(0, 4)) return true;
  return false;
}

/**
 * Semantic match score of a candidate asset against a scene query.
 * Returns { score, matchedTokens, strong } where strong=true means at least
 * one specific token hits the asset title early (the bar used by the web
 * matcher in lib/media-matcher.ts, kept strict here on purpose).
 */
export function semanticMatch(asset, query) {
  const tokens = mediaQueryTokens(query);
  const words = titleTokens(asset?.title ?? "");
  const matchedTokens = [];
  let score = 0;
  for (const token of tokens) {
    const index = words.indexOf(token);
    if (index >= 0) {
      matchedTokens.push(token);
      score += index < 6 ? 2 : 1;
    } else if (token.length >= 9 && words.some((w) => looseMatch(w, token))) {
      matchedTokens.push(token);
      score += 2;
    }
  }
  // Single-token queries ("rabbit", "photosynthesis") must pass on one early
  // exact hit (score 2); the >=3 bar only applies with >=2 query tokens,
  // which is what stops buried-tag gaming on multi-word queries.
  const strong =
    tokens.length === 0 ||
    (tokens.some((token) => token.length >= 9 && words.includes(token)) && score >= 2) ||
    (tokens.some((token) => words.slice(0, 6).includes(token)) && (tokens.length === 1 ? score >= 2 : score >= 3));
  return { score, matchedTokens, strong, tokens };
}

export function isRenderableStageUrl(value) {
  try {
    const url = new URL(String(value ?? ""));
    if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
    if (UNSUPPORTED_EXT_RE.test(url.pathname + url.search)) return false;
    const host = url.hostname;
    return (
      host === "upload.wikimedia.org" ||
      host === "thumb.wikimedia.org" ||
      host === "images.unsplash.com" ||
      host === "plus.unsplash.com" ||
      host === "images.pexels.com" ||
      host === "videos.pexels.com" ||
      host === "cdn.pixabay.com" ||
      host === "live.staticflickr.com" ||
      host === "farm.staticflickr.com" ||
      host === "staticflickr.com" ||
      host.endsWith(".wikimedia.org")
    );
  } catch {
    return false;
  }
}

/**
 * Derive an asset's descriptive name from a Wikimedia Commons URL when the
 * plan carries no assetName. On Commons the URL filename IS the file title
 * (e.g. /commons/thumb/a/ab/Green_leaves_and_plants.../1920px-...), so it is
 * genuine identity evidence for the semantic gate — unlike CDN URLs whose
 * paths are opaque ids (those return "" and the gate still fails closed).
 */
export function assetNameFromUrl(value) {
  try {
    const url = new URL(String(value ?? ""));
    if (!url.hostname.endsWith("wikimedia.org")) return "";
    const parts = url.pathname.split("/").filter(Boolean).map((p) => {
      try { return decodeURIComponent(p); } catch { return p; }
    });
    const ci = parts.indexOf("commons");
    if (ci < 0) return "";
    const filePart = parts[ci + 1] === "thumb" ? parts[ci + 4] : parts[ci + 3];
    if (!filePart) return "";
    return filePart.replace(/\.(jpe?g|png|gif|webp|svg|mp4|webm|ogv|mov|oga|mp3)$/i, "").replace(/_/g, " ").trim();
  } catch {
    return "";
  }
}

/**
 * Aspect classification used by the strict fit gates. `landscape` is the
 * only safe default for the wide split-media panel; `portrait` sources and
 * unknown sizes are handled by the caller (unknown = fail closed in
 * strict mode, because cover/contain cannot be predicted).
 */
export function aspectClass(width, height) {
  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return "unknown";
  if (h > w * 1.15) return "portrait";
  if (w > h * 1.15) return "landscape";
  return "square";
}

/**
 * Fetch-verify one external asset (HEAD, falling back to a 1-byte GET range).
 * Returns { ok, status, contentType, width?, height? } — never throws.
 * This is the "must actually load" gate: a 200 in search results is not
 * proof the bytes are reachable/image-shaped at render time.
 */
export async function verifyAssetUrl(url, options = {}) {
  const timeoutMs = options.timeoutMs ?? 12_000;
  const fetchImpl = options.fetchImpl ?? fetch;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      let res = await fetchImpl(url, { method: "HEAD", redirect: "follow", signal: controller.signal });
      if (res.status === 405 || res.status === 501) {
        res = await fetchImpl(url, {
          method: "GET",
          redirect: "follow",
          signal: controller.signal,
          headers: { Range: "bytes=0-1023" }
        });
      }
      const contentType = String(res.headers?.get?.("content-type") || res.headers?.["content-type"] || "").toLowerCase();
      // Some CDNs (Pixabay video) answer HEAD with generic binary/octet-stream
      // while a ranged GET correctly reports video/mp4. Judge media-ness by
      // either the HEAD type OR the URL extension, so a reachable .mp4 with
      // a lazy HEAD header is not falsely rejected (still requires HTTP ok).
      const urlPath = String(url).split(/[?#]/)[0].toLowerCase();
      const extIsMedia = /\.(mp4|webm|mov|m4v|jpg|jpeg|png|webp|gif|avif)$/.test(urlPath);
      const typeIsMedia = contentType.startsWith("image/") || contentType.startsWith("video/");
      const ok = res.ok && (typeIsMedia || extIsMedia || contentType === "application/octet-stream");
      try { await res.body?.cancel?.(); } catch { /* noop */ }
      return { ok, status: res.status, contentType };
    } finally {
      clearTimeout(timer);
    }
  } catch (error) {
    return { ok: false, status: 0, contentType: "", error: error instanceof Error ? error.message : String(error) };
  }
}

const LAYOUTS_WITH_MEDIA_SLOT = new Set(["split-media", "hero-title", "fullscreen-cinematic"]);

/**
 * Validate one scene's media attachment against its query and layout.
 * Returns an array of issue strings (empty = pass).
 */
export function validateSceneMedia(scene, options = {}) {
  const issues = [];
  const requireMedia = options.requireMedia === true;
  const query = String(scene?.mediaQuery || scene?.title || "").trim();
  const url = String(scene?.assetUrl ?? "").trim();

  if (!url || url.startsWith("blob:") || url.startsWith("data:")) {
    if (requireMedia) issues.push(`scene ${scene?.id ?? "?"}: media required but missing`);
    return issues;
  }

  if (!isRenderableStageUrl(url)) {
    issues.push(`scene ${scene?.id ?? "?"}: asset URL is not renderable (${url.slice(0, 80)})`);
  }

  // A diagram scene must stay a diagram; attaching a photo is only allowed
  // for vocabulary term pictures (validated per-term below).
  if (scene.kind === "diagram" && scene.diagramType !== "vocabulary") {
    issues.push(`scene ${scene?.id ?? "?"}: diagram scene must not carry stock media`);
    return issues;
  }

  const layout = String(scene?.layout ?? "");
  if (layout === "split-media" && scene.kind === "diagram" && scene.diagramType !== "vocabulary") {
    issues.push(`scene ${scene?.id ?? "?"}: split-media layout on a diagram scene hides the diagram`);
  }
  if (LAYOUTS_WITH_MEDIA_SLOT.has(layout) === false && layout && scene.kind !== "diagram") {
    // Text/hero scenes without a media slot may still use a background photo
    // (fullscreen-cinematic / hero), but an explicit non-media layout with a
    // photo is suspicious — flag it so the planner decides deliberately.
    if (layout === "recap-checklist" || layout === "quote-spotlight") {
      issues.push(`scene ${scene?.id ?? "?"}: media attached to ${layout} layout (photo will be a background, text may cover it)`);
    }
  }

  // Semantic gate: the attached asset must match this scene's query.
  // No assetName = no identity evidence: fail closed. Falling back to the
  // scene title here let hand-authored plans self-certify (title == query).
  // One honest exception: a Wikimedia URL's filename is the Commons file
  // title, so it counts as identity evidence when assetName is absent.
  const assetTitle = String(scene.assetName || "").trim() || assetNameFromUrl(url);
  if (query && !assetTitle) {
    issues.push(
      `scene ${scene?.id ?? "?"}: media has no assetName and its URL carries no descriptive filename — cannot prove it matches query "${query}" (fail closed)`
    );
  } else if (query && assetTitle) {
    const match = semanticMatch({ title: assetTitle }, query);
    if (!match.strong && match.tokens.length > 0) {
      issues.push(
        `scene ${scene?.id ?? "?"}: media does not match query "${query}" (score ${match.score}, matched: ${match.matchedTokens.join(", ") || "none"}) — rejected instead of a wrong photo`
      );
    }
  }

  // Strict fill gate (covers the two observed empty-slot failures):
  // the renderer defaults to cover, so ANY non-landscape source in the wide
  // split-media panel either leaves empty bars (contain) or crops heavily
  // (cover). Reject portrait and unknown-aspect sources for split-media;
  // unknown dimensions must be resolved by the images stage, not guessed.
  const w = Number(scene.assetWidth);
  const h = Number(scene.assetHeight);
  const aspect = aspectClass(w, h);
  const fit = String(scene.mediaFit ?? "cover");
  if (layout === "split-media" && aspect === "portrait") {
    issues.push(
      fit === "cover"
        ? `scene ${scene?.id ?? "?"}: portrait source (${w}x${h}) with cover fit in split-media crops the picture — use a landscape asset`
        : `scene ${scene?.id ?? "?"}: portrait source (${w}x${h}) in split-media will leave empty side bars — use a landscape asset`
    );
  } else if (layout === "split-media" && aspect === "unknown") {
    issues.push(
      `scene ${scene?.id ?? "?"}: split-media asset has unknown dimensions — resolve width/height in the images stage before render (cannot prove the slot fills)`
    );
  }

  return issues;
}

/**
 * Validate vocabulary term pictures: every term that has an imageUrl must
 * point at a renderable URL; when requireTermImages is on, terms without a
 * picture are also failures (letter tiles are a last resort, not a plan).
 */
export function validateVocabularyTerms(scene, options = {}) {
  const issues = [];
  if (!Array.isArray(scene?.terms)) return issues;
  for (const term of scene.terms) {
    const name = String(term?.term ?? "").trim();
    if (!name) continue;
    const url = String(term?.imageUrl ?? "").trim();
    if (!url) {
      if (options.requireTermImages) issues.push(`scene ${scene?.id ?? "?"}: vocabulary term "${name}" has no picture`);
      continue;
    }
    if (!isRenderableStageUrl(url) && !url.startsWith("/")) {
      issues.push(`scene ${scene?.id ?? "?"}: vocabulary term "${name}" image is not renderable`);
    }
    // Semantic gate (mirrors the scene-level assetName rule): when the
    // images stage stored the picked title, the picture must actually
    // match the term. Older plans without imageTitle cannot prove the
    // match — that is only a hard failure in strict term mode
    // (requireTermImages), so pre-title plans keep rendering while new
    // plans are held to evidence.
    const imageTitle = String(term?.imageTitle ?? "").trim();
    if (imageTitle) {
      const match = semanticMatch({ title: imageTitle }, name);
      if (!match.strong && match.tokens.length > 0) {
        issues.push(
          `scene ${scene?.id ?? "?"}: vocabulary term "${name}" image does not match the term (title "${imageTitle.slice(0, 60)}") — rejected instead of a wrong picture`
        );
      }
    } else if (options.requireTermImages) {
      issues.push(`scene ${scene?.id ?? "?"}: vocabulary term "${name}" image has no stored title — cannot prove it matches the term (fail closed)`);
    }
  }
  return issues;
}

/**
 * Async strict gate: semantic/layout checks PLUS a live reachability check
 * (HEAD/range-GET) for every external scene asset and vocabulary term image.
 * A search hit that 404s/400s at render time is a hard failure here instead
 * of a silently broken MP4. Local paths ("/...") are skipped (they are
 * staged by the renderer itself).
 */
export async function validatePlanMediaAsync(project, options = {}) {
  const base = validatePlanMedia(project, options);
  const issues = [...base.issues];
  const checks = [];
  const urlFor = (scene) => String(scene?.assetUrl ?? "").trim();
  const scenes = Array.isArray(project?.scenes) ? project.scenes : [];

  const verifyOne = async (label, url) => {
    if (!/^https:\/\//i.test(url)) return;
    const probe = await verifyAssetUrl(url, { fetchImpl: options.fetchImpl, timeoutMs: options.timeoutMs });
    checks.push({ label, url, ...probe });
    if (!probe.ok) {
      issues.push(`${label}: asset unreachable or not media (status ${probe.status || "network"}, type "${probe.contentType || "unknown"}") — ${url.slice(0, 100)}`);
    }
  };

  for (const scene of scenes) {
    await verifyOne(`scene ${scene?.id ?? "?"}`, urlFor(scene));
    if (Array.isArray(scene?.terms)) {
      for (const term of scene.terms) {
        const termUrl = String(term?.imageUrl ?? "").trim();
        if (termUrl) await verifyOne(`scene ${scene?.id ?? "?"} term "${String(term.term ?? "").trim()}"`, termUrl);
      }
    }
  }

  return { ok: issues.length === 0, issues, warnings: base.warnings, assetChecks: checks };
}

/**
 * Whole-plan strict gate. Options:
 *   requireMediaForKinds: kinds that must carry media (default ["image","video"])
 *   requireTermImages: vocabulary terms must all have pictures
 *   allowMissingMedia: when true, missing media is a warning string prefixed
 *                      with "warning:" instead of a hard failure
 * Returns { ok, issues, warnings }.
 */
export function validatePlanMedia(project, options = {}) {
  const issues = [];
  const warnings = [];
  const requireKinds = new Set(options.requireMediaForKinds ?? ["image", "video"]);
  const scenes = Array.isArray(project?.scenes) ? project.scenes : [];

  for (const scene of scenes) {
    const needsMedia = requireKinds.has(String(scene?.kind ?? ""));
    const sceneIssues = validateSceneMedia(scene, { requireMedia: needsMedia });
    for (const issue of sceneIssues) {
      if (options.allowMissingMedia && /media required but missing/.test(issue)) {
        warnings.push(issue.replace("media required but missing", "media missing (allowed)"));
      } else {
        issues.push(issue);
      }
    }
    issues.push(...validateVocabularyTerms(scene, { requireTermImages: options.requireTermImages === true }));

    // Diagram scenes need bullets; an empty diagram is an empty picture slot.
    if (scene?.kind === "diagram" && (!Array.isArray(scene.bullets) || scene.bullets.filter(Boolean).length === 0)) {
      issues.push(`scene ${scene?.id ?? "?"}: diagram scene has no bullets (empty visual slot)`);
    }

    // Captions that would cover most of the frame are a readability failure.
    if (Array.isArray(scene?.captions)) {
      for (const cue of scene.captions) {
        if (cue && typeof cue.text === "string" && cue.text.trim().length > 240) {
          issues.push(`scene ${scene?.id ?? "?"}: caption cue exceeds 240 chars`);
          break;
        }
      }
    }
  }

  return { ok: issues.length === 0, issues, warnings };
}
