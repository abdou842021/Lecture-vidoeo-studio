import { saveGeneratedImage } from "@/lib/asset-store";
import { rankSceneMediaResults, selectBestSceneMediaResult } from "@/lib/lecturecraft-media";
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

export async function findBestStockMedia(options: {
  query: string;
  preferredKind?: "image" | "video";
  aspectRatio?: "16:9" | "9:16" | "1:1";
  usedUrls?: Set<string>;
}): Promise<MediaAsset | null> {
  const query = options.query.replace(/\s+/g, " ").trim().slice(0, 100);
  if (query.length < 2) return null;

  const preferred = options.preferredKind ?? "image";
  const aspectRatio = options.aspectRatio ?? "16:9";
  const chooseRelevant = (assets: MediaAsset[], searchQuery: string): MediaAsset | null => {
    const eligible = assets.filter(isSafeRenderableAsset).filter((asset) => !options.usedUrls?.has(asset.mediaUrl));
    const preferredAssets = eligible.some((asset) => asset.kind === preferred)
      ? eligible.filter((asset) => asset.kind === preferred)
      : eligible;
    const ranked = rankSceneMediaResults(searchQuery, preferredAssets.map((asset) => ({ ...asset, creator: asset.author ?? "" })), aspectRatio);
    const best = selectBestSceneMediaResult(ranked, 21);
    if (!best) return null;
    const { creator: _creator, matchScore: _matchScore, matchLabel: _matchLabel, ...asset } = best;
    return asset;
  };

  const payload = await searchFreeMedia(query);
  const picked = chooseRelevant(payload.results, query);
  if (picked) { options.usedUrls?.add(picked.mediaUrl); return picked; }

  // Retry a shorter query while still requiring descriptive overlap.
  const words = query.split(" ").filter((word) => word.length > 2);
  if (words.length > 2) {
    const fallbackQuery = words.slice(0, 2).join(" ");
    const retry = await searchFreeMedia(fallbackQuery);
    const fallback = chooseRelevant(retry.results, fallbackQuery);
    if (fallback) { options.usedUrls?.add(fallback.mediaUrl); return fallback; }
  }
  return null;
}
(options: {
  query: string;
  preferredKind?: "image" | "video";
  usedUrls?: Set<string>;
}): Promise<MediaAsset | null> {
  const query = options.query.replace(/\s+/g, " ").trim().slice(0, 100);
  if (query.length < 2) return null;

  const preferred = options.preferredKind ?? "image";
  const payload = await searchFreeMedia(query);
  const candidates = payload.results
    .filter((asset) => isSafeRenderableAsset(asset))
    .filter((asset) => !options.usedUrls?.has(asset.mediaUrl))
    .sort((a, b) => scoreAsset(b, preferred) - scoreAsset(a, preferred));

  if (candidates.length > 0) {
    const picked = candidates[0];
    options.usedUrls?.add(picked.mediaUrl);
    return picked;
  }

  // Fallback: try shorter 2-word query if specific query returned no renderable asset.
  const words = query.split(" ").filter((w) => w.length > 2);
  if (words.length > 2) {
    const fallbackQuery = words.slice(0, 2).join(" ");
    const retry = await searchFreeMedia(fallbackQuery);
    const retryCandidates = retry.results
      .filter((asset) => isSafeRenderableAsset(asset))
      .filter((asset) => !options.usedUrls?.has(asset.mediaUrl))
      .sort((a, b) => scoreAsset(b, preferred) - scoreAsset(a, preferred));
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
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!accountId || !token) {
    throw new Error("Cloudflare Workers AI is not configured on the server.");
  }

  const prompt = rawPrompt.trim();
  if (prompt.length < 8 || prompt.length > 1800) {
    throw new Error("Describe the visual in 8 to 1,800 characters.");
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
    throw new Error(
      upstream.status === 401 || upstream.status === 403
        ? "Cloudflare rejected the token. Check its Workers AI permissions."
        : `Cloudflare image generation failed (HTTP ${upstream.status}).`
    );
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

  const imageId = await saveGeneratedImage(buffer);
  return { buffer, imageId };
}
