import type { SceneLayout, VideoScene, VisualKind, DiagramStyle } from "@/video-engine/remotion/types";
import type { LessonThemeId } from "@/lib/lesson-themes.ts";

export type EducationalPresetId =
  | "concept"
  | "key-ideas"
  | "definition"
  | "process"
  | "comparison"
  | "cause-effect"
  | "worked-example"
  | "recap"
  | "question-reveal";

export type EducationalPreset = {
  id: EducationalPresetId;
  label: string;
  purpose: string;
  layout: SceneLayout;
  visualKind: VisualKind;
  diagramType?: DiagramStyle;
  background: NonNullable<VideoScene["background"]>;
  accent: string;
  suggestedBullets: string[];
  suggestedDurationSeconds: number;
  themeId: LessonThemeId;
  diagram?: NonNullable<VideoScene["diagram"]>;
};

export const EDUCATIONAL_PRESETS: EducationalPreset[] = [
  { id: "concept", label: "Concept introduction", purpose: "Introduce one central idea and connect it to the lesson.", layout: "hero-title", visualKind: "concept", background: "navy", accent: "#82aaff", suggestedBullets: ["Core idea", "Why it matters", "A simple example"], suggestedDurationSeconds: 18, themeId: "clear-light" },
  { id: "key-ideas", label: "Key ideas", purpose: "Organize the lesson’s most important points into a readable sequence.", layout: "recap-checklist", visualKind: "concept", background: "blue", accent: "#176b9b", suggestedBullets: ["First key idea", "Second key idea", "Third key idea"], suggestedDurationSeconds: 20, themeId: "calm-blue" },
  { id: "definition", label: "Definition", purpose: "Present a precise term, then clarify it in plain language.", layout: "quote-spotlight", visualKind: "quote", background: "light", accent: "#3159c9", suggestedBullets: ["Term", "Meaning", "Context"], suggestedDurationSeconds: 14, themeId: "high-contrast" },
  { id: "process", label: "Process / sequence", purpose: "Explain ordered stages and their relationships.", layout: "diagram-visual", visualKind: "process", diagramType: "flowchart", background: "blue", accent: "#55c7ad", suggestedBullets: ["Starting point", "Transformation", "Outcome"], suggestedDurationSeconds: 24, themeId: "calm-blue", diagram: { nodes: [{ id: "start", label: "Starting point", x: 15, y: 50 }, { id: "step", label: "Main step", x: 50, y: 50 }, { id: "outcome", label: "Outcome", x: 85, y: 50 }], edges: [{ from: "start", to: "step" }, { from: "step", to: "outcome" }] } },
  { id: "comparison", label: "Comparison", purpose: "Contrast two or more concepts using parallel visual structure.", layout: "diagram-visual", visualKind: "process", diagramType: "comparison", background: "navy", accent: "#38bdf8", suggestedBullets: ["First concept", "Second concept", "Key difference"], suggestedDurationSeconds: 22, themeId: "high-contrast", diagram: { nodes: [{ id: "first", label: "First concept", x: 25, y: 35 }, { id: "second", label: "Second concept", x: 75, y: 35 }, { id: "criteria", label: "Key differences", x: 50, y: 78 }], edges: [{ from: "first", to: "criteria" }, { from: "second", to: "criteria" }] } },
  { id: "cause-effect", label: "Cause and effect", purpose: "Make causal links explicit without confusing correlation with causation.", layout: "diagram-visual", visualKind: "process", diagramType: "flowchart", background: "dark", accent: "#f2bd68", suggestedBullets: ["Cause", "Mechanism", "Effect"], suggestedDurationSeconds: 22, themeId: "calm-blue", diagram: { nodes: [{ id: "cause", label: "Cause", x: 15, y: 50 }, { id: "mechanism", label: "Mechanism", x: 50, y: 50 }, { id: "effect", label: "Effect", x: 85, y: 50 }], edges: [{ from: "cause", to: "mechanism" }, { from: "mechanism", to: "effect" }] } },
  { id: "worked-example", label: "Worked example", purpose: "Demonstrate a method through clear, ordered steps.", layout: "diagram-visual", visualKind: "process", diagramType: "timeline", background: "light", accent: "#3159c9", suggestedBullets: ["Given information", "Method", "Result and check"], suggestedDurationSeconds: 30, themeId: "clear-light" },
  { id: "recap", label: "Lesson recap", purpose: "Reinforce the most important learning points.", layout: "recap-checklist", visualKind: "concept", background: "navy", accent: "#55c7ad", suggestedBullets: ["Main takeaway", "Supporting idea", "What to remember"], suggestedDurationSeconds: 18, themeId: "dark-lecture" },
  { id: "question-reveal", label: "Question and reveal", purpose: "Create a brief retrieval-practice pause before showing the answer.", layout: "quote-spotlight", visualKind: "quote", background: "dark", accent: "#a78bfa", suggestedBullets: ["Question", "Pause and think", "Explanation"], suggestedDurationSeconds: 20, themeId: "dark-lecture" }
];

export function applyEducationalPreset(scene: VideoScene, presetId: EducationalPresetId): VideoScene {
  const preset = EDUCATIONAL_PRESETS.find((item) => item.id === presetId);
  if (!preset) throw new Error("Unknown educational scene preset.");
  return {
    ...scene,
    layout: preset.layout,
    visualKind: preset.visualKind,
    diagramType: preset.diagramType,
    background: preset.background,
    themeId: preset.themeId,
    diagram: scene.diagram ? structuredClone(scene.diagram) : preset.diagram ? structuredClone(preset.diagram) : undefined,
    accent: preset.accent,
    bullets: scene.bullets.length ? scene.bullets : [...preset.suggestedBullets],
    durationInFrames: Math.max(scene.durationInFrames, preset.suggestedDurationSeconds * 30),
  };
}
