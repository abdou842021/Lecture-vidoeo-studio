const EN_STOP = new Set("about above after again against all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers herself him himself his how i if in into is it its itself just me more most my myself no nor not of off on once only or other our ours ourselves out over own same she should so some such than that the their theirs themselves then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours".split(" "));
const AR_STOP = new Set("هذا هذه ذلك تلك هنا هناك هو هي هم هن نحن انا أنت انتم التي الذي الذين اللاتي على الى في من عن مع ثم او و لا لم لن قد كان كانت يكون تكون كما كل بعض عند بعد قبل بين ضمن حيث كيف ما ماذا".split(" "));

function normalise(value: string): string {
  return value.toLocaleLowerCase().normalize("NFKD").replace(/[\u0300-\u036f\u064b-\u065f\u0670]/g, "").replace(/ـ/g, "");
}

export function mediaSearchTerms(value: string): string[] {
  return [...new Set(normalise(value).split(/[^\p{L}\p{N}]+/u).filter(term => term.length > 2 && !EN_STOP.has(term) && !AR_STOP.has(term)))];
}

export function buildSceneSearchQuery(title: string, script: string, visual: string): string {
  const primary = [visual.trim().replace(/\s+/g, " "), title.trim().replace(/\s+/g, " ")].filter(Boolean);
  const used = new Set(primary.flatMap(mediaSearchTerms));
  const supporting = mediaSearchTerms(script).filter(term => !used.has(term)).slice(0, 5);
  return [...primary, supporting.join(" ")].filter(Boolean).join(" · ").slice(0, 180);
}

export type MediaAspectRatio = "16:9" | "9:16" | "1:1";

export function rankMediaForQuery<T extends { title: string; provider: string; author?: string; width?: number; height?: number }>(
  query: string,
  results: T[],
  aspectRatio: MediaAspectRatio = "16:9"
): Array<T & { matchScore: number; matchLabel: string }> {
  const queryTerms = mediaSearchTerms(query);
  const targetRatio = aspectRatio === "9:16" ? 9 / 16 : aspectRatio === "1:1" ? 1 : 16 / 9;
  return results.map((item, index) => {
    const searchable = mediaSearchTerms(item.title + " " + (item.author || "") + " " + item.provider);
    const matched = queryTerms.filter(term => searchable.some(candidate => candidate.includes(term) || term.includes(candidate)));
    const coverage = queryTerms.length ? matched.length / queryTerms.length : 0;
    const pixels = Math.min(1, ((item.width || 0) * (item.height || 0)) / 4_000_000);
    const actualRatio = item.width && item.height ? item.width / item.height : null;
    const aspectFit = actualRatio ? Math.max(0, 1 - Math.abs(Math.log(actualRatio / targetRatio)) / Math.log(3)) : 0.5;
    const sourceOrder = results.length > 1 ? 1 - index / results.length : 1;
    const score = Math.round(Math.min(1, coverage * 0.8 + pixels * 0.06 + aspectFit * 0.08 + sourceOrder * 0.06) * 100);
    return { ...item, matchScore: score, matchLabel: coverage >= 0.45 ? "Strong match" : coverage > 0 ? "Partial match" : "Provider order" };
  }).sort((a, b) => b.matchScore - a.matchScore);
}

export type MediaRendition = { width?: number; height?: number; url?: string; link?: string; thumbnail?: string; picture?: string };
export function selectMediaRendition<T extends MediaRendition>(renditions: readonly T[], aspectRatio: MediaAspectRatio): T | undefined {
  const candidates = renditions.filter(item => Boolean(item.url || item.link || item.thumbnail || item.picture) && Number.isFinite(item.width) && Number.isFinite(item.height) && (item.width ?? 0) > 0 && (item.height ?? 0) > 0);
  if (!candidates.length) return renditions.find(item => Boolean(item.url || item.link || item.thumbnail || item.picture));
  const target = aspectRatio === "9:16" ? { width: 720, height: 1280, ratio: 9 / 16 } : aspectRatio === "1:1" ? { width: 900, height: 900, ratio: 1 } : { width: 1280, height: 720, ratio: 16 / 9 };
  const distance = (item: T) => Math.abs((item.width! / item.height!) - target.ratio);
  const matching = candidates.filter(item => distance(item) <= 0.25);
  const pool = matching.length ? matching : candidates;
  const sufficient = pool.filter(item => item.width! >= target.width && item.height! >= target.height);
  return [...(sufficient.length ? sufficient : pool)].sort((a, b) => {
    if (!sufficient.length && !matching.length && distance(a) !== distance(b)) return distance(a) - distance(b);
    const area = a.width! * a.height! - b.width! * b.height!;
    return sufficient.length ? area : -area;
  })[0];
}
