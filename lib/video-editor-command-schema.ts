import { z } from "zod";
import type { VideoEditorCommand } from "./video-editor-commands.ts";
import type { VideoScene } from "../video-engine/remotion/types";

const hexColor = z.string().regex(/^#[0-9a-f]{6}$/i);
const captionCueSchema = z.object({
  startMs: z.number().finite().min(0),
  endMs: z.number().finite().positive(),
  text: z.string().max(500),
}).strict().refine((cue) => cue.endMs > cue.startMs, {
  message: "Caption end time must be after its start time.",
});

const visualLayerSchema = z.object({
  id: z.string().trim().min(1).max(100),
  kind: z.enum(["text", "callout"]),
  text: z.string().max(500),
  x: z.number().finite().min(0).max(100),
  y: z.number().finite().min(0).max(100),
  width: z.number().finite().min(5).max(100),
  height: z.number().finite().min(3).max(100),
  fontSize: z.number().int().min(10).max(100),
  color: hexColor,
  backgroundColor: z.union([z.literal("transparent"), hexColor]),
  opacity: z.number().finite().min(0).max(1),
  rotation: z.number().finite().min(-180).max(180),
  zIndex: z.number().int().min(0).max(40),
  align: z.enum(["left", "center", "right"]),
}).strict().refine((layer) => layer.x + layer.width <= 100 && layer.y + layer.height <= 100, {
  message: "Visual layers must remain inside the scene canvas.",
});

const diagramSchema = z.object({
  nodes: z.array(z.object({ id: z.string().trim().min(1).max(40), label: z.string().trim().min(1).max(160), x: z.number().finite().min(0).max(100).optional(), y: z.number().finite().min(0).max(100).optional() }).strict()).min(2).max(12),
  edges: z.array(z.object({ from: z.string().trim().min(1).max(40), to: z.string().trim().min(1).max(40), label: z.string().max(120).optional() }).strict()).max(16),
}).strict().superRefine((diagram, context) => {
  const ids = new Set(diagram.nodes.map((node) => node.id));
  if (ids.size !== diagram.nodes.length) context.addIssue({ code: "custom", message: "Diagram node IDs must be unique.", path: ["nodes"] });
  diagram.edges.forEach((edge, index) => {
    if (!ids.has(edge.from) || !ids.has(edge.to)) context.addIssue({ code: "custom", message: "Diagram edges must reference existing nodes.", path: ["edges", index] });
  });
});
const visualCueSchema = z.object({ atMs: z.number().finite().min(0), kind: z.enum(["show-title", "show-bullet", "highlight-node", "show-caption"]), target: z.string().max(80).optional(), text: z.string().max(300).optional() }).strict();
const grammarVisualSchema = z.object({
  stage: z.enum(["title", "usage", "formula", "affirmative", "negative", "question", "spelling", "keywords", "practice"]),
  translations: z.array(z.string().max(300)).max(12),
  answer: z.object({ english: z.string().max(500), arabic: z.string().max(500), revealAtMs: z.number().finite().min(0) }).strict().optional(),
}).strict();

const videoSceneSchema = z.object({
  id: z.string().trim().min(1).max(120),
  title: z.string().trim().min(1).max(240),
  subtitle: z.string().max(500).optional(),
  bullets: z.array(z.string().max(500)).max(8),
  narration: z.string().max(12000).optional(),
  durationInFrames: z.number().int().min(30).max(54000),
  visualKind: z.enum(["title", "concept", "process", "quote", "data"]),
  layout: z.enum(["hero-title", "split-media", "fullscreen-cinematic", "diagram-visual", "quote-spotlight", "recap-checklist"]).optional(),
  diagramType: z.enum(["flowchart", "comparison", "timeline", "cards"]).optional(),
  diagram: diagramSchema.optional(),
  cues: z.array(visualCueSchema).max(100).optional(),
  grammarVisual: grammarVisualSchema.optional(),
  background: z.enum(["navy", "blue", "light", "dark"]).optional(),
  themeId: z.enum(["clear-light", "calm-blue", "high-contrast", "dark-lecture"]).optional(),
  accent: hexColor.optional(),
  overlayOpacity: z.number().finite().min(0).max(1).optional(),
  fontScale: z.enum(["sm", "md", "lg", "xl"]).optional(),
  textAlign: z.enum(["start", "center"]).optional(),
  mediaFit: z.enum(["cover", "contain"]).optional(),
  chapterId: z.string().max(120).optional(),
  audioSrc: z.string().max(4096).optional(),
  mediaSrc: z.string().max(4096).optional(),
  mediaType: z.enum(["image", "video"]).optional(),
  captions: z.array(captionCueSchema).max(500).optional(),
  showCaptions: z.boolean().optional(),
  transition: z.enum(["fade", "slide", "zoom", "wipe", "none"]).optional(),
  layers: z.array(visualLayerSchema).max(20).optional(),
}).strict();

const scenePatchSchema = videoSceneSchema.omit({ id: true }).partial().strict();

export const videoEditorCommandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("project.rename"), title: z.string().trim().min(1).max(160) }).strict(),
  z.object({ type: z.literal("project.set-aspect-ratio"), aspectRatio: z.enum(["16:9", "9:16", "1:1"]) }).strict(),
  z.object({ type: z.literal("scene.add"), scene: videoSceneSchema, at: z.number().int().min(0).max(120).optional() }).strict(),
  z.object({ type: z.literal("scene.patch"), sceneId: z.string().trim().min(1), patch: scenePatchSchema }).strict(),
  z.object({ type: z.literal("scene.delete"), sceneId: z.string().trim().min(1) }).strict(),
  z.object({ type: z.literal("scene.duplicate"), sceneId: z.string().trim().min(1), newId: z.string().trim().min(1).max(120) }).strict(),
  z.object({ type: z.literal("scene.move"), sceneId: z.string().trim().min(1), toIndex: z.number().int().min(0).max(119) }).strict(),
  z.object({ type: z.literal("scene.merge-adjacent"), firstSceneId: z.string().trim().min(1), secondSceneId: z.string().trim().min(1) }).strict(),
  z.object({ type: z.literal("scene.split"), sceneId: z.string().trim().min(1), newSceneId: z.string().trim().min(1).max(120), atCharacter: z.number().int().positive() }).strict(),
]);

export const videoEditorCommandBatchSchema = z.array(videoEditorCommandSchema).min(1).max(100);

function formatIssues(issues: Array<{ path: PropertyKey[]; message: string }>, prefix: string): Error {
  const details = issues.map((issue) => {
    const path = issue.path.length ? issue.path.map(String).join(".") : "command";
    return `${path}: ${issue.message}`;
  }).join("; ");
  return new Error(`${prefix}: ${details}`);
}

/** Validate untrusted editor input before it reaches the immutable command engine. */
export function parseVideoEditorCommand(input: unknown): VideoEditorCommand {
  const result = videoEditorCommandSchema.safeParse(input);
  if (!result.success) throw formatIssues(result.error.issues, "Invalid video editor command");
  return result.data as VideoEditorCommand;
}

/** Validate a bounded command transaction before applying any of its operations. */
export function parseVideoEditorCommandBatch(input: unknown): VideoEditorCommand[] {
  const result = videoEditorCommandBatchSchema.safeParse(input);
  if (!result.success) throw formatIssues(result.error.issues, "Invalid video editor command batch");
  return result.data as VideoEditorCommand[];
}

export function isValidVideoScene(input: unknown): input is VideoScene {
  return videoSceneSchema.safeParse(input).success;
}
