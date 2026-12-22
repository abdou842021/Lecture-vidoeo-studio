import { saveGeneratedImage } from "@/lib/asset-store";
import { cacheKey, readBufferCache, writeBufferCache } from "@/lib/cache";
import { isRenderableMediaUrl, searchFreeMedia, type MediaAsset } from "@/lib/media-search";

const UNSUPPORTED_EXT_RE = /\.(svg|tiff?|ogv|oga|pdf|djvu)(?:$|\?)/i;

function isSafeRenderableAsset(asset: MediaAsset): boolean {
  if (!isRenderableMediaUrl(asset.mediaUrl)) return false;
  if (UNSUPPORTED_EXT_RE.test(asset.mediaUrl)) return false;
  if (asset.provider === "Wikimedia Commons" && asset.kind === "video") {
    return /\.mp4(?:$|\?)/i.test(asset.mediaUrl);
  }
  return true;
}

const QUERY_STOPWORDS = new Set([
  "use", "using", "used", "uses", "without", "another", "instead", "via", "per", "say", "says", "said",
  "one", "two", "three", "first", "second", "also", "very", "really", "thing", "things", "something"
]);

function queryTokens(query: string): string[] {
  const words = query.toLowerCase().match(/[\p{L}\p{N}-]+/gu) ?? [];
  return [...new Set(words.filter((w) => w.length > 2 && !QUERY_STOPWORDS.has(w)))];
}

// Weighted relevance: matches in the opening title/tag words count double
// (buried tag matches are how junk assets used to pass), and one long,
// highly specific token (e.g. "photosynthesis") can carry a match alone.
function relevanceScore(asset: MediaAsset, tokens: string[]): number {
  if (!tokens.length) return 0;
  const titleWords: string[] = asset.title.toLowerCase().match(/[\p{L}\p{N}-]+/gu) ?? [];
  let score = 0;
  for (const token of tokens) {
    const index = titleWords.indexOf(token);
    if (index >= 0) score += index < 6 ? 2 : 1;
    else if (token.length >= 9 && titleWords.some((w) => w.startsWith(token.slice(0, 8)))) score += 2;
  }
  return score;
}

function isRelevant(asset: MediaAsset, tokens: string[]): boolean {
  if (!tokens.length) return true;
  const titleWords: string[] = asset.title.toLowerCase().match(/[\p{L}\p{N}-]+/gu) ?? [];
  const titleSet = new Set(titleWords);
  // Long specific token carried alone (e.g. "photosynthesis").
  if (tokens.some((token) => token.length >= 9 && titleSet.has(token)) && relevanceScore(asset, tokens) >= 2) return true;
  // Otherwise require at least one match among the opening title/tag words:
  // assets whose only matches are buried late tags (the returning
  // neon-heart "speech bubble" clip) are relevance gaming, not relevance.
  const earlyHit = tokens.some((token) => titleWords.slice(0, 6).includes(token));
  return earlyHit && relevanceScore(asset, tokens) >= 3;
}

// Some providers expose only placeholder titles ("Pexels photo"); those
// carry no relevance signal either way and must not be filtered out.
function hasDescriptiveTitle(asset: MediaAsset): boolean {
  const title = asset.title.trim();
  if (/^(pexels|pixabay|unsplash|wikimedia commons|openverse)(\s+(photo|video|image|file))?$/i.test(title)) return false;
  return (title.match(/[\p{L}\p{N}-]+/gu) ?? []).length >= 3;
}

function scoreAsset(asset: MediaAsset, preferredKind: "image" | "video", tokens: string[] = []): number {
  let score = 0;
  if (asset.kind === preferredKind) score += 40;
  if (asset.provider === "Pexels") score += 25;
  else if (asset.provider === "Unsplash") score += 20;
  else if (asset.provider === "Pixabay") score += 16;
  else if (asset.provider === "Wikimedia Commons") score += 10;

  if (asset.width && asset.height && asset.width >= asset.height) score += 12;
  if (asset.width && asset.width >= 1000) score += 8;
  // Quality tie-break: prefer genuinely high-resolution sources when
  // relevance scores are close (sharper on a 1080p canvas).
  if (asset.width && asset.width >= 1920) score += 6;
  if (asset.height && asset.height >= 1080) score += 4;
  score += relevanceScore(asset, tokens) * 30;
  return score;
}

// Optional semantic reranking when an OpenAI-compatible embeddings endpoint
// is configured (EMBEDDINGS_API_URL + EMBEDDINGS_API_KEY or OPENAI_API_KEY).
// Embeds the scene query and the top candidates' titles and reorders by
// cosine similarity; any failure silently keeps the keyword order.
function embeddingsConfig(): { url: string; key: string; model: string } | null {
  const url = (process.env.EMBEDDINGS_API_URL || "").trim();
  const key = (process.env.EMBEDDINGS_API_KEY || process.env.OPENAI_API_KEY || "").trim();
  if (!url || !key) return null;
  return { url: url.replace(/\/+$/, ""), key, model: (process.env.EMBEDDINGS_MODEL || "text-embedding-3-small").trim() };
}

export function isEmbeddingsConfigured(): boolean {
  return Boolean(embeddingsConfig());
}

async function rerankByEmbeddings(query: string, candidates: MediaAsset[]): Promise<MediaAsset[]> {
  const cfg = embeddingsConfig();
  if (!cfg || candidates.length < 2) return candidates;
  try {
    const head = candidates.slice(0, 10);
    const tail = candidates.slice(10);
    const texts = [query, ...head.map((c) => `${c.title} ${c.provider}`)];
    const res = await fetch(`${cfg.url}/embeddings`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: cfg.model, input: texts }),
      signal: AbortSignal.timeout(20_000)
    });
    if (!res.ok) return candidates;
    const payload: any = await res.json().catch(() => null);
    const embs = payload?.data?.map((d: any) => d?.embedding);
    if (!Array.isArray(embs) || embs.length !== texts.length || !embs.every((e: any) => Array.isArray(e))) return candidates;
    const sim = (a: number[], b: number[]) => {
      let dist = 0;
      for (let i = 0; i < Math.min(a.length, b.length); i += 1) { const diff = a[i] - b[i]; dist += diff * diff; }
      return -dist;
    };
    const queryVec = embs[0] as number[];
    const ranked = head
      .map((c, i) => ({ c, s: sim(queryVec, embs[i + 1] as number[]) }))
      .sort((x, y) => y.s - x.s)
      .map((x) => x.c);
    return [...ranked, ...tail];
  } catch {
    return candidates;
  }
}

function pickCandidates(results: MediaAsset[], preferred: "image" | "video", query: string, usedUrls?: Set<string>): MediaAsset[] {
  const tokens = queryTokens(query);
  return results
    .filter((asset) => isSafeRenderableAsset(asset))
    .filter((asset) => !usedUrls?.has(asset.mediaUrl))
    // Reject confidently-irrelevant assets instead of returning whatever
    // happens to rank first — e.g. a "fire border" clip for a speaking-tutor
    // scene, DJ gear for a greenhouse query, or a smartphone clip for
    // "use already positive sentences" (instructional stopwords removed).
    // INTENTIONAL DIVERGENCE from the strict CLI gate (video-engine/
    // plan-utils.mjs): this interactive web path lets placeholder-titled
    // assets through (the editor can preview/replace them) and treats
    // landscape as a score bonus, while the CLI images stage fails closed
    // on both (split-media slots cannot crop portrait photos). Do not
    // "align" by loosening the CLI gate — the strict gate exists because
    // batch renders ship without a human preview.
    .filter((asset) => !tokens.length || !hasDescriptiveTitle(asset) || isRelevant(asset, tokens))
    .sort((a, b) => scoreAsset(b, preferred, tokens) - scoreAsset(a, preferred, tokens));
}

const GENERIC_MEDIA_TOKENS = new Set([
  "teacher", "classroom", "education", "lecture", "school", "student", "students", "lesson", "learning", "study", "studying", "education"
]);

export async function findBestStockMedia(options: {
  query: string;
  preferredKind?: "image" | "video";
  usedUrls?: Set<string>;
}): Promise<MediaAsset | null> {
  const query = options.query.replace(/\s+/g, " ").trim().slice(0, 100);
  if (query.length < 2) return null;

  // A purely generic education query ("teacher classroom education") can
  // only ever return a generic teacher-at-board clip that illustrates
  // nothing about the scene's actual idea. Skip stock entirely and keep
  // the programmatic visual (diagram/text) instead of a wrong photo.
  const tokens = queryTokens(query);
  if (tokens.length > 0 && tokens.every((token) => GENERIC_MEDIA_TOKENS.has(token))) return null;

  const preferred = options.preferredKind ?? "image";
  const payload = await searchFreeMedia(query);
  const candidates = await rerankByEmbeddings(query, pickCandidates(payload.results, preferred, query, options.usedUrls));

  if (candidates.length > 0) {
    const picked = candidates[0];
    options.usedUrls?.add(picked.mediaUrl);
    return picked;
  }

  // If renderable assets existed but every one failed relevance, a shorter
  // query would only loosen the gate that just rejected them (and costs a
  // second multi-provider search). Accept the programmatic visual instead.
  const hadSafeCandidates = payload.results.some(
    (asset) => isSafeRenderableAsset(asset) && !options.usedUrls?.has(asset.mediaUrl)
  );
  if (hadSafeCandidates) return null;

  // Fallback: try shorter 2-word query if specific query returned no renderable asset.
  const words = query.split(" ").filter((w) => w.length > 2);
  if (words.length > 2) {
    const fallbackQuery = words.slice(0, 2).join(" ");
    const retry = await searchFreeMedia(fallbackQuery);
    const retryCandidates = await rerankByEmbeddings(fallbackQuery, pickCandidates(retry.results, preferred, fallbackQuery, options.usedUrls));
    if (retryCandidates.length > 0) {
      const picked = retryCandidates[0];
      options.usedUrls?.add(picked.mediaUrl);
      return picked;
    }
  }

  return null;
}

export function isCloudflareImageConfigured(): boolean {
  return Boolean(process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_API_TOKEN);
}

export async function generateCloudflareImage(rawPrompt: string): Promise<{ buffer: Buffer; imageId: string }> {
  const prompt = rawPrompt.trim();
  if (prompt.length < 8 || prompt.length > 1800) {
    throw new Error("Describe the visual in 8 to 1,800 characters.");
  }

  // Hash cache: identical prompt + model reuses the stored image even when
  // the upstream provider is slow or temporarily unavailable.
  const cacheKeyValue = cacheKey({ namespace: "ai-image", model: "flux-1-schnell", prompt });
  const cachedImage = await readBufferCache("ai-image", cacheKeyValue);
  if (cachedImage && cachedImage.byteLength > 0) {
    const imageId = await saveGeneratedImage(cachedImage);
    return { buffer: cachedImage, imageId };
  }

  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!accountId || !token) {
    throw new Error("Cloudflare Workers AI is not configured on the server.");
  }

  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/@cf/black-forest-labs/flux-1-schnell`;
  const upstream = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ prompt }),
    signal: AbortSignal.timeout(55_000)
  });

  if (!upstream.ok) {
    const details = await upstream.text().catch(() => "");
    console.error("Cloudflare image generation failed:", upstream.status, details.slice(0, 600));
    let apiMessage = "";
    try {
      const parsed = JSON.parse(details) as { errors?: Array<{ message?: string }>; error?: { message?: string } };
      apiMessage = parsed.errors?.[0]?.message || parsed.error?.message || "";
    } catch {}
    if (upstream.status === 401 || upstream.status === 403) {
      throw new Error("Cloudflare rejected the token. Check its Workers AI permissions.");
    }
    if (upstream.status === 404) {
      throw new Error(`Cloudflare image generation failed (HTTP 404${apiMessage ? `: ${apiMessage}` : ""}). The Workers AI model or account was not found — verify CLOUDFLARE_ACCOUNT_ID and that the token can use Workers AI, or use stock media instead.`);
    }
    throw new Error(`Cloudflare image generation failed (HTTP ${upstream.status}${apiMessage ? `: ${apiMessage}` : ""}).`);
  }

  const type = upstream.headers.get("content-type") || "";
  let buffer: Buffer;
  if (type.includes("application/json")) {
    const data = (await upstream.json()) as { result?: unknown };
    const encoded =
      typeof data.result === "string"
        ? data.result
        : typeof (data.result as { image?: unknown } | undefined)?.image === "string"
          ? (data.result as { image: string }).image
          : "";
    if (!encoded) throw new Error("Cloudflare returned an unexpected image response.");
    const base64 = encoded.replace(/^data:image\/png;base64,/, "");
    buffer = Buffer.from(base64, "base64");
  } else {
    buffer = Buffer.from(await upstream.arrayBuffer());
  }

  if (!buffer.byteLength || buffer.byteLength > 12 * 1024 * 1024) {
    throw new Error("The generated image was empty or exceeded the 12 MB response limit.");
  }

  await writeBufferCache("ai-image", cacheKeyValue, buffer);
  const imageId = await saveGeneratedImage(buffer);
  return { buffer, imageId };
}
