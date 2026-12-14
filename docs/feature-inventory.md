# Feature Inventory & Directive Coverage

Baseline established 2026-12-13 by direct audit of this repository
(180+ files inventoried across frontend, API/AI, and video engine).
Classification legend: **Working** · **Partially working** ·
**Present but disconnected** · **Broken** · **Missing**.
Every directive section is tracked below; nothing is dropped silently.
Hosting is **Lovable + GitHub** (unchanged): pushes to `main` reach
Lovable through the existing GitHub sync. No hosting migration, no
database/storage changes, no Supabase project is connected.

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
| §6 | Scene order/drag-drop, duplicate/delete/split/merge, duration edit | Working | Editor scene list + inspector actions (preserved) |
| §6 | Timeline | Partially working (documented) | Scene-aligned tracks (Video/Captions/Audio rows iterate scenes); timeline zoom fixed in Stage 1. Independent clip start/end, trim handles, scrubbing: Missing — progressive improvement only, never faked as a full NLE |
| §6 | Layers / freeform media positioning & resizing | Working (basic, Stage 6b) | Additive per-scene `layers[]` (image/text/shape with x/y/width %, opacity, text size/color): editor section with attach/replace, sliders and color pickers, preview + Remotion parity, bridge/director passthrough, storage blob-stripping, quality-review checks. Render-verified with all three layer kinds in one frame. Layer height follows content (image aspect / fixed shape height); rotation/crop/keyframes remain missing |
| §6 | Text/subtitle editing | Working (Stage 6b) | Title/visual/bullets/narration editable; auto-generated cues plus a per-cue editor (times shown, text editable, add/delete cues) feeding preview, SRT export, and render |
| §6 | Audio tracks, music volume, fades | Working (Stage 5) | Per-scene narration + background music; narration volume/fades and music fades implemented (render); music preview in editor (Stage 1) |
| §6 | Transitions / motion | Partially working | Entrance fade/slide/zoom/wipe; fade transitions now also fade out (Stage 6a). True crossfades/overlaps: Missing |
| §6 | Keyframes | Missing | Only scene-level transitions + narration-synced step highlights exist |
| §6 | Zoom, preview/playback | Partially working | Canvas zoom + timeline zoom (Stage 1); progress track now seeks scene-accurately on click (Stage 6a). Within-scene audio-offset resume on pause still restarts the scene |
| §6 | Undo/redo, save/restore | Working | 30-step history + Ctrl/Cmd shortcuts (Stage 1); localStorage autosave (blob media stripped), JSON backup/import (defaults restored, Stage 1) |
| §7 | Secure bridge auth, permissions, validation, logs | Working | Bearer `BRIDGE_API_KEY` (timing-safe, fail-closed), rate limit, render validation; append-only audit log for mutating operations at `GET /api/bridge/logs` (+ MCP `studio_recent_logs`), runtime-verified; secrets are never logged |
| §7 | Bridge inspect/create/edit scenes | Working (Stage 3) | GET/PATCH/DELETE projects, list, review; create preserves all scene fields + attribution |
| §7 | Bridge media/TTS/image/render/reporting | Working (Stage 3) | Search, generate-image (Cloudflare, 503 when unconfigured), standalone TTS, render/status/cancel/download |
| §7 | MCP server | Working (Stage 4) | 14 stdio tools incl. autonomous produce workflow; JSON-RPC smoke-tested against the real bridge |
| §7 | ChatGPT connection | Partially working | OpenAPI 1.1 + Custom GPT Actions instructions in-app; a live ChatGPT-side connection must be created by the owner with their deployed URL + key — not claimed as tested here |
| §7 | Confirmation for destructive ops | Partially working | Bridge delete requires Bearer; MCP delete requires `confirm=true`; UI assistant proposals need approval. No bridge-side propose/apply split for scene edits (quality-review endpoint supports preview-before-render) |
| §8 | Autonomous workflow | Partially working | Director + `studio_produce_from_lecture` (create → review → optional render+wait). Multi-step self-correction loops beyond review reporting: planned refinement, not claimed complete |
| §9 | Provider fallbacks, free-first, secrets server-side | Working | Grok→Groq→Gemini→local chain; keyless stock/Edge/espeak/local planning; keys never in frontend; attribution fields recorded (bridge fixed in Stage 3) |
| §10 | TTS voices/languages, timing, SRT, no-narration option | Working | Edge Neural (ar/en/fr) + Groq Orpheus + local espeak-ng fallback (Stage 3); word captions; SRT duration-aligned (Stage 2); `autoVoice:false` |
| §11 | Lecture Beautifier | Working (preserved + connected) | Draft applies into script; workspace sends lesson/slides to editor (Stage 1); PDF via print; French added |
| §11 | Study tools (summary/vocab/flashcards/Q&A/concept map/notes) | Partially working | All wired to study-pack; local fallback added (Stage 2/3). PDF export added (Stage 6a, print-based). Concept-map source shows as Mermaid on the study page and renders as a diagram when sent to video scenes |
| §12 | MP4 export, ratios, resolutions, long lectures, progress, cancel, download | Working | 16:9/9:16/1:1, 720p/1080p, chunked render (≤300s default), concat, ffprobe validation, progress/cancel/download. Burned captions + SRT aligned |
| §12 | Exported-video QA (no blank/missing scenes) | Working (final E2E) | Renderer ffprobe checks duration/streams; final `scripts/verify-e2e.mjs` run produced a 76.80s / 4.24 MB MP4 with video+audio for all 7 Present Continuous scenes (local espeak narration because Edge TTS is 403 on this network), with a real Wikimedia stock image attached to Scene 4; extracted frames confirm titles, diagrams, captions and media are present, not blank |
| §13 | UI (dashboard, editor, panels, library, assistant, preview, settings) | Partially working | Existing pages/controls preserved and completed (Stage 1). No separate dashboard route — Projects modal is the substitute. Fake storage bar and dead zoom/Help controls fixed |
| §14 | Hosting/code architecture (Lovable + GitHub, React/TS, Remotion) | Working (unchanged) | No migration; Supabase: no code or connection present, nothing altered |
| §15 | Tests: build/types, runtime smokes, bridge ops, TTS, extract, SRT timing, MCP | Working evidence per stage | `npm run build` after every stage; keyless API smokes; diagram render test (Stage 5) |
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
