// Deterministic publish kit for a finished lecture video: platform-ready
// title, description with chapters, hashtags, and thumbnail text — derived
// purely from the project itself (no AI call, no invented claims). This is
// the metadata half of competitors' one-click publishing; actual uploading
// to TikTok/YouTube/Instagram needs per-platform OAuth and stays manual.

export type PublishPackInputScene = {
  title?: unknown;
  mediaQuery?: unknown;
};

export type PublishPack = {
  title: string;
  description: string;
  hashtags: string[];
  thumbnailText: string;
};

const STOPWORDS = new Set([
  "the", "and", "for", "with", "from", "into", "your", "you", "are", "this", "that",
  "how", "what", "why", "when", "one", "two", "all", "can", "was", "were", "had", "has",
  "lesson", "video", "lecture", "studio", "scene", "part", "chapter",
]);

function cleanLine(value: unknown, max: number): string {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

export function buildPublishPack(input: {
  name?: unknown;
  summary?: unknown;
  scenes?: PublishPackInputScene[];
}): PublishPack {
  const title = cleanLine(input?.name, 100) || "Lecture Video";
  const summary = cleanLine(input?.summary, 280);
  const scenes = Array.isArray(input?.scenes) ? input.scenes : [];
  const chapterTitles = scenes
    .map((s) => cleanLine(s?.title, 80))
    .filter(Boolean)
    .slice(0, 12);

  const descriptionParts: string[] = [];
  if (summary) descriptionParts.push(summary);
  if (chapterTitles.length) {
    descriptionParts.push("", "Chapters:", ...chapterTitles.map((t, i) => `${i + 1}. ${t}`));
  }
  const description = descriptionParts.join("\n").slice(0, 2000);

  const seen = new Set<string>();
  const hashtags: string[] = [];
  const sourceText = [
    title,
    summary,
    ...chapterTitles,
    ...scenes.map((s) => cleanLine(s?.mediaQuery, 80)),
  ].join(" ");
  for (const match of sourceText.toLowerCase().match(/[a-z][a-z0-9-]{2,}/g) ?? []) {
    const tag = match.replace(/-+$/g, "");
    if (tag.length < 3 || STOPWORDS.has(tag) || seen.has(tag)) continue;
    seen.add(tag);
    hashtags.push(`#${tag}`);
    if (hashtags.length >= 8) break;
  }
  if (hashtags.length < 8 && !seen.has("education")) hashtags.push("#education");
  if (hashtags.length < 8 && !seen.has("learning")) hashtags.push("#learning");

  return {
    title,
    description,
    hashtags,
    thumbnailText: title.slice(0, 42),
  };
}
