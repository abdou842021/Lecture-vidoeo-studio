import { NextRequest, NextResponse } from "next/server";
import type { VideoScene } from "@/video-engine/remotion/types";
import { inspectEducationalVideo } from "@/lib/video-quality";
import { normalizeSceneLayers } from "@/lib/scene-layer-editor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const THEMES = ["clear-light", "calm-blue", "high-contrast", "dark-lecture"] as const;
const BACKGROUNDS = ["navy", "blue", "light", "dark"] as const;
const VISUAL_KINDS = ["title", "concept", "process", "quote", "data"] as const;
const LAYOUTS = ["hero-title", "split-media", "fullscreen-cinematic", "diagram-visual", "quote-spotlight", "recap-checklist"] as const;
const DIAGRAM_TYPES = ["flowchart", "comparison", "timeline", "cards"] as const;
const CUE_KINDS = ["show-title", "show-bullet", "highlight-node", "show-caption"] as const;
const GRAMMAR_STAGES = ["title", "usage", "formula", "affirmative", "negative", "question", "spelling", "keywords", "practice"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function normalizeDiagram(value: unknown): VideoScene["diagram"] {
  if (!isRecord(value) || !Array.isArray(value.nodes) || !Array.isArray(value.edges)) return undefined;
  return {
    nodes: value.nodes.slice(0, 12).map((raw) => {
      const node = isRecord(raw) ? raw : {};
      return {
        id: typeof node.id === "string" ? node.id.slice(0, 40) : "",
        label: typeof node.label === "string" ? node.label.slice(0, 160) : "",
        ...(Number.isFinite(node.x) ? { x: Number(node.x) } : {}),
        ...(Number.isFinite(node.y) ? { y: Number(node.y) } : {}),
      };
    }),
    edges: value.edges.slice(0, 16).map((raw) => {
      const edge = isRecord(raw) ? raw : {};
      return {
        from: typeof edge.from === "string" ? edge.from.slice(0, 40) : "",
        to: typeof edge.to === "string" ? edge.to.slice(0, 40) : "",
        ...(typeof edge.label === "string" ? { label: edge.label.slice(0, 120) } : {}),
      };
    }),
  };
}

function normalizeCues(value: unknown): VideoScene["cues"] {
  if (!Array.isArray(value)) return undefined;
  return value.slice(0, 100).map((raw) => {
    const cue = isRecord(raw) ? raw : {};
    return {
      atMs: Number(cue.atMs),
      kind: CUE_KINDS.includes(cue.kind as typeof CUE_KINDS[number]) ? cue.kind as NonNullable<VideoScene["cues"]>[number]["kind"] : "show-caption",
      ...(typeof cue.target === "string" ? { target: cue.target.slice(0, 80) } : {}),
      ...(typeof cue.text === "string" ? { text: cue.text.slice(0, 300) } : {}),
    };
  });
}

function normalizeGrammarVisual(value: unknown): VideoScene["grammarVisual"] {
  if (!isRecord(value) || !GRAMMAR_STAGES.includes(value.stage as typeof GRAMMAR_STAGES[number])) return undefined;
  const answer = isRecord(value.answer) ? value.answer : undefined;
  return {
    stage: value.stage as NonNullable<VideoScene["grammarVisual"]>["stage"],
    translations: Array.isArray(value.translations) ? value.translations.slice(0, 12).map((item) => String(item).slice(0, 300)) : [],
    ...(answer ? {
      answer: {
        english: typeof answer.english === "string" ? answer.english.slice(0, 500) : "",
        arabic: typeof answer.arabic === "string" ? answer.arabic.slice(0, 500) : "",
        revealAtMs: Number(answer.revealAtMs),
      },
    } : {}),
  };
}

export async function POST(request: NextRequest) {
  try {
    const body: unknown = await request.json();
    if (!isRecord(body) || !Array.isArray(body.scenes)) {
      return NextResponse.json({ error: "Provide a scenes array for quality review." }, { status: 400 });
    }
    const rawScenes = body.scenes;
    if (rawScenes.length < 1 || rawScenes.length > 120) {
      return NextResponse.json({ error: "Quality review accepts between 1 and 120 scenes." }, { status: 400 });
    }
    const scenes: VideoScene[] = rawScenes.map((raw, index) => {
      if (!isRecord(raw)) throw new Error(`Scene ${index + 1} is not a valid object.`);
      const item = raw;
      if (typeof item.id !== "string" || typeof item.title !== "string" || !Array.isArray(item.bullets)) {
        throw new Error(`Scene ${index + 1} is missing its ID, title, or bullet list.`);
      }
      return {
        id: item.id,
        title: item.title.slice(0, 240),
        subtitle: typeof item.subtitle === "string" ? item.subtitle.slice(0, 500) : undefined,
        bullets: item.bullets.slice(0, 20).map((value) => String(value).slice(0, 500)),
        narration: typeof item.narration === "string" ? item.narration.slice(0, 12000) : undefined,
        durationInFrames: Number(item.durationInFrames),
        visualKind: VISUAL_KINDS.includes(item.visualKind as typeof VISUAL_KINDS[number]) ? item.visualKind as VideoScene["visualKind"] : "concept",
        layout: LAYOUTS.includes(item.layout as typeof LAYOUTS[number]) ? item.layout as VideoScene["layout"] : undefined,
        diagramType: DIAGRAM_TYPES.includes(item.diagramType as typeof DIAGRAM_TYPES[number]) ? item.diagramType as VideoScene["diagramType"] : undefined,
        diagram: normalizeDiagram(item.diagram),
        cues: normalizeCues(item.cues),
        grammarVisual: normalizeGrammarVisual(item.grammarVisual),
        background: BACKGROUNDS.includes(item.background as typeof BACKGROUNDS[number]) ? item.background as VideoScene["background"] : undefined,
        themeId: THEMES.includes(item.themeId as typeof THEMES[number]) ? item.themeId as VideoScene["themeId"] : undefined,
        accent: typeof item.accent === "string" && /^#[0-9a-f]{6}$/i.test(item.accent) ? item.accent : undefined,
        mediaSrc: typeof item.mediaSrc === "string" ? item.mediaSrc.slice(0, 4096) : undefined,
        layers: normalizeSceneLayers(item.layers),
        captions: Array.isArray(item.captions) ? item.captions.slice(0, 200).map((rawCue) => {
          const cue = isRecord(rawCue) ? rawCue : {};
          return {
            startMs: Number(cue.startMs),
            endMs: Number(cue.endMs),
            text: typeof cue.text === "string" ? cue.text.slice(0, 500) : "",
          };
        }) : undefined,
      };
    });
    return NextResponse.json({ report: inspectEducationalVideo(scenes) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Quality review failed." }, { status: 400 });
  }
}
