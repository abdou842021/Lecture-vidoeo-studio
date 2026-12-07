import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const revalidate = 0;

type MediaKind = "image" | "video";
type MediaAsset = {
  id: string;
  provider: "Pexels" | "Pixabay" | "Wikimedia Commons";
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
};

type SearchCache = { expiresAt: number; payload: ReturnType<typeof buildPayload> };
const cache = new Map<string, SearchCache>();
const requests = new Map<string, number[]>();
const DAY = 24 * 60 * 60 * 1000;

function buildPayload(results: MediaAsset[], providers: Record<string, string>) {
  return { results, providers, cachedForSeconds: 86400 };
}

function allowedRequest(ip: string) {
  const now = Date.now();
  const recent = (requests.get(ip) || []).filter((time) => now - time < 60_000);
  if (recent.length >= 30) return false;
  recent.push(now);
  requests.set(ip, recent);
  return true;
}

async function getJson(url: string, headers?: HeadersInit) {
  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(12_000),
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
    id: `pexels-photo-${photo.id}`, provider: "Pexels", kind: "image",
    title: photo.alt || "Pexels photo", thumbnailUrl: photo.src?.medium || photo.src?.small || photo.src?.large,
    mediaUrl: photo.src?.large2x || photo.src?.large || photo.src?.original,
    sourceUrl: photo.url, author: photo.photographer, license: "Pexels License",
    width: photo.width, height: photo.height
  })).filter((item: MediaAsset) => item.thumbnailUrl && item.mediaUrl && item.sourceUrl);
  const videoAssets: MediaAsset[] = (videos.videos || []).map((video: any) => {
    const files = (video.video_files || []).filter((file: any) => file.file_type === "video/mp4");
    const chosen = files.sort((a: any, b: any) => (b.width || 0) - (a.width || 0))[0];
    return {
      id: `pexels-video-${video.id}`, provider: "Pexels", kind: "video" as const,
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
    getJson(`https://pixabay.com/api/?key=${encodeURIComponent(key)}&q=${encodeURIComponent(query)}&image_type=photo&orientation=horizontal&per_page=8&safesearch=true`),
    getJson(`https://pixabay.com/api/videos/?key=${encodeURIComponent(key)}&q=${encodeURIComponent(query)}&per_page=8&safesearch=true`)
  ]);
  const photoAssets: MediaAsset[] = (photos.hits || []).map((photo: any) => ({
    id: `pixabay-photo-${photo.id}`, provider: "Pixabay", kind: "image",
    title: photo.tags || "Pixabay photo", thumbnailUrl: photo.previewURL || photo.webformatURL,
    mediaUrl: photo.largeImageURL || photo.webformatURL, sourceUrl: photo.pageURL,
    author: photo.user, license: "Pixabay Content License",
    width: photo.imageWidth, height: photo.imageHeight
  })).filter((item: MediaAsset) => item.thumbnailUrl && item.mediaUrl && item.sourceUrl);
  const videoAssets: MediaAsset[] = (videos.hits || []).map((video: any) => {
    const file = video.videos?.large || video.videos?.medium || video.videos?.small;
    return {
      id: `pixabay-video-${video.id}`, provider: "Pixabay", kind: "video" as const,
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
    gsrlimit: "16", prop: "imageinfo", iiprop: "url|mime|extmetadata",
    iiurlwidth: "640", format: "json", origin: "*"
  });
  const data = await getJson(`https://commons.wikimedia.org/w/api.php?${params.toString()}`, {
    "User-Agent": "LectureVideoStudio/1.0 (educational media search)"
  });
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
    return {
      id: `commons-${page.pageid}`, provider: "Wikimedia Commons" as const, kind,
      title: String(page.title || "Wikimedia Commons file").replace(/^File:/, ""),
      thumbnailUrl: info?.thumburl || info?.url, mediaUrl: info?.url,
      sourceUrl: info?.descriptionurl, author: clean(metadata.Artist),
      license: clean(metadata.LicenseShortName) || "Check file page",
      licenseUrl: metadata.LicenseUrl?.value || undefined,
      width: info?.width, height: info?.height
    };
  }).filter((item: MediaAsset) => item.thumbnailUrl && item.mediaUrl && item.sourceUrl);
}

export async function GET(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!allowedRequest(ip)) {
    return NextResponse.json({ error: "Too many searches. Please wait a minute and try again." }, { status: 429 });
  }

  const query = (request.nextUrl.searchParams.get("q") || "").replace(/\s+/g, " ").trim().slice(0, 100);
  if (query.length < 2) return NextResponse.json({ error: "Enter at least two characters to search." }, { status: 400 });

  const cacheKey = query.toLocaleLowerCase();
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json(cached.payload, { headers: { "Cache-Control": "private, max-age=300" } });
  }

  const providers: Record<string, string> = {};
  const [pexels, pixabay, commons] = await Promise.allSettled([
    searchPexels(query), searchPixabay(query), searchCommons(query)
  ]);
  const results: MediaAsset[] = [];
  if (pexels.status === "fulfilled") {
    results.push(...pexels.value);
    providers.Pexels = process.env.PEXELS_API_KEY ? "connected" : "Add PEXELS_API_KEY to enable";
  } else providers.Pexels = "Temporarily unavailable";
  if (pixabay.status === "fulfilled") {
    results.push(...pixabay.value);
    providers.Pixabay = process.env.PIXABAY_API_KEY ? "connected" : "Add PIXABAY_API_KEY to enable";
  } else providers.Pixabay = "Temporarily unavailable";
  if (commons.status === "fulfilled") {
    results.push(...commons.value);
    providers["Wikimedia Commons"] = "connected";
  } else providers["Wikimedia Commons"] = "Temporarily unavailable";

  const payload = buildPayload(results.slice(0, 40), providers);
  cache.set(cacheKey, { expiresAt: Date.now() + DAY, payload });
  return NextResponse.json(payload, { headers: { "Cache-Control": "private, max-age=300" } });
}
