import { withSupabase } from "npm:@supabase/server";
import { mediaOrientation, pixabayOrientation, selectMediaRendition } from "./media-query.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders });

const MODEL = "@cf/black-forest-labs/flux-1-schnell";
const MAX_PROMPT = 1800;

const handler = withSupabase({ auth: "user" }, async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  let body: { prompt?: unknown; aspectRatio?: unknown; steps?: unknown; action?: unknown; query?: unknown; kind?: unknown; providers?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Request body must be valid JSON." }, 400);
  }

  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  if (body.action !== "search" && prompt.length < 8) return json({ error: "Describe the image in at least 8 characters." }, 400);
  if (body.action !== "search" && prompt.length > MAX_PROMPT) return json({ error: "The image prompt is too long." }, 413);

  if (body.action === "search") {
    const query = typeof body.query === "string" ? body.query.trim().slice(0, 180) : "";
    const kind = body.kind === "video" ? "video" : "image";
    const aspectRatio = body.aspectRatio === "9:16" || body.aspectRatio === "1:1" ? body.aspectRatio : "16:9";
    const orientation = mediaOrientation(aspectRatio);
    const requested = Array.isArray(body.providers) ? body.providers.filter((item): item is string => typeof item === "string") : ["pexels", "pixabay", "unsplash"];
    if (query.length < 2) return json({ error: "Enter at least two characters to search." }, 400);
    const providers = ["pexels", "pixabay", "unsplash"].filter((name) => requested.includes(name));
    const results: Record<string, unknown>[] = [];
    const unavailable: string[] = [];
    await Promise.all(providers.map(async (provider) => {
      try {
        if (provider === "pexels") {
          const key = Deno.env.get("PEXELS_API_KEY");
          if (!key) { unavailable.push("Pexels is not configured"); return; }
          const endpoint = kind === "video" ? "https://api.pexels.com/videos/search" : "https://api.pexels.com/v1/search";
          const params = new URLSearchParams({ query, per_page: "12", orientation });
          const response = await fetch(endpoint + "?" + params, { headers: { Authorization: key }, signal: AbortSignal.timeout(12_000) });
          if (!response.ok) throw new Error("Pexels " + response.status);
          const data = await response.json();
          for (const item of (kind === "video" ? data.videos ?? [] : data.photos ?? [])) {
            const file = kind === "video" ? selectMediaRendition(item.video_files ?? [], aspectRatio) : null;
            const url = kind === "video" ? file?.link : item.src?.large2x ?? item.src?.large ?? item.src?.original;
            const thumbnail = kind === "video" ? item.image : item.src?.medium ?? item.src?.small;
            if (url && thumbnail) results.push({ id: "pexels-" + item.id, provider: "Pexels", kind, title: kind === "video" ? "Pexels video " + item.id : "Pexels photo " + item.id, url, thumbnail, sourceUrl: item.url ?? "https://www.pexels.com", creator: item.user?.name ?? "Pexels contributor", license: "Pexels License", width: kind === "video" ? file?.width : item.width, height: kind === "video" ? file?.height : item.height, duration: item.duration ?? null });
          }
        } else if (provider === "pixabay") {
          const key = Deno.env.get("PIXABAY_API_KEY");
          if (!key) { unavailable.push("Pixabay is not configured"); return; }
          const endpoint = kind === "video" ? "https://pixabay.com/api/videos/" : "https://pixabay.com/api/";
          const params = new URLSearchParams({ key, q: query, per_page: "12", safesearch: "true", orientation: pixabayOrientation(aspectRatio) });
          if (kind === "image") params.set("image_type", "photo");
          const response = await fetch(endpoint + "?" + params, { signal: AbortSignal.timeout(12_000) });
          if (!response.ok) throw new Error("Pixabay " + response.status);
          const data = await response.json();
          for (const item of data.hits ?? []) {
            const video = kind === "video" ? selectMediaRendition(Object.values(item.videos ?? {}) as { width?: number; height?: number; url?: string }[], aspectRatio) : null;
            const url = kind === "video" ? video?.url : item.largeImageURL ?? item.webformatURL;
            const thumbnail = kind === "video" ? item.videos?.tiny?.url ?? item.userImageURL : item.previewURL ?? item.webformatURL;
            if (url && thumbnail) results.push({ id: "pixabay-" + item.id, provider: "Pixabay", kind, title: item.tags ?? "Pixabay media", url, thumbnail, sourceUrl: item.pageURL ?? "https://pixabay.com", creator: item.user ?? "Pixabay contributor", license: "Pixabay Content License", width: video?.width ?? item.imageWidth, height: video?.height ?? item.imageHeight, duration: item.duration ?? null });
          }
        } else if (provider === "unsplash" && kind === "video") {
          unavailable.push("Unsplash supports images only");
        } else if (provider === "unsplash" && kind === "image") {
          const key = Deno.env.get("UNSPLASH_ACCESS_KEY");
          if (!key) { unavailable.push("Unsplash is not configured"); return; }
          const params = new URLSearchParams({ query, per_page: "12", orientation: orientation === "square" ? "squarish" : orientation });
          const response = await fetch("https://api.unsplash.com/search/photos?" + params, { headers: { Authorization: "Client-ID " + key, "Accept-Version": "v1" }, signal: AbortSignal.timeout(12_000) });
          if (!response.ok) throw new Error("Unsplash " + response.status);
          const data = await response.json();
          for (const item of data.results ?? []) {
            const url = item.urls?.regular ?? item.urls?.full;
            const thumbnail = item.urls?.small ?? item.urls?.thumb;
            if (url && thumbnail) results.push({ id: "unsplash-" + item.id, provider: "Unsplash", kind, title: item.alt_description ?? item.description ?? "Unsplash photo", url, thumbnail, sourceUrl: item.links?.html ?? "https://unsplash.com", creator: item.user?.name ?? "Unsplash contributor", license: "Unsplash License", width: item.width, height: item.height, duration: null });
          }
        }
      } catch (error) { console.error(provider + " media search failed:", error); unavailable.push(provider + " search failed"); }
    }));
    if (!providers.length) return json({ error: "Select at least one supported media source." }, 400);
    if (!results.length && unavailable.length >= providers.length) return json({ error: "No media providers are configured or reachable. Add PEXELS_API_KEY, PIXABAY_API_KEY and/or UNSPLASH_ACCESS_KEY to Supabase Edge Function secrets.", unavailable }, 503);
    // Preserve provider relevance order; the editor ranks results without discarding search relevance.
    return json({ ok: true, query, kind, results: results.slice(0, 30), unavailable });
  }
  const accountId = Deno.env.get("CLOUDFLARE_ACCOUNT_ID");
  const apiToken = Deno.env.get("CLOUDFLARE_API_TOKEN");
  if (!accountId || !apiToken) {
    return json({
      error: "Cloudflare image generation is not configured. Add CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN to Supabase Edge Function secrets.",
      code: "PROVIDER_NOT_CONFIGURED",
    }, 503);
  }

  const steps = typeof body.steps === "number" ? Math.min(8, Math.max(4, Math.round(body.steps))) : 4;
  const ratio = body.aspectRatio === "9:16" ? "9:16" : body.aspectRatio === "1:1" ? "1:1" : "16:9";
  const ratioHint = ratio === "9:16" ? "Compose as a vertical portrait image." : ratio === "1:1" ? "Compose as a square image." : "Compose as a wide 16:9 landscape image.";

  let response: Response;
  try {
    response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${MODEL}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ prompt: `${prompt} ${ratioHint}`, steps }),
    });
  } catch {
    return json({ error: "Could not reach Cloudflare Workers AI. Try again later." }, 502);
  }

  if (!response.ok) {
    const detail = await response.text();
    console.error("Cloudflare image generation failed:", response.status, detail.slice(0, 1000));
    return json({
      error: response.status === 401 || response.status === 403
        ? "Cloudflare rejected the API token. Check its account and Workers AI permissions."
        : response.status === 429
          ? "Cloudflare image generation rate limit reached. Try again later."
          : "Cloudflare could not generate this image. Check model availability and account quota.",
    }, response.status === 429 ? 429 : 502);
  }

  let result: { result?: { image?: string }; success?: boolean; errors?: unknown[] };
  try {
    result = await response.json();
  } catch {
    return json({ error: "Cloudflare returned an unreadable image response." }, 502);
  }

  const imageBase64 = result?.result?.image;
  if (!result?.success || typeof imageBase64 !== "string" || !imageBase64.length) {
    console.error("Cloudflare image response did not include an image.");
    return json({ error: "The image provider returned no image data." }, 502);
  }

  return json({
    ok: true,
    provider: "cloudflare-workers-ai",
    model: MODEL,
    mimeType: "image/jpeg",
    imageBase64,
  });
});

Deno.serve((req: Request) =>
  req.method === "OPTIONS"
    ? new Response("ok", { headers: corsHeaders })
    : handler(req)
);
