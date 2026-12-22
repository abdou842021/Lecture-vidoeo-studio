// Saliency focal point for smart cropping (OpenShorts/CapCut auto-reframe
// essence, without a vision model): the gradient-energy centroid of a
// downscaled grayscale copy of the image. Busy/subject areas pull the
// centroid toward themselves, so a cover-crop anchored there keeps the
// subject instead of cropping blind-center. Pure + deterministic; any
// fetch/decode failure returns null and callers keep the 50/50 default.

export function focalPointFromGrid(
  grid: ArrayLike<number>,
  width: number,
  height: number
): { x: number; y: number } {
  if (!width || !height || !grid || grid.length < width * height) return { x: 50, y: 50 };
  const at = (x: number, y: number) => grid[y * width + x] ?? 0;
  let sumW = 0;
  let sumX = 0;
  let sumY = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const gx = Math.abs(at(Math.min(width - 1, x + 1), y) - at(Math.max(0, x - 1), y));
      const gy = Math.abs(at(x, Math.min(height - 1, y + 1)) - at(x, Math.max(0, y - 1)));
      const w = gx + gy;
      if (!w) continue;
      sumW += w;
      sumX += w * (((x + 0.5) / width) * 100);
      sumY += w * (((y + 0.5) / height) * 100);
    }
  }
  if (sumW <= 0) return { x: 50, y: 50 };
  return { x: sumX / sumW, y: sumY / sumW };
}

export async function imageFocusFromUrl(
  url: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ x: number; y: number } | null> {
  try {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length) return null;
    const sharp = (await import("sharp")).default;
    const { data, info } = await sharp(buf)
      .resize(64, 64, { fit: "fill" })
      .grayscale()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const p = focalPointFromGrid(data, info.width, info.height);
    const clamp = (v: number) => Math.min(85, Math.max(15, Math.round(v)));
    return { x: clamp(p.x), y: clamp(p.y) };
  } catch {
    return null;
  }
}
