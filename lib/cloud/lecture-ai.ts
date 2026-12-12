"use client";

import { createClient } from "@/lib/supabase/client";

export type LectureAnalysisResult = {
  ok: true;
  provider?: string;
  model: string;
  analysis: {
    centralIdea: string;
    learningObjectives: string[];
    keyConcepts: { term: string; explanation: string }[];
    logicalStructure: string[];
    difficultPoints: string[];
    misconceptions: string[];
    sourceGaps: string[];
  };
  scenes: {
    id: string;
    position: number;
    title: string;
    purpose: string;
    script: string;
    bullets: string[];
    caption: string;
    layout: string;
    visualBrief: string;
    durationMs: number;
  }[];
  diagrams: {
    id: string;
    title: string;
    purpose: string;
    nodes: { id: string; label: string }[];
    edges: { from: string; to: string; label: string }[];
  }[];
  generatedAt: string;
  note: string;
};

type Provider = "grok" | "gemini";
type AspectRatio = "16:9" | "9:16" | "1:1";

async function invoke<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const supabase = createClient();
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    const context = error.context;
    if (context instanceof Response) {
      let detail = "";
      try {
        const payload = await context.clone().json();
        detail = typeof payload?.error === "string" ? payload.error : "";
      } catch { /* use the SDK message */ }
      throw new Error(detail || error.message || `${name} request failed.`);
    }
    throw new Error(error.message || `${name} request failed.`);
  }
  if (!data || data.ok === false) {
    throw new Error(typeof data?.error === "string" ? data.error : `${name} returned an invalid response.`);
  }
  return data as T;
}

/** Analyze extracted lecture text and return structured teaching analysis and storyboard data. */
export async function analyzeCloudLectureText(input: {
  text: string;
  language?: "ar" | "en";
  maxScenes?: number;
  teachingLevel?: string;
  provider?: Provider;
}): Promise<LectureAnalysisResult> {
  const { provider = "grok", ...body } = input;
  return invoke<LectureAnalysisResult>(provider === "grok" ? "lecture-director" : "lecture-analyze", body);
}

/** Generate one narration segment; the returned audio is base64 and can be stored privately. */
export async function generateCloudNarration(input: {
  text: string;
  voice?: string;
  style?: string;
}): Promise<{ ok: true; audioBase64: string; mimeType: string; model: string }> {
  return invoke("lecture-voice", input);
}

/** Search configured stock providers for images or video in the requested aspect ratio. */
export async function searchCloudMedia(input: {
  query: string;
  kind?: "image" | "video";
  aspectRatio?: AspectRatio;
  providers?: Array<"pexels" | "pixabay" | "unsplash">;
}): Promise<{ ok: true; query: string; kind: string; results: Array<Record<string, unknown>>; unavailable: string[] }> {
  return invoke("lecture-media", { ...input, action: "search" });
}

/** Generate an educational still image through the authenticated Cloudflare proxy. */
export async function generateCloudImage(input: {
  prompt: string;
  aspectRatio?: AspectRatio;
  steps?: number;
}): Promise<{ ok: true; provider: string; model: string; mimeType: string; imageBase64: string }> {
  return invoke("lecture-media", input);
}
