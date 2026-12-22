# Competitor research — what we adopted, what we deferred

Researched 2026-12-22 from the projects' GitHub READMEs (MoneyPrinterTurbo,
Pixelle-Video, NarratoAI) plus the well-known feature sets of NotebookLM and
adjacent tools. This note records the comparison that drives our roadmap so
future work can re-check it instead of re-deriving it.

## What the competitors do that we now also do

| Competitor idea | Source | Status here |
| --- | --- | --- |
| Topic/keyword → script → materials → voice → subtitles → music → render | MoneyPrinterTurbo, Pixelle-Video | ✅ AI Director (prompt or lecture) + local deterministic fallback |
| Two-host conversational narration (NotebookLM Audio Overview) | NotebookLM | ✅ `twoHostDialogue` — alternating male/female voices via `dialogueVoicePair`, dialogue prompt block; exposed in editor, Bridge, MCP, OpenAPI |
| Publish metadata (title/description/hashtags) generated with the video | MoneyPrinterTurbo | ✅ `lib/publish-pack.ts` deterministic kit attached to Bridge create responses |
| Source-video commentary: narration over trimmed source clips | NarratoAI | ✅ `mediaStartSec`/`mediaEndSec` trim fields end-to-end (types → CLI converter → Remotion `startFrom`/`endAt`) |
| Word-by-word karaoke subtitles with pop/highlight | MoneyPrinterTurbo, CapCut | ✅ word-timed captions + `big`/`pill` styles, word-anchored visual cues |
| Pause tags in TTS text (`[pause: 2s]`) | MoneyPrinterTurbo | ✅ honored by the TTS pipeline (pause-segment stitching) |
| Multiple aspect ratios, batch creation, task history | MoneyPrinterTurbo, Pixelle-Video | ✅ 16:9/9:16/1:1, Bridge batch, persisted render jobs |
| Strict preflight/media verification | (our differentiator) | ✅ semantic + reachability plan gate, per-scene pixel QA (fill, text-over-picture, contrast, flatness) |
| Diagram/insight templates (pyramid, steps chain, timeline…) | slide/motion tools | ✅ pyramid + steps chain added alongside flowchart/comparison/timeline/cards/concept-map/table/chart/hierarchy/venn/matrix/quiz/vocabulary |
| Animated charts | Manim-style tools | ✅ chart bars now grow in sync with the spoken step |
| Document→video (PDF/DOCX/PPTX/OCR/transcription) | NotebookLM sources | ✅ extract route (incl. Groq Whisper word timings) |

## Adopted in this round

1. **Two-host dialogue mode** end-to-end (director prompt + per-scene voice
   alternation + editor toggle + Bridge/MCP/OpenAPI passthrough).
2. **Publish pack** (`lib/publish-pack.ts`): deterministic title, chaptered
   description and hashtags in Bridge create responses.
3. **Source-clip trimming**: `mediaStartSec`/`mediaEndSec` so a scene can
   play an exact slice of a stock/source clip under narration.
4. **Chart bar growth animation** synced to spoken steps.
5. Previously shipped in the same development arc: pyramid + steps-chain
   diagram templates, `flip`/`push` transitions, deterministic text-fit
   scaling, Wikimedia URL-filename evidence for the semantic gate, and the
   mandatory teacher-presence narration style in the director prompt.

## Deferred (need keys, providers, or a larger redesign)

- **Voice cloning / reference-audio TTS** (Pixelle Index-TTS, NarratoAI
  IndexTTS-1.5, MoneyPrinterTurbo VoxCPM): needs a cloning engine + hosting.
- **Digital-human / avatar presenter** (Pixelle): needs an avatar backend.
- **Text-to-video / image-to-video generation** (Seedance/Wan/Kling via
  aggregators): needs paid API keys; our stock + Cloudflare-image path
  remains the default, with generated visuals as fallback.
- **One-click cross-platform publishing**: needs per-platform OAuth apps;
  the publish pack supplies the metadata half today.
- **Vision-based QA** (frame understanding to judge image/scene fit):
  needs a vision model key; our deterministic gates (semantic tokens,
  URL-filename evidence, reachability, pixel fill/contrast/texture) cover
  the same ground without one.
- **Auto-BGM library**: music search exists (`/api/media/music`); auto-
  downloading and mixing a chosen track in the director pass is deferred
  until storage/licensing handling is decided.
- **Film-commentary auto-clipping** (NarratoAI's frame+subtitle script
  matching): our trim fields are the rendering half; transcript-driven
  segment selection from a source video is a separate director mode.

## Notes on sources

- MoneyPrinterTurbo README (fetched 2026-12-22): one-topic workflow, batch,
  materials/TTS/subtitle/BGM engines, publishing.
- Pixelle-Video README (fetched 2026-12-22): atomic capability composition
  (ComfyUI/direct APIs), templates folder, digital human, voice cloning,
  image-to-video, motion transfer.
- NarratoAI README (fetched 2026-12-22): film commentary pipeline, frame
  analysis chain, clip matching, IndexTTS cloning, Sonilo AI music.
- NotebookLM: two-host Audio Overview, mind maps, study guides, timelines,
  source-grounded answers — product features known publicly; no page was
  scraped for this note.

## Round 2 — deeper sweep (2026-12-22)

- **NotebookLM clones on GitHub are tiny (0–8 stars)** and confirm the same
  essence we adopted: source-grounded chat with citations, two-host audio
  overviews, study materials (e.g. a pixel-perfect UI clone with document
  parsers; an RAG + audio-overview demo; a Next.js research assistant).
  No mature clone adds a template or feature we lack.
- **Pixelle-Video templates are organised by aspect folders**
  (`1080x1080/`, `1080x1920/`, `1920x1080/`) with `static_*` / `image_*` /
  `video_*` naming. Adopted essence: one-click template presets in our
  editor gallery for the new diagrams — "Priority Pyramid" (flip) and
  "Steps Chain" (push) — alongside our existing preset set.
- **MoneyPrinterTurbo's workflow extras** (batch generation, task history,
  settings/key import-export, staged progress) map onto what we shipped:
  Bridge batch + persisted jobs, project JSON export/import, staged CLI
  with resume, and the publish pack from round 1.
- **NarratoAI roadmap** (vision backends, protagonist face matching,
  one-click merge/transcribe/cache-clean, Jianying draft export) noted;
  clip matching was adopted via trim fields. Face matching and external
  editor-draft export remain deferred (need vision backend / formats).
