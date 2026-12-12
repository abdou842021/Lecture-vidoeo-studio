export type AspectRatio = "16:9" | "9:16" | "1:1";

export type MediaOrientation = "landscape" | "portrait" | "square";

export function mediaOrientation(aspectRatio: AspectRatio): MediaOrientation {
  if (aspectRatio === "9:16") return "portrait";
  if (aspectRatio === "1:1") return "square";
  return "landscape";
}

export function pixabayOrientation(aspectRatio: AspectRatio): "horizontal" | "vertical" {
  return aspectRatio === "9:16" ? "vertical" : "horizontal";
}

export type MediaRendition = {
  width?: number;
  height?: number;
  link?: string;
  url?: string;
};

/** Select the smallest suitable rendition, or the largest available fallback. */
export function selectMediaRendition<T extends MediaRendition>(
  renditions: readonly T[],
  aspectRatio: AspectRatio,
): T | undefined {
  const candidates = renditions.filter((item) =>
    Boolean(item.link || item.url) &&
    Number.isFinite(item.width) && Number.isFinite(item.height) &&
    (item.width ?? 0) > 0 && (item.height ?? 0) > 0,
  );
  if (!candidates.length) return renditions.find((item) => Boolean(item.link || item.url));

  const target = aspectRatio === "9:16"
    ? { width: 720, height: 1280, ratio: 9 / 16 }
    : aspectRatio === "1:1"
      ? { width: 900, height: 900, ratio: 1 }
      : { width: 1280, height: 720, ratio: 16 / 9 };
  const ratioDistance = (item: T) => Math.abs((item.width! / item.height!) - target.ratio);
  const orientationMatches = candidates.filter((item) => ratioDistance(item) <= 0.25);
  const pool = orientationMatches.length ? orientationMatches : candidates;
  const sufficient = pool.filter((item) => item.width! >= target.width && item.height! >= target.height);
  const ranked = [...(sufficient.length ? sufficient : pool)].sort((a, b) => {
    if (!sufficient.length && !orientationMatches.length) {
      const ratioDelta = ratioDistance(a) - ratioDistance(b);
      if (ratioDelta) return ratioDelta;
    }
    const areaDelta = a.width! * a.height! - b.width! * b.height!;
    return sufficient.length ? areaDelta : -areaDelta;
  });
  return ranked[0];
}
