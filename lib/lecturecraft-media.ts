const EN_STOP = new Set("about above after again against all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers herself him himself his how i if in into is it its itself just me more most my myself no nor not of off on once only or other our ours ourselves out over own same she should so some such than that the their theirs them themselves then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours".split(" "));
const AR_STOP = new Set("هذا هذه ذلك تلك هنا هناك هو هي هم هن نحن انا أنت انتم التي الذي الذين اللاتي على الى في من عن مع ثم او و لا لم لن قد كان كانت يكون تكون كما كل بعض عند بعد قبل بين ضمن حيث كيف ما ماذا".split(" "));

function normalise(value: string): string {
  return value.toLocaleLowerCase().normalize("NFKD")
    .replace(/[\\u0300-\\u036f\\u064b-\\u065f\\u0670]/g, "").replace(/ـ/g, "");
}

export function mediaSearchTerms(value: string): string[] {
  return [...new Set(normalise(value).split(/[^\\p{L}\\p{N}]+/u)
    .filter(term => term.length > 2 && !EN_STOP.has(term) && !AR_STOP.has(term)))];
}

export function buildSceneSearchQuery(title: string, script: string, visual: string): string {
  const visualText = visual.trim().replace(/\\s+/g, " ");
  const titleText = title.trim().replace(/\\s+/g, " ");
  const scriptTerms = mediaSearchTerms(script).slice(0, 6);
  const primary = [visualText, titleText].filter(Boolean);
  const used = new Set(primary.flatMap(mediaSearchTerms));
  const supporting = scriptTerms.filter(term => !used.has(term)).slice(0, 5);
  return [...primary, supporting.join(" ")].filter(Boolean).join(" · ").slice(0, 180);
}

export type RankedMedia<T extends { title: string; creator: string; provider: string; width?: number; height?: number }> =
  T & { matchScore: number; matchLabel: string };

export function rankSceneMediaResults<T extends { title: string; creator: string; provider: string; width?: number; height?: number }>(
  query: string, results: T[], targetAspectRatio: "16:9" | "9:16" | "1:1" = "16:9"
): RankedMedia<T>[] {
  const terms = mediaSearchTerms(query);
  const targetRatio = targetAspectRatio === "9:16" ? 9 / 16 : targetAspectRatio === "1:1" ? 1 : 16 / 9;
  return results.map((item, index) => {
    const searchable = mediaSearchTerms(item.title + " " + item.creator);
    const matched = terms.filter(term => searchable.some(candidate => candidate.includes(term) || term.includes(candidate)));
    const coverage = terms.length ? matched.length / terms.length : 0;
    const pixels = Math.min(1, ((item.width ?? 0) * (item.height ?? 0)) / 4_000_000);
    const ratio = item.width && item.height ? item.width / item.height : null;
    const aspectFit = ratio ? Math.max(0, 1 - Math.abs(Math.log(ratio / targetRatio)) / Math.log(3)) : 0.5;
    const sourceOrder = results.length > 1 ? 1 - index / results.length : 1;
    const score = Math.round(Math.min(1, coverage * .8 + pixels * .06 + aspectFit * .08 + sourceOrder * .06) * 100);
    return { ...item, matchScore: score, matchLabel: coverage >= .45 ? "تطابق واضح" : coverage > 0 ? "تطابق جزئي" : "ترتيب المصدر" };
  }).sort((a, b) => b.matchScore - a.matchScore);
}

export function selectBestSceneMediaResult<T extends { matchScore: number; matchLabel: string }>(
  results: T[], minimumScore = 21
): T | null {
  const best = results[0];
  return best && best.matchScore >= minimumScore && best.matchLabel !== "ترتيب المصدر" ? best : null;
}
