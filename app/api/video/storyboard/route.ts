import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 90;

const allowedKinds = new Set(["title", "text", "diagram", "image", "video", "caption"]);

export async function POST(request: NextRequest) {
  try {
    const apiKey = process.env.XAI_API_KEY;
    if (!apiKey) return NextResponse.json({ error: "Grok is not connected. Add XAI_API_KEY to the server environment and redeploy." }, { status: 503 });
    const body = await request.json();
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (text.length < 250) return NextResponse.json({ error: "The lecture text is too short to build a reliable storyboard." }, { status: 400 });
    if (text.length > 100000) return NextResponse.json({ error: "This storyboard request is limited to 100,000 characters. Split the lecture into sections." }, { status: 413 });

    const model = process.env.XAI_MODEL || "grok-3-mini";
    const response = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + apiKey },
      body: JSON.stringify({
        model,
        temperature: 0.25,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: "You are an expert educational video instructional designer. Convert the supplied lecture into a coherent, teachable storyboard. Preserve source facts and terminology; do not invent details. Explain concepts rather than merely copying paragraphs. Return a JSON object with a scenes array of 6 to 16 scenes. Every scene must have: title (short), duration (mm:ss, 8 to 35 seconds), kind (one of title,text,diagram,image,video,caption), visualText (concise on-screen headline), description (clear explanatory narration notes grounded in the lecture), background (navy,blue,light,dark), transition (fade,slide,zoom,wipe,none). Begin with a learning question/objective, divide the lecture into logical concepts, include process/relationship diagrams where useful, and end with a recap. Keep each scene focused on one idea."
          },
          { role: "user", content: "Create a storyboard from this lecture. Source language: " + String(body.language || "same as source") + "\n\nLECTURE:\n" + text }
        ]
      }),
      signal: AbortSignal.timeout(75000)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data?.error?.message || "Grok returned HTTP " + response.status);
    const content = String(data?.choices?.[0]?.message?.content || "").trim();
    if (!content) throw new Error("Grok returned an empty storyboard.");
    const parsed = JSON.parse(content);
    if (!Array.isArray(parsed.scenes)) throw new Error("The AI response did not contain a scenes array.");
    const scenes = parsed.scenes.slice(0, 16).map((scene: any, index: number) => {
      const duration = typeof scene.duration === "string" && /^\d{1,2}:\d{2}$/.test(scene.duration) && Number(scene.duration.split(":")[1]) < 60 ? scene.duration : "00:18";
      const background = ["navy", "blue", "light", "dark"].includes(scene.background) ? scene.background : "navy";
      const transition = ["fade", "slide", "zoom", "wipe", "none"].includes(scene.transition) ? scene.transition : "fade";
      const kind = allowedKinds.has(scene.kind) ? scene.kind : "text";
      return {
        title: String(scene.title || "Section " + (index + 1)).slice(0, 100),
        duration,
        kind,
        visualText: String(scene.visualText || scene.title || "").slice(0, 220),
        description: String(scene.description || "").slice(0, 1800),
        background,
        transition
      };
    }).filter((scene: any) => scene.description.trim() && scene.visualText.trim());
    if (scenes.length < 3) throw new Error("The AI generated too few usable scenes. Try again with a clearer or longer lecture.");
    return NextResponse.json({ scenes, model });
  } catch (error) {
    console.error("Storyboard generation failed:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Storyboard generation failed." }, { status: 500 });
  }
}
