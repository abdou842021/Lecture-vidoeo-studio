# Feature Inventory & Directive Coverage

Baseline established 2026-12-13 by direct audit of this repository
(180+ files inventoried across frontend, API/AI, and video engine).
Classification legend: **Working** · **Partially working** ·
**Present but disconnected** · **Broken** · **Missing**.
Every directive section is tracked below; nothing is dropped silently.
Hosting at the 2026-12-13 baseline was **Lovable + GitHub**: pushes to
`main` reach Lovable through the existing GitHub sync, and Stages 1–9 made
no hosting migration, no database/storage changes, and no Supabase project
is connected. Note `docs/deploy-vercel.md` (added 2026-12-14, after this
baseline) supersedes that hosting guidance for this Next.js app — Vercel
for the studio/API plus a local/VPS render host, explicitly warning
against force-syncing this codebase into the older Lovable TanStack
project. Which hosts the owner has actually enabled since is not recorded
in the repo, so the deploy doc and the Lovable-sync notes here can both
be read as current; treat the deploy doc as the newer recommendation.

Implementation stages (all on `main`, pushed to GitHub):
1. Wired disconnected editor controls, persisted studio defaults/`quality`,
   real timeline zoom + storage meter, background/textAlign/mediaFit
   inspector controls, background-music preview, keyboard undo/redo,
   Esc/backdrop dialog closing, real Help dialog, connected Lecture
   Beautifier draft + workspace into the editor, Beautifier CSS/mobile.
2. Free-first local fallbacks (storyboard, analysis, beautify, slides,
   study pack, Director lecture mode), MD/CSV extract, scanned-PDF
   Gemini OCR hook, Gemini key moved to header, SRT lib wired and
   duration-aligned with the renderer.
3. Completed AI Bridge operations (list/update/delete projects, quality
   review, standalone TTS, AI image, render cancel, OpenAPI 1.1),
   Grok-first lecture provider order, local espeak-ng TTS fallback.
4. MCP server (`npm run mcp`): 14 tools over the bridge, including the
   autonomous `studio_produce_from_lecture` workflow.
5. Video engine: true comparison columns, timeline nodes/dates,
   new `concept-map`/`table`/`chart` diagram types (editor preview +
   Remotion parity), per-scene captions flag honored by CLI, media type
   inferred from file extension, web-render narration duration probing,
   narration volume/fades, music fades, `RENDER_CHUNK_MAX_SEC` test hook,
   Windows concat path fix, verify-e2e duration-format fix.
   Stock-first media policy: Cloudflare AI images are generated only when
   no suitable free stock asset was found (diagram scenes excluded).
   Render verification: a 6-scene diagram-types project rendered locally
   (720p, forced 5s chunks exercising the Windows concat fix) into a
   validated 24s MP4; extracted frames visually confirmed comparison
   columns, timeline nodes/dates, concept map, table, and bar chart.
6a. Audio/video lecture transcription (Groq Whisper first, Gemini audio
   fallback, ffmpeg audio extraction for video; clear 503 without a key),
   new `hierarchy` diagram type, fade-transition exit animation,
   study-tools PDF export, and click-to-seek scene-accurate playback
   progress. Render-verified hierarchy frames; keyless 503 paths tested
   for both generated speech audio and a generated video file.
6b. Additive scene `layers[]` (image/text/shape positioned by x/y/width %)
   end-to-end (editor section, preview, Remotion render, bridge passthrough,
   quality checks), per-cue caption editor, and an append-only bridge audit
   log (`GET /api/bridge/logs` + MCP `studio_recent_logs`). Layers
   render-verified in a real MP4 frame; audit events verified over REST
   and MCP (created/updated/deleted).
6c. Final coverage + acceptance: new `venn` and `matrix` diagram types
   (render-verified frames), final end-to-end Present Continuous run
   (`scripts/verify-e2e.mjs`: 7 scenes, stock image, narration, captions,
   76.80s video+audio MP4), MCP `studio_produce_from_lecture` runtime test
   (local planner, quality review), and E2E artifact folders ignored in Git.
7. Playback quality-of-life + export pack: exact within-scene pause/resume
   and seek (browser-verified: paused playhead holds, resume continues
   mid-scene), per-scene caption position/size + proportional word-highlight
   (karaoke) in preview and Remotion (render-verified top/large/highlighted
   captions), per-layer entrance animations (fade/slide/zoom with delay +
   duration, editor preview + Remotion `interpolate`, clamped in render
   validation), WebVTT export and a YouTube chapters/description pack,
   persistent render-error banner with Retry in the export hub, public
   `GET /api/health` liveness probe (also in capabilities + OpenAPI), MCP
   `studio_health` and `studio_update_scene` (single-scene merge via PATCH;
   runtime-verified through the real bridge), `node --test` unit tests for
   the local planner and subtitle builders, and a GitHub Actions CI workflow
   (Node 24: `npm ci`, `npm test`, `npm run build`).
8. Long-lecture coverage + English-first: the local planner now scales scene
   count with lecture length (up to the planner's own 60-scene cap — the
   bridge/render limit is 120 scenes, so 60 is a planner choice, not a
   bridge limit; per-scene
   narration budget widens beyond ~3,900 words) and splits any segment that
   exceeds one scene's narration budget, so every source sentence is spoken
   instead of being dropped beyond ~65 words/scene or 20 scenes (unit-tested
   for long English and Arabic lectures); the AI Director scales requested
   scenes with lecture length (≤40, accepts ≤48) and the storyboard route
   targets up to 24 scenes for long lectures. English-first priority: an
   English lecture always yields English script/narration regardless of
   prompt language (explicit UI language still overrides), and auto voice
   already defaults to `en-US-AriaNeural` for non-Arabic text. A long
   written prompt/explanation (≥250 chars) now plans scenes locally from its
   own sentences when no AI key is available, instead of failing. Documented
   ceiling: the planner's 60-scene cap × 140-word narration budget covers
   ~8,400 words; beyond that the local planner truncates the narration tail
   silently (unit tests cover the ~1,300-word lecture, a >3,900-word
   lecture proving the widening keeps full coverage, and the >8,400-word
   truncation ceiling). Lecture
   language detection uses a majority-script heuristic (≥20 Arabic chars
   and ≥50% of Latin count), so a quoted Arabic term in an English
   lecture no longer flips the output language.
9. Visual styles + export-check depth + director hardening (qa-styles):
   whole-project visual styles in the templates modal (Whiteboard Course,
   Cinematic Documentary, Bold Reel Signals, Paper Notebook) restyle every
   scene's background/accent/transition/media-motion coherently in one
   undoable commit, using only pre-existing renderer values; the pre-export
   checklist gains bullet-length, per-type bullet-capacity (4, or 6 for
   table/chart), missing-media-asset, and narration-pace rows computed live
   from the project; the AI Director prompt caps diagram bullets per type
   (comparison/cards 4, table/chart 6 — matching the Remotion renderer
   slices; editor preview table/chart were raised to the same 6, other
   preview diagrams stay compact at 3, and the CLI caps identically at
   4 generic / 6 table-chart since Stage 10) and now lists all 8
   backgrounds; director normalization maps
   template aliases (bar_chart→chart, bullet_list→cards, mindmap→
   concept-map, etc.) to canonical diagram types with the repair count
   surfaced in produce warnings, and hyphenated `concept-map` output is
   normalized correctly instead of being dropped. A parity audit then
   widened the Bridge explicit-scenes and AI-assistant background
   allowlists from 4 to all 8 values (assistant also preserves
   accentColor/mediaMotion on edited and newly split scenes; Bridge now
   caps table/chart bullets at 6 like the renderer), the director passes
   through a valid planner accentColor, style media motion applies to
   every scene (not only media-bearing ones), and the three style accent
   hexes joined the inspector swatches. Full-bleed media scenes keep the
   renderer's dark scrim/light ink by design (the photo covers the
   background surface). Tests 28/28 at that commit, build green.
10. Six-agent audit + exemplar parity + storage safety: parallel audits
   (build/tests, API smoke, Bridge/MCP, editor UI, render pipeline,
   docs/tests) landed: uniform 4/6 bullet caps across director,
   validation, CLI, and renderer; split-media 4th bullet restored;
   table/chart step-highlight extended to 6; big captions honor top
   position and reserve layout space so they never cover diagrams;
   caption-cue normalization (clamp negative/inverted cues) consistent
   across validation, CLI, and SRT with newest-started-wins in the
   renderer; `resolveVoice` uses majority-script detection; media-matched
   scenes keep their styled mediaMotion; data-URL narration is
   duration-probed; the layer-host http bypass is closed. Editor:
   undo/redo no longer strands inspector edits on a missing scene id,
   `normalizeScenes` sanitizes durations/bullets/layers to renderer
   allowlists, the checklist uses effective bullets and effective
   durations, caption preview mirrors renderer cue windows, autosave is
   quota-safe (the `localStorage.setItem` moved out of the state updater
   — a full browser storage now keeps in-memory editing with backup
   guidance instead of crashing the page), and the footer copy reflects
   actual render capability. Bridge explicit scenes honor per-scene
   narrationVoice/Rate/Pitch. The local study-pack builder tops up key
   points/flashcards/outline for headingless lectures. Preview headlines
   now match the renderer and the reference renders in
   `output/exemplars/` (title headline + visualText subtitle; quote
   headlines the visualText; concept-map/venn centres use
   subtitle||title) — frame-verified against those exemplars. Docs
   corrected (provider model defaults, env examples, bridge cap 120 vs
   planner cap 60) and tests grew 28→44. Tests 44/44, cold build green.
13. Competitor-adoption pass (see docs/competitor-analysis.md): optional
   AI video-clip generation per scene (env-gated VIDEO_GEN_API_*,
   stock-first with silent semantic rejection preserved), optional
   embeddings reranking of stock candidates (EMBEDDINGS_API_*), Whisper
   word timings end-to-end (transcription words → scene wordTimings →
   exact SRT/VTT/karaoke cues in editor export, web render, and CLI),
   [pause: 2s] director tags in narration (real inserted silence via
   FFmpeg/WAV stitch, graceful segment-boundary fallback), Bridge batch
   creation (POST /api/bridge/batch + MCP studio_batch_create in both
   servers, 18 tools), free music search (Openverse Audio API + editor
   picker with preview/use and render-time download), Sketch Note and
   Scientific styles (14 total), and RENDER_VIDEO_QUALITY sharpness
   control. Tests 49→52, build green.
14. Peer-UI adoption (from docs/competitor-analysis.md research by a
   dedicated agent): in-picker voice preview with language-matched sample
   lines (inspector, Settings defaults, Director modal), live template
   thumbnails in the templates modal, media library hover-to-play video
   previews + drag-asset-onto-canvas attach, collapsible/persisted
   panels (lecture/inspector/timeline toggles in the canvas toolbar),
   export preflight rows click-to-jump to the first affected scene, and
   keyboard layer (Space play/pause, ←/→ scene navigation, Ctrl/Cmd+E
   export) documented in Help.
11. NotebookLM-style visual library: following Google's NotebookLM
   (Gemini Notebook) Video Overview styles, seven more whole-project
   visual styles joined the templates modal — Classic, Watercolor,
   Retro Print, Heritage, Paper-Craft, Kawaii, Anime — alongside the
   existing Whiteboard Course (≈ Whiteboard) and Cinematic Documentary
   (≈ Cinematic), all implemented natively over existing renderer
   backgrounds/accents/transitions/media-motion (no new renderer values,
   no copied assets). Format equivalents already exist: Explainer ≈ the
   default Director flow, Short ≈ 9:16 with the Shorts Hook template.
12. Everything-from-the-audits pass: content-aware local classification
   (copula definitions → quote-spotlight, multi-example segments →
   flowchart sequences, Wh-questions with options → new `quiz` diagram
   type end-to-end — question card, options with ✓ correct marking,
   trailing Answer explanation — across planner, director, validation,
   CLI, Bridge, assistant, Remotion, and editor preview, plus a Quiz
   Question template); sentence-safe splitting (phrase-boundary hard
   splits, clause-backtrack narration cuts, no trailing clause commas)
   with a pre-export cut-off-text warning; transport totals unified on
   effective durations; render-path hardening (concurrency default 2,
   clamp 4, UI poll deadline 60 min, bundled-compositor ffmpeg/ffprobe
   fallback in CLI and web renderer, subtitle never duplicates the
   title); sticker treatment on light themes (per-scene pastel rail
   nodes + label pill, paper sunburst, numbered circle badge, hard
   black-outline cards, white/yellow-highlight captions) behind the
   Sticker Pop style; mixed-direction KineticTitle bidi fix (direction
   runs); animated GIF scenes via @remotion/gif. Tests 49/49.

## Section coverage

| Directive | Area | Status | Evidence / stage |
|---|---|---|---|
| §3 | PDF/DOCX/PPTX/TXT extract | Working | `app/api/documents/extract/route.ts` (pdfjs, mammoth, hand-rolled PPTX zip) |
| §3 | Markdown / CSV import | Working (Stage 2) | Extract accepts md/markdown/csv; runtime-tested keyless |
| §3 | Scanned docs / OCR | Partially working | Images: Gemini OCR when `GEMINI_API_KEY` set. Scanned PDFs: automatic whole-PDF Gemini OCR when key set (Stage 2, code-complete; live OCR needs the owner's key to verify). Without a key: clear warning, text-layer behavior preserved |
| §3 | Audio/video lecture import (transcript) | Partially working (Stage 6a) | Groq Whisper first, Gemini audio fallback, ffmpeg extraction for video; without a key the route returns a clear 503 (both paths runtime-tested with generated media). Live transcription quality needs the owner's Groq/Gemini key to verify |
| §3 | Review/edit extracted content before production | Working | DocumentReader editable script, merge queue, analyze → storyboard/auto-produce flow |
| §3 | Topics/concepts/definitions, no invented facts | Working | AI analyze (Grok first) + deterministic local analysis fallback; prompts demand source fidelity; local builders only reorganize source sentences |
| §4 | Lecture → script → storyboard → scenes → narration → MP4 | Working | Director (`lib/video-director.ts`), storyboard route + local planner fallback, TTS sync, Remotion render |
| §4 | Varied scene visuals (not text-only slides) | Partially working | 6 layouts, stock/AI media matching, diagram scenes; media matching is best-effort with warnings |
| §5 | Flowchart / cards | Working | Remotion `DiagramBlock` + editor preview |
| §5 | Comparison / timeline | Working (Stage 5, render-verified) | Two-column A/B model; timeline nodes with parsed date/label prefixes; frame inspection confirmed both in the rendered MP4 |
| §5 | Concept map / mind map | Implemented (Stage 5) | New `concept-map` type: center node + connected satellites, preview + Remotion |
| §5 | Tables / charts (incl. math) | Implemented (Stage 5) | New `table` (`a \| b` rows) and `chart` (`Label: value` bars) types, preview + Remotion |
| §5 | Hierarchy/tree diagrams | Working (Stage 6a, render-verified) | New `hierarchy` type: path bullets (`Root / Child / Leaf`) or leading-indent levels render as an indented tree with level badges and trails, preview + Remotion |
| §5 | Venn/matrix, anatomy/grammar-specific diagrams | Working (Stage 6c, render-verified) | New `venn` (2-3 overlapping sets + shared idea) and `matrix` (2×2 quadrants) types in Remotion + editor preview + all allowlists. Frames from a real 8s MP4 confirm both. Anatomy/grammar-specific visuals remain expressible through existing diagram types, not as dedicated renderers |
| §5 | Meaning-driven pattern templates (Livebook-inspired, original data) | Working | Template presets following the principle "meaning determines motion": Concept Reveal (Term Spotlight), Step Sequence (Process Story), Compare/Transform (Versus + Mistake vs Fix), Cause→Effect, Experiment & Result (Question/Do/Observe/Conclude), Diagram Build-Up (concept-map), Timeline Map, Quiet Narration (static calm). Implemented only as template defaults over existing renderers — no third-party lesson code/assets copied (Livebook is CC BY-NC-SA; principles studied, implementation original). Director + storyboard prompts instruct one visual moment per scene revealed with the narration. |
| §6 | Scene order/drag-drop, duplicate/delete/split/merge, duration edit | Working | Editor scene list + inspector actions (preserved) |
| §6 | Timeline | Partially working (documented) | Scene-aligned tracks (Video/Captions/Audio rows iterate scenes); timeline zoom fixed in Stage 1. Independent clip start/end, trim handles, scrubbing: Missing — progressive improvement only, never faked as a full NLE |
| §6 | Layers / freeform media positioning & resizing | Working (Stages 6b+7) | Additive per-scene `layers[]` (image/text/shape with x/y/width %, opacity, text size/color): editor section with attach/replace, sliders and color pickers, preview + Remotion parity, bridge/director passthrough, storage blob-stripping, quality-review checks. Render-verified with all three layer kinds in one frame. Stage 7 adds per-layer entrance animation (`fade`/`slide`/`zoom` + delay/duration ms) in the inspector, preview CSS keyframes, and Remotion `interpolate` (frame-verified sliding/fading layers); values are clamped in `lib/render-jobs.ts` and the render CLI. Layer height follows content (image aspect / fixed shape height); rotation/crop remain missing |
| §6 | Text/subtitle editing | Working (Stages 6b+7) | Title/visual/bullets/narration editable; auto-generated cues plus a per-cue editor (times shown, text editable, add/delete cues) feeding preview, SRT/VTT export, and render. Stage 7 adds per-scene caption position (bottom/top), size (sm/md/lg), and word-highlight (karaoke) in preview + Remotion; the highlight word is approximated proportionally from cue start/end (character-weighted), not from word-level ASR timestamps |
| §6 | Audio tracks, music volume, fades | Working (Stage 5) | Per-scene narration + background music; narration volume/fades and music fades implemented (render); music preview in editor (Stage 1) |
| §6 | Transitions / motion | Partially working | Entrance fade/slide/zoom/wipe; fade transitions now also fade out (Stage 6a); per-layer entrance animations (Stage 7). True crossfades/overlaps: Missing |
| §6 | Keyframes | Partially working (Stage 7) | Per-layer entrance animations with delay/duration act as simple timed keyframes (preview + render parity). A full keyframe timeline (position/property keys at arbitrary times) remains Missing; scene transitions + narration-synced step highlights unchanged |
| §6 | Zoom, preview/playback | Working (Stages 1+6a+7) | Canvas zoom + timeline zoom (Stage 1); progress track seeks scene-accurately on click (Stage 6a). Stage 7 makes pause/resume exact within the scene (audio `currentTime` saved/restored, silent-timer offset preserved, seek keeps its within-scene offset via a nonce + pending-seek guard; metadata-safe audio positioning) and the playhead starts at `00:00`. Browser-verified: play advances, pause holds steady, resume continues mid-scene, and clicking the track lands mid-scene and plays on |
| §6 | Undo/redo, save/restore | Working | 30-step history + Ctrl/Cmd shortcuts (Stage 1); localStorage autosave (blob media stripped), JSON backup/import (defaults restored, Stage 1) |
| §7 | Secure bridge auth, permissions, validation, logs | Working | Bearer `BRIDGE_API_KEY` (timing-safe, fail-closed), rate limit, render validation; append-only audit log for mutating operations at `GET /api/bridge/logs` (+ MCP `studio_recent_logs`), runtime-verified; secrets are never logged. Stage 7 adds a public unauthenticated liveness probe `GET/HEAD /api/health` (status/service/uptime only, no data or secrets), listed in capabilities + OpenAPI |
| §7 | Bridge inspect/create/edit scenes | Working (Stages 3+7) | GET/PATCH/DELETE projects, list, review; create preserves all scene fields + attribution (incl. caption styling). MCP `studio_update_scene` edits one scene by id/index via GET→merge→PATCH (runtime-verified: title/visualText persisted) |
| §7 | Bridge media/TTS/image/render/reporting | Working (Stage 3) | Search, generate-image (Cloudflare, 503 when unconfigured), standalone TTS, render/status/cancel/download |
| §7 | MCP server | Working (Stages 4+6b+7) | 17 stdio tools incl. autonomous produce workflow, recent-logs, `studio_health`, and `studio_update_scene`; JSON-RPC smoke-tested against the real bridge. Version bumped to 1.2.0 |
| §7 | ChatGPT connection | Partially working | OpenAPI 1.1 + Custom GPT Actions instructions in-app; a live ChatGPT-side connection must be created by the owner with their deployed URL + key — not claimed as tested here |
| §7 | Confirmation for destructive ops | Partially working | Bridge delete requires Bearer; MCP delete requires `confirm=true`; UI assistant proposals need approval. No bridge-side propose/apply split for scene edits (quality-review endpoint supports preview-before-render) |
| §8 | Autonomous workflow | Partially working | Director + `studio_produce_from_lecture` (create → review → optional render+wait). Multi-step self-correction loops beyond review reporting: planned refinement, not claimed complete |
| §9 | Provider fallbacks, free-first, secrets server-side | Working | Grok→Groq→Gemini→local chain; keyless stock/Edge/espeak/local planning; keys never in frontend; attribution fields recorded (bridge fixed in Stage 3) |
| §10 | TTS voices/languages, timing, SRT/VTT, no-narration option | Working (Stages 2+7) | Edge Neural (ar/en/fr) + Groq Orpheus + local espeak-ng fallback (Stage 3); word captions; SRT duration-aligned (Stage 2) plus WebVTT built from the same cue builder (Stage 7); `autoVoice:false`. Note: local verification renders without host keys use the robotic espeak-ng fallback and scenes lengthen to fit its audio — host-configured Groq/Edge keys produce the natural voices in production |
| §11 | Lecture Beautifier | Working (preserved + connected) | Draft applies into script; workspace sends lesson/slides to editor (Stage 1); PDF via print; French added; "simple" easy-language/shortened style added (AI prompt + deterministic local simplifier) |
| §11 | Study tools (summary/vocab/flashcards/Q&A/concept map/notes) | Partially working | All wired to study-pack; local fallback added (Stage 2/3). PDF export added (Stage 6a, print-based). Concept-map source shows as Mermaid on the study page and renders as a diagram when sent to video scenes |
| §12 | MP4 export, ratios, resolutions, long lectures, progress, cancel, download | Working (Stage 7) | 16:9/9:16/1:1, 720p/1080p, chunked render (≤300s default), concat, ffprobe validation, progress/cancel/download. Burned captions + SRT/VTT aligned; YouTube chapters + description pack downloads from the export hub; render failures now persist in the hub with the error message and a Retry button instead of vanishing into a transient notice |
| §12 | Exported-video QA (no blank/missing scenes) | Working (final E2E) | Renderer ffprobe checks duration/streams; final `scripts/verify-e2e.mjs` run produced a 76.80s / 4.24 MB MP4 with video+audio for all 7 Present Continuous scenes (local espeak narration because Edge TTS is 403 on this network), with a real Wikimedia stock image attached to Scene 4; extracted frames confirm titles, diagrams, captions and media are present, not blank |
| §13 | UI (dashboard, editor, panels, library, assistant, preview, settings) | Partially working | Existing pages/controls preserved and completed (Stage 1). No separate dashboard route — Projects modal is the substitute. Fake storage bar and dead zoom/Help controls fixed |
| §14 | Hosting/code architecture (Lovable + GitHub, React/TS, Remotion) | Superseded guidance (see header note) | Stages 1–9 made no hosting migration; Supabase: no code or connection present, nothing altered. `docs/deploy-vercel.md` (2026-12-14) now recommends Vercel (studio/API) + a local/VPS host (MP4 renders) for this Next.js codebase and advises against force-syncing it into the Lovable TanStack project |
| §15 | Tests: build/types, runtime smokes, bridge ops, TTS, extract, SRT timing, MCP | Working (Stage 7) | `npm run build` after every stage; keyless API smokes; diagram render test (Stage 5). Stage 7 adds `node --test` unit tests run via `npm test`, plus `.github/workflows/ci.yml` (Node 24: `npm ci` → `npm test` → `npm run build`). Current suite (44 tests): `tests/subtitles.test.ts` (SRT/VTT timing incl. blank/clamped cues, invalid/zero durations, hours formatting, chapters incl. narration tail and `Scene N` fallback), `tests/local-storyboard.test.ts` (planner determinism/source-fidelity/Arabic/min-scenes, full-coverage long lectures incl. the >3,900-word budget widening and the >8,400-word ceiling), and `tests/ai-rate-limit.test.ts` (per-key limits, zero limit, partial/per-call window expiry, `clientIp` edges) |
| §15 | Full sample-lesson E2E → real MP4 playback | Working (Stage 6c) | `scripts/verify-e2e.mjs` passed: 7 scenes, real Wikimedia stock image, narration + captions, 76.80s video+audio MP4 validated by ffprobe and frame inspection. MCP `studio_produce_from_lecture` also runtime-tested keyless (local planner, review 0 issues) |
| §16 | Work on intended branch, test per stage, commit, document, merge verified work to main | Working | Stages 1-4 committed and pushed to `main` + `feature/master-development-directive`; Lovable syncs GitHub `main` |
| §17 | Final acceptance report | Pending final stage | This file is updated per stage; final report issued at completion with commit/branch/test evidence |

## Known limitations carried forward (not hidden)

- Storyboard/director AI planning needs a provider key for prompt-only
  ideas; lecture-driven production always works locally.
- Groq Orpheus ignores rate/pitch (API limitation); Edge/espeak honor them.
- Multi-chunk renders remain sequential (Remotion concurrency 1-2);
  Windows cancel may orphan grandchildren processes (pre-existing).
- Render jobs persist per instance; multi-instance/serverless rendering
  is unsafe by current design (single active job).
- Several AI/media routes rely on same-origin/rate-limit guards rather
  than user accounts; there is no multi-user auth system in the app.
- Remotion licensing: Remotion may require a paid license for automated/
  server-side rendering products depending on usage. This free/local tool
  renders on the user's own computer/VPS; before offering hosted rendering
  as a commercial service, review Remotion's current license/pricing and
  budget for it (or evaluate a MIT-licensed alternative such as
  Motion Canvas). MP4 rendering is therefore intentionally unavailable on
  Vercel serverless (no Chrome/FFmpeg) — the architecture is: free editor
  + preview anywhere, render worker on the user's machine/VPS.
- Voice quality depends on where the render runs: with host keys present
  (Lovable/GitHub deployment env) Groq Orpheus / Edge Neural produce
  natural narration; without keys — or where Edge TTS is network-blocked
  (HTTP 403 observed locally) — the local espeak-ng fallback is robotic
  and scenes stretch to fit its longer audio. Local verification clips
  therefore sound worse than production renders; this is environmental,
  not a renderer defect, and is never claimed otherwise.
