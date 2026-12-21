export type MediaKind = "image" | "video";

export type MediaAsset = {
  id: string;
  provider: "Pexels" | "Pixabay" | "Wikimedia Commons" | "Openverse" | "Unsplash";
  kind: MediaKind;
  title: string;
  thumbnailUrl: string;
  mediaUrl: string;
  sourceUrl: string;
  author?: string;
  license?: string;
  licenseUrl?: string;
  width?: number;
  height?: number;
  duration?: number;
  authorUrl?: string;
  downloadLocation?: string;
};

export type MediaSearchPayload = {
  results: MediaAsset[];
  providers: Record<string, string>;
  cachedForSeconds: number;
};

type SearchCache = { expiresAt: number; payload: MediaSearchPayload };
const cache = new Map<string, SearchCache>();
const DAY = 24 * 60 * 60 * 1000;

export const RENDERABLE_MEDIA_HOSTS = [
  "images.unsplash.com",
  "plus.unsplash.com",
  "images.pexels.com",
  "videos.pexels.com",
  "cdn.pixabay.com",
  "upload.wikimedia.org",
  "thumb.wikimedia.org",
  // Openverse serves CC images from source CDNs; Flickr is by far the most
  // common origin host in search results. Allowlisting these exact hosts
  // (still https-only, no credentials/ports) lets verified Openverse assets
  // render instead of being silently dropped by every gate.
  "live.staticflickr.com",
  "farm.staticflickr.com",
  "staticflickr.com"
];

export function isRenderableMediaUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      RENDERABLE_MEDIA_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith("." + host))
    );
  } catch {
    return false;
  }
}

async function getJson(url: string, headers?: HeadersInit) {
  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(6_000),
    cache: "no-store"
  });
  if (!response.ok) throw new Error(`Provider returned ${response.status}`);
  return response.json();
}

async function searchPexels(query: string): Promise<MediaAsset[]> {
  const key = process.env.PEXELS_API_KEY;
  if (!key) return [];
  const headers = { Authorization: key };
  const [photos, videos] = await Promise.all([
    getJson(`https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=8&orientation=landscape`, headers),
    getJson(`https://api.pexels.com/v1/videos/search?query=${encodeURIComponent(query)}&per_page=8&orientation=landscape`, headers)
  ]);
  const photoAssets: MediaAsset[] = (photos.photos || []).map((photo: any) => ({
    id: `pexels-photo-${photo.id}`, provider: "Pexels" as const, kind: "image" as const,
    title: photo.alt || "Pexels photo", thumbnailUrl: photo.src?.medium || photo.src?.small || photo.src?.large,
    mediaUrl: photo.src?.large2x || photo.src?.large || photo.src?.original,
    sourceUrl: photo.url, author: photo.photographer, license: "Pexels License",
    width: photo.width, height: photo.height
  })).filter((item: MediaAsset) => item.thumbnailUrl && item.mediaUrl && item.sourceUrl);
  const videoAssets: MediaAsset[] = (videos.videos || []).map((video: any) => {
    const files = (video.video_files || []).filter((file: any) => file.file_type === "video/mp4");
    const chosen = files.sort((a: any, b: any) => (b.width || 0) - (a.width || 0))[0];
    return {
      id: `pexels-video-${video.id}`, provider: "Pexels" as const, kind: "video" as const,
      title: "Pexels video", thumbnailUrl: video.image, mediaUrl: chosen?.link,
      sourceUrl: video.url, author: video.user?.name, license: "Pexels License",
      width: chosen?.width, height: chosen?.height, duration: video.duration
    };
  }).filter((item: MediaAsset) => item.thumbnailUrl && item.mediaUrl && item.sourceUrl);
  return [...photoAssets, ...videoAssets];
}

async function searchPixabay(query: string): Promise<MediaAsset[]> {
  const key = process.env.PIXABAY_API_KEY;
  if (!key) return [];
  const [photos, videos] = await Promise.all([
    getJson(`https://pixabay.com/api/?key=${encodeURIComponent(key)}&q=${encodeURIComponent(query)}&image_type=all&orientation=horizontal&per_page=8&safesearch=true`),
    getJson(`https://pixabay.com/api/videos/?key=${encodeURIComponent(key)}&q=${encodeURIComponent(query)}&per_page=8&safesearch=true`)
  ]);
  const photoAssets: MediaAsset[] = (photos.hits || []).map((photo: any) => ({
    id: `pixabay-photo-${photo.id}`, provider: "Pixabay" as const, kind: "image" as const,
    title: photo.tags || "Pixabay photo", thumbnailUrl: photo.previewURL || photo.webformatURL,
    mediaUrl: photo.largeImageURL || photo.webformatURL, sourceUrl: photo.pageURL,
    author: photo.user, license: "Pixabay Content License",
    width: photo.imageWidth, height: photo.imageHeight
  })).filter((item: MediaAsset) => item.thumbnailUrl && item.mediaUrl && item.sourceUrl);
  const videoAssets: MediaAsset[] = (videos.hits || []).map((video: any) => {
    const file = video.videos?.large || video.videos?.medium || video.videos?.small;
    return {
      id: `pixabay-video-${video.id}`, provider: "Pixabay" as const, kind: "video" as const,
      title: video.tags || "Pixabay video", thumbnailUrl: file?.thumbnail || file?.picture,
      mediaUrl: file?.url, sourceUrl: video.pageURL, author: video.user,
      license: "Pixabay Content License", width: file?.width, height: file?.height,
      duration: video.duration
    };
  }).filter((item: MediaAsset) => item.thumbnailUrl && item.mediaUrl && item.sourceUrl);
  return [...photoAssets, ...videoAssets];
}

async function searchCommons(query: string): Promise<MediaAsset[]> {
  const params = new URLSearchParams({
    action: "query", generator: "search", gsrsearch: query, gsrnamespace: "6",
    gsrlimit: "16", prop: "imageinfo", iiprop: "url|mime|extmetadata|size",
    iiurlwidth: "1600", format: "json", origin: "*"
  });
  const data = await getJson(`https://commons.wikimedia.org/w/api.php?${params.toString()}`, {
    "User-Agent": "LectureVideoStudio/1.0 (educational media search)"
  });
  // Commons sometimes answers HTTP 200 with an error payload (search busy);
  // surface it as a failure instead of a fake-empty "connected" result set.
  if (data?.error) {
    throw new Error(`Provider returned 503 (${String((data.error as any).code || "commons-error")})`);
  }
  const pages = (Object.values(data.query?.pages || {}) as any[]).filter((page: any) => {
    const mime = String(page.imageinfo?.[0]?.mime || "");
    return mime.startsWith("image/") || mime.startsWith("video/");
  });
  return pages.map((page: any) => {
    const info = page.imageinfo?.[0];
    const metadata = info?.extmetadata || {};
    const mime = String(info?.mime || "");
    const kind: MediaKind = mime.startsWith("video/") ? "video" : "image";
    const clean = (value: any) => String(value?.value || "").replace(/<[^>]*>/g, "").trim();
    // Prefer the 1600px thumbnail for still images: originals are often
    // 10-40MB camera files that stall search previews and Remotion renders.
    const originalUrl = info?.url;
    const scaledUrl = info?.thumburl || originalUrl;
    const thumbUrl = scaledUrl ? String(scaledUrl).replace(/\/1600px-/, "/640px-") : undefined;
    return {
      id: `commons-${page.pageid}`, provider: "Wikimedia Commons" as const, kind,
      title: String(page.title || "Wikimedia Commons file").replace(/^File:/, ""),
      thumbnailUrl: thumbUrl || scaledUrl, mediaUrl: kind === "video" ? originalUrl : scaledUrl,
      sourceUrl: info?.descriptionurl, author: clean(metadata.Artist),
      license: clean(metadata.LicenseShortName) || "Check file page",
      licenseUrl: metadata.LicenseUrl?.value || undefined,
      width: info?.width, height: info?.height
    };
  }).filter((item: MediaAsset) => item.thumbnailUrl && item.mediaUrl && item.sourceUrl);
}

async function searchOpenverse(query: string): Promise<MediaAsset[]> {
  const params = new URLSearchParams({ q: query, page_size: "12", mature: "false" });
  const data = await getJson("https://api.openverse.org/v1/images/?" + params.toString(), {
    "User-Agent": "LectureVideoStudio/1.1 (educational media search)"
  });
  return (data.results || []).map((item: any) => ({
    id: "openverse-" + item.id, provider: "Openverse" as const, kind: "image" as const,
    title: String(item.title || "Openverse image").replace(/<[^>]*>/g, ""),
    thumbnailUrl: item.thumbnail || item.url, mediaUrl: item.url,
    sourceUrl: item.foreign_landing_url || item.detail_url,
    author: item.creator, license: item.license ? String(item.license).toUpperCase() : "Check source license",
    licenseUrl: item.license_url, width: item.width, height: item.height
  })).filter((item: MediaAsset) => item.thumbnailUrl && item.mediaUrl && item.sourceUrl);
}

async function searchUnsplash(query: string): Promise<MediaAsset[]> {
  const key = process.env.UNSPLASH_ACCESS_KEY;
  if (!key) return [];
  const data = await getJson("https://api.unsplash.com/search/photos?query=" + encodeURIComponent(query) + "&per_page=10&orientation=landscape&content_filter=high", {
    Authorization: "Client-ID " + key, "Accept-Version": "v1"
  });
  return (data.results || []).map((item: any) => ({
    id: "unsplash-" + item.id, provider: "Unsplash" as const, kind: "image" as const,
    title: item.alt_description || item.description || "Unsplash photo",
    thumbnailUrl: item.urls?.small || item.urls?.thumb,
    mediaUrl: item.urls?.regular || item.urls?.full, sourceUrl: item.links?.html,
    author: item.user?.name,
    authorUrl: item.user?.links?.html ? item.user.links.html + "?utm_source=lecture_studio&utm_medium=referral" : undefined,
    downloadLocation: item.links?.download_location,
    license: "Unsplash License", licenseUrl: "https://unsplash.com/license", width: item.width, height: item.height
  })).filter((item: MediaAsset) => item.thumbnailUrl && item.mediaUrl && item.sourceUrl);
}

export type MusicAsset = {
  id: string;
  provider: "Openverse";
  title: string;
  mediaUrl: string;
  sourceUrl: string;
  creator?: string;
  license?: string;
  licenseUrl?: string;
  durationSec?: number;
};

const musicCache = new Map<string, { expiresAt: number; results: MusicAsset[] }>();

// Free background music from Openverse Audio (CC-licensed, no key needed),
// with license/creator attribution for the export credit line.
export async function searchFreeMusic(rawQuery: string): Promise<{ results: MusicAsset[]; cachedForSeconds: number }> {
  const query = rawQuery.replace(/\s+/g, " ").trim().slice(0, 100);
  if (query.length < 2) throw new Error("Enter at least two characters to search.");
  const cacheKey = `music:${query.toLocaleLowerCase()}`;
  const cached = musicCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return { results: cached.results, cachedForSeconds: 86400 };
  const payload: any = await getJson(`https://api.openverse.org/v1/audio/?q=${encodeURIComponent(query)}&page_size=12`);
  const results: MusicAsset[] = (Array.isArray(payload?.results) ? payload.results : [])
    .map((item: any): MusicAsset | null => {
      const mediaUrl = typeof item?.url === "string" ? item.url : "";
      if (!/^https:\/\//i.test(mediaUrl)) return null;
      return {
        id: String(item?.id || mediaUrl),
        provider: "Openverse",
        title: typeof item?.title === "string" && item.title.trim() ? item.title.trim() : "Untitled track",
        mediaUrl,
        sourceUrl: typeof item?.foreign_landing_url === "string" ? item.foreign_landing_url : mediaUrl,
        creator: typeof item?.creator === "string" ? item.creator : undefined,
        license: [item?.license, item?.license_version].filter(Boolean).join(" ").trim() || undefined,
        licenseUrl: typeof item?.license_url === "string" ? item.license_url : undefined,
        durationSec: typeof item?.duration === "number" && item.duration > 0 ? item.duration : undefined
      };
    })
    .filter((item: MusicAsset | null): item is MusicAsset => Boolean(item));
  if (results.length) musicCache.set(cacheKey, { expiresAt: Date.now() + DAY, results });
  return { results, cachedForSeconds: 86400 };
}

export async function searchFreeMedia(rawQuery: string): Promise<MediaSearchPayload> {
  const query = rawQuery.replace(/\s+/g, " ").trim().slice(0, 100);
  if (query.length < 2) {
    throw new Error("Enter at least two characters to search.");
  }

  const cacheKey = query.toLocaleLowerCase();
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.payload;
  }

  const providers: Record<string, string> = {};
  const [pexels, pixabay, commons, openverse, unsplash] = await Promise.allSettled([
    searchPexels(query), searchPixabay(query), searchCommons(query), searchOpenverse(query), searchUnsplash(query)
  ]);

  const providerLists: Array<{ name: string; settled: PromiseSettledResult<MediaAsset[]>; configured: boolean; hint: string }> = [
    { name: "Pexels", settled: pexels, configured: Boolean(process.env.PEXELS_API_KEY), hint: "Add PEXELS_API_KEY to enable" },
    { name: "Pixabay", settled: pixabay, configured: Boolean(process.env.PIXABAY_API_KEY), hint: "Add PIXABAY_API_KEY to enable" },
    { name: "Wikimedia Commons", settled: commons, configured: true, hint: "" },
    { name: "Openverse", settled: openverse, configured: true, hint: "" },
    { name: "Unsplash", settled: unsplash, configured: Boolean(process.env.UNSPLASH_ACCESS_KEY), hint: "Add UNSPLASH_ACCESS_KEY to enable" }
  ];

  for (const { name, settled } of providerLists) {
    if (settled.status === "rejected") console.warn(`Media provider ${name} search failed:`, settled.reason instanceof Error ? settled.reason.message : settled.reason);
  }

  for (const { name, settled, configured, hint } of providerLists) {
    if (settled.status === "fulfilled") {
      const count = settled.value.length;
      if (!configured) {
        providers[name] = hint;
      } else if (name === "Openverse") {
        providers[name] = count > 0 ? `Free · no API key · ${count}` : "Free · no API key · 0 results";
      } else {
        providers[name] = count > 0 ? `connected · ${count}` : "connected · 0 results";
      }
    } else {
      // Surface the upstream status class (401/403/429/5xx/timeout) so a
      // present-but-rejected key is distinguishable from a missing one.
      const reason = settled.reason instanceof Error ? settled.reason.message : String(settled.reason ?? "");
      const statusMatch = /returned (\d{3})/.exec(reason);
      providers[name] = configured
        ? `Temporarily unavailable${statusMatch ? ` (${statusMatch[1]})` : ""}`
        : "Temporarily unavailable";
    }
  }

  // Round-robin interleave so no provider (e.g. Unsplash, last in the list)
  // is starved by slice(0, 60) when earlier providers return full sets.
  const queues = providerLists
    .filter((entry) => entry.settled.status === "fulfilled")
    .map((entry) => [...(entry.settled as PromiseFulfilledResult<MediaAsset[]>).value]);
  const results: MediaAsset[] = [];
  while (results.length < 60 && queues.some((queue) => queue.length > 0)) {
    for (const queue of queues) {
      const asset = queue.shift();
      if (asset) results.push(asset);
      if (results.length >= 60) break;
    }
  }

  const payload: MediaSearchPayload = { results, providers, cachedForSeconds: 86400 };
  // Cache only fully-healthy payloads: a rejected provider must not freeze
  // its failure (or hide a newly-added key) for 24h on a warm instance.
  const allFulfilled = providerLists.every((entry) => entry.settled.status === "fulfilled");
  if (results.length && allFulfilled) cache.set(cacheKey, { expiresAt: Date.now() + DAY, payload });
  return payload;
}
