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

## Round 3 — wider sweep: ~20 distinguished projects (2026-12-22)

Fetched GitHub search/README pages for the current leaders and the
Remotion/editor niche. Stars/quotes below are from those pages.

| Project | Essence | Taken / deferred |
| --- | --- | --- |
| MoneyPrinterTurbo (150k★) | topic→script/materials/voice/subs/BGM, batch, history, settings import/export, publish | publish pack adopted; batch/history already had |
| Open-Generative-AI (39.8k★) | 800+ model generation studio, image-to-video, lip-sync | model aggregation deferred (paid keys/GPU) |
| Pixelle-Video (31k★) | atomic capabilities (ComfyUI/direct APIs), templates by aspect, digital human, voice cloning, motion transfer | templates-by-aspect essence adopted (preset gallery); cloning/avatar deferred |
| huobao-drama (18.6k★) | one-sentence → complete short drama (script→storyboard→film) | storyboard directors already had |
| NarratoAI (12k★) | film commentary, frame analysis, clip matching, cloning, AI BGM | trim fields adopted; vision/face deferred |
| openshorts (10.8k★) | long→9:16 shorts, moment detection, face tracking, dubbing | moment/face analysis deferred (needs vision); portrait pipeline had |
| AI-Youtube-Shorts-Generator (6.9k★) | OpusClip alternative: LLM highlights, Whisper, auto-crop | auto-crop essence adopted as manual focal point (`mediaFocusX/Y`) |
| youtube-automation-agent (5.8k★) | topic/article/repo→narrated videos + shorts + captions | director + publish pack cover it |
| OpenChatCut (3.7k★) | conversational local editor, multi-track timeline, Agent Skills, MCP | MCP/Bridge had; timeline UI deferred (big UI) |
| AIComicBuilder (2k★) | script→animated comic/storyboard | storyboard had |
| Vanta (195★, Remotion) | cloning, avatars, WhisperX captions + presets (TikTok/Reels/Karaoke), Wan/LTX gen, ACE-Step music, bg-removal, editor+timeline, 100+ GL transitions, particles, waveform, counters | adopted: **waveform diagram**, **TikTok caption style**, animated chart counters; rest deferred (GPU/engines) |
| free-react-video-editor (144★) | React timeline editor on Remotion | timeline UI deferred |
| GuidedReel / vibe-edit / agent-video-editor | script-to-video, articulation-safe cutting, best-take picker, agent skills | best-take/silence cutting deferred; agent control via MCP had |
| NotebookLM clones (0–8★) | RAG chat+citations, audio overviews, study materials | two-host dialogue adopted round 1 |

Mobile/web editor essence (CapCut/VN/KineMaster class, known product
features): smart focal crop, playback-speed ramps, blur-fill behind
contain media, one-tap color filters, animated caption templates —
adopted as `mediaFocusX/Y`, `mediaSpeed`, blur backdrop, `mediaFilter`
presets and the TikTok caption style. Still deferred: face-tracked
auto-reframe and beat-sync cutting (need vision/music analysis),
background removal (imgly-class WASM segmentation), and silhouette/
green-screen compositing.

## Round 5 — own-engineering batch (2026-12-22)

Built from the accumulated research, with free/local tooling only:

- **Lower-third title bar** (`lowerThird`): broadcast-style name/title
  strap over media scenes, sliding in with the scene transition and
  respecting caption position — the motion-graphics lower-third essence
  (Vanta templates) without any external service.
- **Silence-trim utility** (`video-engine/silence-trim.mjs`): auto-editor
  essence — detects silent ranges with ffmpeg `silencedetect`, builds
  keep-ranges with breath padding, and can apply them (atrim/trim +
  concat) to rough-cut narration or source footage. Verified live:
  the 63s showcase contains 24 silences ≥0.25s (kept 47.2s at padding
  0.08s); a scene MP3 trims 6.24s → 5.59s with words intact.
- **Saliency focal point** (round 4, shipped): gradient-centroid smart
  crop in the director — the free-tooling answer to face-tracked
  auto-reframe until a vision model is available.

## Round 4 — Vanta audit + mobile-editor essence (2026-12-22)

Vanta's ENHANCEMENTS audit (fetched directly) recommends: ComfyUI as a
universal local generation backend, WhisperX forced-alignment captions,
portable enhance binaries (Real-ESRGAN/RIFE/GFPGAN), mediabunny for
TS-native media, Remocn component registry, remotion-dev agent skills,
and studying OpenMontage's agent orchestration without copying its AGPL
code. Mobile editors (CapCut/VN class) contribute smart focal crop,
playback-speed ramps, blur-fill behind contain media, and one-tap color
presets. PySceneDetect contributes source-footage scene splitting.

Adopted now, in our own code and with free tooling only:

- **Saliency focal point**: the director computes a gradient-energy
  centroid (`lib/focal-point.ts`) for every attached stock image/video
  thumbnail and stores `mediaFocusX/Y`, so cover-crops keep the subject
  instead of blind center-cropping. No vision model or API key needed.
- **Scene detection CLI** (`video-engine/scene-detect.mjs`): mean
  absolute frame-difference over a tiny decoded MJPEG stream (the
  bundled Remotion ffmpeg lacks `select`/`showinfo`/rawvideo muxer),
  emitting JSON segments ready to map onto `mediaStartSec/mediaEndSec`
  trim fields for source-footage commentary.

Still deferred (need GPU services, paid keys, or a large UI build):
ComfyUI/GPU generation backends (Wan/LTX/FramePack), avatar/lip-sync
engines, voice cloning servers, GL-transition shader pipeline,
timeline editor UI, face-tracked auto-reframe, and WhisperX sidecar
(our Groq Whisper word timings already cover word-level alignment
when a key is configured).

## Round 6 — real waveform peaks + extract-time scene cuts (2026-12-22)

- **Real audio peaks for the waveform diagram**: the TTS stage now
  decodes each synthesized clip to mono PCM (WAV pipe — the bundled
  ffmpeg lacks the s16le muxer) and stores 36 normalized RMS bars as
  `scene.audioPeaks`; the renderer prefers real peaks over the
  deterministic pseudo-random fallback. Verified end-to-end on a
  re-synthesized scene (36 varying bars, min 0, max 1).
- **Scene cuts inside document extraction**: video uploads now also
  return `sceneCuts` timestamps (same detector, time-boxed by the
  route budget, failures non-fatal) alongside the transcript and word
  timings — the NarratoAI commentary-mapping half, ready to feed
  trim fields. Live verification needs a transcription key on the host
  (detection itself was verified on the showcase MP4 in round 4/5).
