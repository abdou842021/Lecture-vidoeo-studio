# LectureCraft → Lecture Video: complete functional transfer register

This register covers the relevant product behavior, implementation knowledge, design decisions, tests, research, and operational lessons found in LectureCraft. It is intentionally not a file-for-file port: Lecture Video remains a Next.js/React/Remotion application, so incompatible framework code is translated into its native architecture.

## Transfer principle

- Transfer every capability that improves lecture-to-video creation, editing, teaching quality, media, narration, preview, export, reliability, or project continuity.
- Reuse an equivalent destination capability instead of creating a duplicate subsystem.
- Translate behavior and contracts; do not transplant TanStack Start, Vite, Supabase browser clients, Drizzle, Lovable gateway code, or source-specific UI primitives.
- Keep secrets out of Git and client code.
- Delete a source implementation only after its destination equivalent is complete, verified, and recorded below.

## Implemented on the migration branch in this pass

| Capability | Destination implementation | State |
|---|---|---|
| Editable scene overlay layers | `video-engine/remotion/types.ts` adds optional backward-compatible `SceneVisualLayer[]`; `video-engine/remotion/EducationalVideo.tsx` renders sorted text/callout layers over the scene; `components/SceneLayerInspector.tsx` exposes editing controls; `app/page.tsx` mounts the inspector and interactive preview. | Integrated into editor preview and MP4 scene payload; browser-level interaction verification remains. |
| Teaching-scene presets | `lib/educational-presets.ts` provides concept, definition, process, comparison, cause/effect, worked-example, recap, and question/reveal presets; applying a preset preserves existing scene identity and content. | Implemented as reusable module; UI wiring and tests remain. |
| Educational video preflight | `lib/video-quality.ts` checks scene identity, duration, narration fit, text density, empty visuals, and layer geometry, returning actionable issues and a score. | Implemented as reusable module; UI/export wiring and tests remain. |
| Migration architecture specification | `docs/LECTURECRAFT_FEATURE_MIGRATION.md`. | Added. |


| Visual-layer editing primitives | `lib/visual-layers.ts` validates and normalizes overlay payloads, creates safe defaults, produces percentage-based preview styles, and reorders layers. | Added as a target-native utility; the newer `lib/scene-layer-editor.ts` and mounted inspector now provide the active editor integration, while automated regression tests remain open. |

| Shared lesson themes and accessibility tokens | `lib/lesson-themes.ts` provides four palettes, a safe default resolver, and WCAG-style contrast calculation. | Added as reusable target-native theme tokens; the Remotion renderer/editor still need to consume the resolver consistently. |
| Media relevance and rendition selection | `lib/media-intelligence.ts` ports bilingual search-term extraction, scene query construction, result relevance ranking, minimum-match selection, and aspect-aware rendition choice; `lib/media-matcher.ts` now uses relevance ranking for automatic image/video selection. | Integrated into automatic media matching with 16:9 default and optional portrait/square support; UI-level aspect propagation and attribution persistence still require verification. |
| Timeline calculations, clip geometry, and scene context actions | `lib/video-timeline.ts` now provides finite-value-safe frame/time conversion, contiguous frame layout, narration-tail duration, zoom-aware resize, and clip-width calculations. `app/page.tsx` uses the shared clip-width helper and a new `components/SceneClipContextMenu.tsx` for right-click scene actions: duplicate, split, merge-next, reorder, and delete. | Integrated into the timeline; browser-level context-menu, pointer, keyboard, and undo/redo verification remains. |
| Portable export artifacts | `lib/project-export-artifacts.ts` creates scene-timed SRT, privacy-conscious project manifests, and media-credit text for the target VideoScene schema. | Added as reusable utilities; UI download controls and full attribution persistence still require integration. |
| Expanded educational preflight | `lib/video-quality.ts` now also checks repeated media, repetitive visual modes, theme contrast, and caption timing alongside the initial checks. | Added to the deterministic report; export blocking policy and tests remain. |

| Markdown and CSV lecture ingestion | `app/api/documents/extract/route.ts` now accepts `.md`, `.markdown`, and `.csv` as UTF-8 text alongside the existing PDF/DOCX/PPTX/TXT and image OCR paths. | Implemented in destination API; format-specific fixture tests and extraction parity review remain. |
| Redacted service diagnostics | `lib/studio-diagnostics.ts` and `/api/studio/diagnostics` report configured AI providers and render-storage configuration without returning secret values. | Implemented as configuration diagnostics only; provider reachability and actual storage write/read probes are not yet performed. |
| Browser-persistent media vault | `lib/local-media-vault.ts` stores project background music, per-scene media, and narration files in IndexedDB; `app/page.tsx` restores them when a saved local project is reopened and preserves them when scenes are duplicated. | Implemented for same-browser persistence across refreshes; it is not cloud sync or cross-device storage. Private cloud asset storage, authenticated ownership, and server-side durability remain open. |
| Cloud save preflight validation | `lib/cloud-project-validation.ts` validates the complete scene snapshot, scene IDs/types/durations, project settings, media ownership references, and all local media sizes before the first database or storage write in `saveCloudProject`. | Implemented with regression coverage; authenticated live Supabase round-trip still requires the target cloud project and owner account. |
| Portable manifest and media-credit downloads | `app/page.tsx` now exports a time-indexed project manifest and deduplicated media credits from the current editor state. | UI actions added; needs browser verification and review of media attribution completeness. |

## Source capability inventory and destination mapping

### Studio editing and command model

| LectureCraft source | Behavior to retain | Lecture Video mapping |
|---|---|---|
| `src/editor/command-engine.ts`, `command-schema.ts`, tests | Immutable scene commands, validated batches, unique IDs, bounded undo/redo, split/merge semantics, safe media/audio invalidation after script changes. | Translate commands to the existing editor/project representation; do not import source `StudioProject` types. Current destination editor has basic undo/redo and scene operations; the full command contract is still to be integrated. |
| `src/video/scene-layers.ts`, `SceneLayersPanel.tsx` | Layer creation, selection, ordering, pointer positioning, keyboard nudging, z-order, text and callout overlays. | Renderer and data schema are implemented; interactive inspector, layer CRUD, drag/keyboard controls, and command-history integration remain. |
| `SceneClipContextMenu.tsx`, `timeline.ts`, `TIMELINE_CONTROLS.md` | Context actions, clip trimming, snapping, duration limits, zoom-aware resize, keyboard shortcuts, safe focus handling. | Map to the existing scene editor/timeline; verify which controls already exist before adding. |
| `StudioWorkspaceNav.tsx`, `WORKSPACE_UI.md` | Focused Edit/Media/Motion/Audio/Deliver workspaces, responsive panels, hamburger navigation, accessible roles and focus behavior. | Translate into the existing Next.js app shell; do not add a second shell. UI parity remains to be reviewed. |

### Educational design and visual quality

| LectureCraft source | Behavior to retain | Lecture Video mapping |
|---|---|---|
| `src/video/scene-presets.ts` and tests | Reusable lesson layouts, blank-scene behavior, preserve content, aspect-ratio compatibility. | Preset catalogue added in `lib/educational-presets.ts`; connect it to scene creation/patch UI and verify 16:9, 9:16, 1:1. |
| `src/video/lesson-themes.ts` and tests | Named themes, accessible palette tokens, consistent background/type/accent/spacing, preview/export consistency. | Destination currently has four background palettes and per-scene styling; a complete shared theme resolver and theme presets are still to be integrated. |
| `src/video/quality.ts`, `QualityReview.tsx`, tests | Pre-export checks for readability, timing, narration, missing visuals, text density, contrast, and actionable recommendations. | Initial deterministic checker added in `lib/video-quality.ts`; extend checks to contrast/theme and wire into preflight UI and export blocking/warnings. |
| `LectureDirectorDialog.tsx`, `GROK_LECTURE_DIRECTOR.md` | Teacher-level source analysis: central idea, objectives, concepts, sequence, difficult points, misconceptions, source gaps, narration, scene purpose, diagram structure. | Merge these pedagogical requirements into `lib/video-director.ts` and `/api/video/storyboard` while retaining the destination's provider fallback. Full structured analysis panel remains. |
| `src/video/GrammarScene.tsx`, `LessonComposition.tsx`, `LessonPlayerPreview.tsx` | Reusable animated educational scene rendering and synchronized preview. | Destination Remotion composition already serves preview/render; adapt only missing visual behaviors. |

### Lecture ingestion, assets, narration, and export

| LectureCraft source | Behavior to retain | Lecture Video mapping |
|---|---|---|
| `src/lib/lecture-extract.ts`, tests | Robust text extraction, Office ZIP validation, reading order, explicit unsupported formats, size limits, truncation warnings. | Destination `/api/documents/extract` already parses PDF/DOCX/PPTX/TXT and has image OCR support; compare edge cases and port missing validation/tests, not the browser-only parser wholesale. |
| `src/lib/media-providers.ts`, `supabase/functions/lecture-media/*`, `MediaAssetControls.tsx`, `OpenMediaSearch.tsx` | Image generation, free media fallback, relevance scoring, aspect-aware search, source/license/author attribution. | Destination `media-search.ts`, `media-matcher.ts`, and media API routes already cover free providers and optional Cloudflare generation; retain attribution and port missing ranking/aspect-aware behavior after comparison. |
| `src/video/AudioAssetControls.tsx`, `BackgroundMusicControls.tsx`, `supabase/functions/lecture-voice/*`, `narration.functions.ts` | Per-scene narration controls, project-level music, audio asset lifecycle, captions. | Destination TTS, asset-store, scene audio and Remotion audio exist; compare project-level music controls and durable asset lifecycle before porting. |
| `src/video/export-artifacts.ts`, tests | SRT, portable project manifest, source-file metadata, media credits, privacy-safe export. | Destination already exports MP4/SRT/project metadata/credits in parts; reconcile schemas and ensure all artifacts use the same approved project snapshot. |
| `src/video/browser-render.ts`, `register.tsx` | Browser preview/export parity and Remotion registration. | Destination uses Remotion and FFmpeg server-side; preserve one composition as the render source of truth. |

### Cloud projects, diagnostics, and AI services

| LectureCraft source | Behavior to retain | Lecture Video mapping |
|---|---|---|
| `src/lib/cloud-studio.ts`, `cloud-assets.ts`, `projects.ts`, `local-projects.ts` | Authenticated project ownership, save/load, stable scene IDs, asset linkage, deletion cleanup, local/cloud continuity. | Do not copy Supabase client/schema. Destination bridge project storage currently uses server filesystem under `RENDER_DATA_DIR`; persistence across ephemeral hosts and user-owned project library need a durable target-specific design. |
| `src/lib/cloud-diagnostics.ts`, `CloudConnectionPanel.tsx`, `error-capture.ts`, `error-page.ts` | Distinguish ready/missing/blocked/error, safe diagnostics, clear actionable errors. | Adapt as server-only health/readiness endpoints with redacted provider status; no credential values in responses. |
| `src/lib/lecture-ai.server.ts`, `lecture-ai.functions.ts`, Supabase AI functions | Provider adapters, structured analysis, validated scenes/diagrams, source-grounded teaching, provider/model reporting. | Use destination `generateWithFallback` and server routes. Do not add Lovable gateway or source Edge Functions. Structured teaching analysis remains to be wired. |
| `supabase/functions/lecture-analyze/*`, `lecture-director/*`, `lecture-media/*`, `lecture-voice/*` | Server-side provider calls, input validation, auth, media and narration workflows. | Reimplement only missing behavior through Next.js route handlers and current destination service modules; do not deploy/copy Supabase-specific functions. |

### Research and engineering lessons

| LectureCraft material | Retain in Lecture Video |
|---|---|
| `docs/REFERENCE_PROJECT_REVIEW.md` | Shared project manifest, provider adapters/fallback, word-aware caption grouping, diagram layout, provenance, render preflight, durable render jobs, media host allowlists, MP4 fast-start, audio probing/normalization, small narration gaps, smallest sufficient media rendition. |
| `docs/OPEN_SOURCE_DESIGN_ADAPTATION.md` | Adapt editor interaction patterns only after license review; no second canvas framework, app shell, database, or mandatory provider; AI changes must be previewed and approved. |
| `docs/STUDIO_ENGINE.md` | Deterministic validated mutations, immutable snapshots, revision tracking, atomic batches, undo/redo, AI command proposals rather than arbitrary JSON mutation. |
| `docs/TIMELINE_CONTROLS.md` | Direct clip trimming, snap behavior, drag/reorder separation, keyboard shortcuts, ignore shortcuts while typing. |
| `docs/WORKSPACE_UI.md` | Responsive focused workspaces, accessible controls, visible focus, side panels on small screens. |
| `docs/PLATFORM_AUDIT.md` | Preserve the documented bug findings, test evidence, deployment caveats, security limitations, and explicit non-implemented features; never turn an audit recommendation into a false implementation claim. |
| `roadmap.md` and source tests | Carry forward unfinished work, acceptance criteria, edge cases, and regression scenarios. Translate test intent into destination tests rather than copying framework-specific tests. |

## Source material intentionally not copied as product code

- TanStack Start/Vite router output, generated route tree, Vite config, Lovable project metadata and Lovable error reporting.
- Supabase client initialization, generated Supabase database types, Drizzle schema/migrations, and Supabase Edge Function deployment files. Their product behavior is mapped above, but the infrastructure is incompatible with the target architecture.
- Generated AI gateway model declarations, lockfiles, UI primitives, and generic components that duplicate Next.js/Lucide or are unrelated to the video workflow.
- Third-party reference-project source code and assets. Their design/engineering patterns are retained as descriptions; direct reuse requires exact license and dependency review.
- Any secret values or provider credentials.

## Deletion gate for LectureCraft

No source file is eligible for deletion merely because a destination module with a similar name exists. Delete a source implementation only when all of the following are recorded: (1) mapped destination implementation, (2) equivalent behavior for its important edge cases, (3) automated tests or reproducible verification, (4) destination build and render checks pass, and (5) no remaining source dependency. Until then, keep LectureCraft intact as a recoverable reference.

| Validated visual-layer editor operations | `lib/scene-layer-editor.ts` adds bounded layer creation/normalization, duplicate-ID rejection, add/update/remove/reorder, pointer positioning, and keyboard nudging against the target `VideoScene` contract. | Implemented as target-native operations; interactive React inspector is not yet mounted in the editor. |

## Current honest status

- A working migration branch exists in Lecture Video.
- Visual layer data and Remotion rendering, the interactive layer inspector with pointer/keyboard positioning, validated visual-layer utilities, an educational preset catalogue, and a deterministic video quality checker have been added on that branch.
- The preset and quality modules are not yet connected to the full editor UI/export flow.
- Command engine parity, interactive layer editing, themes, structured teacher analysis, durable user project persistence, diagnostics, and full regression tests remain open.
- No LectureCraft files have been deleted. No production build, browser render, or end-to-end test has been run for this branch yet.

## Latest source-to-target comparison (2026-12-11)

The source repository contains 170 tracked files; 78 tracked files are present in the target migration branch. This raw file-count comparison is not a feature-completion percentage: the source includes generated framework output, generic UI primitives, lockfiles, database migrations, and platform-specific files that must not be copied. The relevant product inventory is the behavior matrix above.

The following source capabilities remain explicitly open and must not be marked transferred merely because a related helper exists:
- Automated browser tests for the React layer inspector, pointer drag capture, keyboard movement, text/position/size/rotation/opacity/color controls, and z-order.
- Full command-schema parity and editor command-history integration with the actual editor state; ensure atomic batch failures leave state unchanged and preserve narration/media invalidation rules.
- Scene context menu and full timeline interaction parity (snapping, trim handles, zoom, keyboard shortcuts, focus management).
- Focused Edit/Media/Motion/Audio/Deliver workspace navigation and responsive accessibility behavior.
- Theme resolver applied consistently to editor, preview, diagrams, and Remotion render.
- Full educational quality-review UI and pre-export policy.
- Structured teacher-level analysis UI and schema-validated AI storyboard/diagram generation.
- Extraction edge-case parity and fixture tests, including malformed office packages, page ordering, scanned PDF warnings, and truncation.
- Media provider attribution/license/source persistence and aspect-aware matching end-to-end.
- Per-scene narration and project-level background music controls/mixing parity.
- Unified portable export artifacts and verified render/browser parity.
- Durable authenticated project/asset persistence and cloud recovery; filesystem diagnostics are not a substitute.
- Source-specific operational audit findings and acceptance tests translated into target-native tests.

No source files have been deleted. The source repository remains the complete reference until every relevant behavior above is implemented and verified in the destination.


## Follow-up implementation (2026-12-11, after the previous comparison)

- Added `components/SceneLayerInspector.tsx`: a mounted editor panel for adding/removing text and callout layers; editing text, position, size, font size, rotation, opacity, colors and alignment; and changing z-order.
- Extended the editor's persisted `Scene` shape with the existing backward-compatible `SceneVisualLayer[]` type. The inspector writes changes through the existing `updateSelected` path, so they participate in the editor's autosave and undo history.
- Added normalized layer rendering to the live canvas preview.
- Updated `video-engine/render-long-lecture.mjs` to sanitize and carry the same layer data into the Remotion `VideoScene` payload, closing the previous gap where layers could exist in editor state but be omitted from MP4 rendering.

- Added server-side render-payload validation for overlay layers: non-array payloads and more than 20 layers are rejected, and accepted layer data is normalized before MP4 rendering.
- The layer editor is connected to the editor panel, live preview, MP4 scene conversion, and server-side payload validation. Pointer dragging and arrow-key nudging are implemented; browser-level interaction and automated regression coverage remain open.
- Editor preview and Remotion export now use the same top-left percentage anchor and matching alignment/padding rules for overlay layers; verify the visual parity with an actual browser preview and rendered MP4 before declaring it fully tested.
- Added bounds-aware normalization, pointer placement, and keyboard nudging so an overlay remains inside the scene canvas even when its width or height is large.
- Extended the educational quality-review request to include the actual scene background, normalized overlay layers, and caption cues; the API now validates/normalizes those layers before inspection.
- Corrected the navy-theme contrast mapping and added a warning when an overlay's full bounds exceed the scene canvas.
- Matched editor preview and Remotion export anchors, alignment, padding, and box sizing to reduce preview/export drift.
- These changes have been committed to `migration/lecturecraft-to-lecture-video`; PR #8 remains a draft and has not been merged.

## Current verification boundary

The GitHub Actions checks for the latest migration commit must be read after the commit is pushed. A successful source edit or a green typecheck alone is not evidence of a browser interaction test or a completed MP4 render. Full production readiness remains unclaimed.

## Command-engine parity follow-up (2026-12-11)

- Scene merge now preserves visual layers from both adjacent scenes and assigns collision-safe IDs to layers imported from the second scene; narration remains combined and generated audio/captions are invalidated because their timing no longer matches.
- Scene split now refuses durations too short to form two valid one-second scenes and computes the first/second frame counts so both halves meet the minimum while preserving the original total frame duration.
- These are target command-engine corrections, not a claim that the source command schema or complete editor-history integration has been ported.
- CI evidence for the previous head: the GitHub Build check completed successfully; the End-to-End Video & Audio Verification workflow was still running when inspected. The new commit requires its own CI result. No browser-level pass or rendered MP4 result is claimed here.

## Timeline interaction follow-up (2026-12-11)

- Connected the timeline zoom controls to actual clip sizing instead of changing only the shared preview zoom value.
- Split timeline zoom state from canvas-preview zoom, so each workspace control now changes only its own view.
- Video, caption, and audio clip columns now use the same duration-derived width at each timeline zoom level, preserving vertical alignment while zooming.
- This closes the timeline zoom-display gap only. Trim handles, snapping, drag-to-reorder on the timeline, and keyboard timeline editing remain open and require separate implementation and interaction tests.

## Direct timeline editing parity (2026-12-11)

- Added a right-edge trim handle to each video timeline clip. Dragging previews duration while keeping the corresponding caption and narration lanes aligned; pointer release commits one scene-duration change through the editor's existing history stack, and pointer cancellation discards the preview.
- Trim calculations use the shared zoom-aware duration helper, snap to one-second increments, and clamp each scene between one second and thirty minutes.
- Added the source editor's keyboard workflow: Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z and Ctrl/Cmd+Y redo, Ctrl/Cmd+D duplicate, Alt+Up/Down reorder, Alt+Shift+Left/Right adjust duration, and Delete/Backspace remove a scene. Inputs and editable fields are excluded.
- Editor-level scene merge now preserves visual layers from both source scenes and assigns unique IDs to imported layers.
- These changes implement direct trim and keyboard editing in the destination's existing Next.js editor; they do not port the source React/TanStack UI components verbatim.
- Still not verified in a browser: pointer capture across touch devices, trim/reorder gesture coexistence, keyboard behavior in modal dialogs, and full undo/redo regression. CI must be checked on this new head before claiming build health.

## Command-engine source parity (2026-12-11, continued)

Compared the source `editor/command-engine.ts` and its command behavior with the target `lib/video-editor-commands.ts`, then extended the target-native engine:

- No-op rename, aspect-ratio, patch, and move commands now return the original project instead of creating redundant revisions/history entries.
- Scene duplication and splitting reject empty IDs; scene merge validates the resulting scene duration against the same 30-minute ceiling as other scene operations.
- Scene patching copies mutable bullets, caption cues, and visual-layer arrays rather than retaining caller-owned array/object references.
- Splitting now distributes bullet points across the two resulting scenes and invalidates stale audio/caption timing.
- Batch application now advances the project revision once per logical batch, and `commitVideoEditorBatch` records the entire batch as one undoable history entry. A failed command throws before a new project/history state is returned.

Remaining command-engine gap: the command model remains a target-native helper and is not yet the sole state mutation path for the React editor. The source Zod command-schema has not been copied because the target does not currently depend on Zod; external/untrusted command ingress still needs a target-native validation boundary before an AI adapter or API is connected.

## Narration duration alignment (2026-12-11)

- Wired the existing narrated-scene duration helper into both single-scene TTS generation and batch voice generation.
- A scene retains its current duration when it is already long enough; when narration exceeds it, the scene expands to cover the complete audio plus a 350 ms tail, rounded up to whole seconds for the editor's duration format.
- This prevents short narration from unexpectedly shortening a deliberately longer scene and avoids cutting off the end of generated narration.
- Actual playback/export timing still requires the pending end-to-end media workflow and a browser render; source-level wiring is not proof of a successful MP4.

## End-to-end educational theme integration (2026-12-11)

The source `video/lesson-themes.ts` defines four reusable lesson themes and diagram palettes. The target previously contained a matching theme catalogue, but it was not selectable in the editor or carried into Remotion scenes. The target now:

- Exposes a per-scene Educational theme selector with a legacy-template-background option.
- Applies selected theme background and foreground colors to the live editor preview.
- Persists the optional `themeId` in the existing scene/project JSON shape without changing legacy scenes.
- Carries validated theme IDs through the render payload into the Remotion `VideoScene` contract.
- Applies the same theme colors in the MP4 composition and uses the theme diagram palette for animated diagram steps.
- Passes the selected theme to quality review so contrast inspection evaluates the chosen theme rather than inferring only from the legacy background field.

The four theme definitions remain target-native in `lib/lesson-themes.ts`. Browser preview/MP4 pixel parity still needs visual regression verification; no claim of that manual verification is made here.

- Follow-up parity check: the editor's live diagram cards now use the selected theme's diagram palette as well, so the four-color palette is reflected in both preview and Remotion output rather than only in the exported video.

## Strict editor command validation (2026-12-11)

- Added `lib/video-editor-command-schema.ts` as the target-native counterpart to the source Zod command schema.
- Added strict discriminated validation for project rename/aspect ratio and scene add/patch/delete/duplicate/move/merge/split commands, including bounded scene durations, captions, layer geometry, colors, and the 20-layer limit.
- Added bounded batch validation (1–100 commands) and explicit `applyUntrustedVideoEditorCommand` / `applyUntrustedVideoEditorBatch` entry points so untrusted payloads are parsed before reaching the immutable engine.
- Added Zod as a target dependency. This is a validation utility; it does not yet replace the editor's current direct React state mutation path or imply that an AI command endpoint is already connected.

## Export-artifact parity and defect correction (2026-12-11)

Compared the target export helpers with the source `video/export-artifacts.ts`. The target helper contained escaped backslash sequences where actual line breaks are required, so generated SRT and media-credit files would contain literal `\\n` text instead of correctly separated lines. The NUL cleanup also matched the textual escape sequence rather than the actual NUL character.

Reworked `lib/project-export-artifacts.ts` to:
- Emit standards-shaped SRT entries with real CR/LF-safe text handling and scene-relative timing.
- Remove actual NUL characters and normalize line endings in exported text.
- Export a typed project manifest with stable scene ordering, start/end/duration, narration, bullets, theme, captions, layers, and media-presence metadata.
- Keep signed media URLs, storage paths, and credentials out of the portable manifest.
- Produce readable, deduplicated media-credit text with actual line breaks.

This helper is not yet connected to a complete import/export UI workflow, and no dedicated automated unit tests currently cover these export helpers. CI has not yet reported a run for this latest commit.

## CI failure investigation and correction — 2026-12-11

- The production build check passed on the previous PR head.
- The real 7-scene MP4 end-to-end job successfully prepared stock media, generated Arabic narration with the CI fallback, and synchronized scene captions before Remotion bundling.
- The render then failed because `video-engine/remotion/EducationalVideo.tsx` imported `@/lib/lesson-themes`. The standalone Remotion bundler does not inherit the Next.js TypeScript path alias configuration.
- Corrected the renderer import to the repository-relative path `../../lib/lesson-themes` in commit `6dd5f34d1bc2b04eb928e3486655d088bd69149d`.
- A new PR workflow run is required to verify the correction. The previous E2E result remains a failure and must not be reported as passed until the new run completes.

## Latest verification and source inventory comparison — 2026-12-11

### CI evidence for migration head `7be1c9b2e7ea557aab5fa5ddf1c93377e9166ef3`

- Build check for pull request #8: **passed** (run 48820576355), including dependency audit, Node syntax check for the render script, and `npm run build`.
- End-to-End Video & Audio Verification on the migration branch push: **passed** (run 48820571003). FFmpeg installation, dependency installation, Remotion Chromium setup, the real TTS/media/MP4 verification script, and artifact upload all completed successfully.
- A duplicate pull-request-triggered E2E run (48820576472) was still in progress when this entry was recorded. The successful push-triggered run is valid evidence for the exact same commit SHA.
- This verifies the CI sample render path; it is not a manual browser QA pass, nor proof that every project workflow or every user-uploaded asset combination works.

### Source inventory review

Compared the source repository tree at `ec5206698d7704afcc5bd1720c67110a9b5047ed` with the target tree at the verified migration head. The source tree contained 145 entries and the target tree 127 entries. A filtered review of 111 source application/code files found numerous source paths absent by name in the target. This is expected in part because the source uses TanStack Start, Supabase, Drizzle, and a different component stack; path absence is not by itself proof that a feature is missing. Each behavior must be mapped to a target-native equivalent and tested.

### Confirmed gaps from the source behavior review

- **Scene context menu:** source `components/studio/SceneClipContextMenu.tsx` provides a right-click action menu for duplicate, split, merge, reorder, and delete. The target currently exposes these operations through inspector/timeline buttons and keyboard shortcuts, but a matching right-click context menu has not been confirmed.
- **Audio asset controls:** source `video/AudioAssetControls.tsx` supports per-scene audio upload, duration metadata, and cloud asset records. The target has scene audio upload/TTS and duration alignment through its existing local render pipeline; durable authenticated asset records are not equivalent and remain unimplemented.
- **Background music:** source `video/BackgroundMusicControls.tsx` supports private cloud upload, replace/remove, and saved volume. The target already supports local background-music selection, volume, upload with render request, and FFmpeg mixing in `video-engine/render-long-lecture.mjs`; durable cloud persistence and reopen-after-refresh behavior remain unimplemented.
- **Cloud project/assets:** source `lib/cloud-studio.ts` and `lib/cloud-assets.ts` depend on authenticated Supabase project and storage behavior. The target's local/browser and filesystem persistence is a different model. No equivalent authenticated cloud recovery and private asset library has been verified. Do not copy source Supabase credentials or platform wiring.
- **Timeline:** target already has zoom, trim, split/merge, move, keyboard shortcuts, and undo/redo paths recorded above. Snap-to-grid, drag-to-reorder, touch pointer behavior, and full browser regression still need verification.
- **Source-specific generic UI primitives and generated framework files:** intentionally not copied; use the target's existing design system and framework rather than duplicating the source runtime.

No source files were removed. Do not treat the filtered path comparison as a transfer-completion percentage. Remaining work is tracked by behavior and acceptance evidence, not by file count.

## Background music volume boundary fix — 2026-12-11

- The editor settings allow a music volume of 0%, but the FFmpeg export mixer previously clamped every value to a minimum of 5%, making the UI's mute setting ineffective in the final MP4.
- Updated `video-engine/render-long-lecture.mjs` to accept finite volume values from 0 through 0.8, retain the 0.18 default for invalid values, and preserve the existing upper bound.
- This is a source-level defect correction. The next E2E run must verify that a zero-volume music track produces a valid output with the expected audio stream; no dedicated zero-volume fixture has passed yet.

## Follow-up parity review — timeline and audio controls

- Compared the source `src/video/timeline.ts` and `src/video/timeline.test.ts` with the destination timeline utilities. The destination now keeps frame counts in the Remotion-native unit (`durationInFrames`) while applying finite-value guards and using one shared clip-width calculation in the editor.
- The destination already provides scene narration generation/upload, per-scene audio attachment, background-music upload, volume control, render-time FFmpeg mixing, and MP4 audio-stream verification. These are native destination equivalents; the source Supabase-backed asset library is not a safe direct transplant because this app currently uses local project persistence and has no matching Supabase auth/schema/storage contract.
- Remaining audio parity: durable persistence of uploaded audio/music across refreshes and projects, private cloud asset management, and end-to-end verification of music/narration mixing. Do not mark source cloud asset persistence as transferred until implemented with an explicit destination storage design.

- Added a target-native scene clip context menu, adapting LectureCraft's `SceneClipContextMenu` actions to the destination's existing scene model and history/commit pathway. The menu is attached to timeline clips and performs actions by the clicked scene ID rather than relying on potentially stale selected-scene state. Duplicate now creates independent browser object URLs and carries the attached media/audio `File` references to the duplicate scene so export does not silently lose local uploads.
- The context menu is a functional UI integration, but its browser interaction and keyboard accessibility have not yet been manually verified.

## Local media continuity adaptation — 2026-12-11

- Translated LectureCraft's durable project-asset behavior into a destination-native IndexedDB vault instead of copying its Supabase client, auth, or schema.
- Background music, uploaded scene media, and per-scene narration are stored by project and scene identity; saved local projects restore the original files and preview URLs after refresh. Duplicate and delete operations now maintain the corresponding media records.
- This is browser-local persistence only. It does not provide account-based private cloud storage, cross-device synchronization, or a server-side backup. The destination's current Render filesystem asset store remains separate and may be ephemeral when `RENDER_DATA_DIR` is not configured.

## IndexedDB deletion transaction hardening — 2026-12-11

- Reviewed the local media vault's project-clear path after wiring refresh persistence.
- Replaced the prior two-database-read sequence with one read/write IndexedDB transaction: it reads the store and deletes only records matching the requested project ID within that transaction.
- Added explicit handling for read failure, transaction abort, and transaction failure so callers receive a rejected promise rather than a false success.
- This reduces the window for races between listing and deletion and avoids opening a second database connection during a clear operation.
- The change is source-reviewed but still requires the next CI build and a browser-level IndexedDB regression test; it does not change the browser-local-only persistence boundary.
## Lecture document extraction parity review — 2026-12-11

- Compared LectureCraft's `src/lib/lecture-extract.ts` and its extraction tests with the destination's `app/api/documents/extract/route.ts`.
- The destination already has a server-side extraction pipeline for searchable PDF, DOCX, PPTX, TXT, Markdown, CSV, and PNG/JPG/WebP OCR, with file-size and expanded-PPTX limits, page/slide markers, warnings for scanned or textless pages, and a 1.5-million-character processing cap. This is a target-native implementation and is broader than the source's browser-side text extraction formats.
- Found a user-facing mismatch: the extraction API accepted PPTX, Markdown, CSV, and images, but the file picker exposed only PDF, DOCX, and TXT. Updated `LectureBeautifierWorkspace` to advertise and allow all formats supported by the API.
- Image OCR still requires the server-side `GEMINI_API_KEY`; selectable-text PDF extraction does not perform OCR on scanned pages. The upload UI must continue to show extraction warnings and users should review OCR output.
- The target's 25 MB file cap and 1.5-million-character extraction cap intentionally differ from the source's 80,000-character browser extraction limit; do not lower the destination limits merely for literal parity.
- The extraction route and the newly expanded upload picker still require CI/browser verification on the current migration head.

## Production workspace navigation adaptation — 2026-12-11

- Translated the source `StudioWorkspaceNav` behavior into a destination-native React component, `components/StudioWorkspaceNav.tsx`, and mounted it directly below the existing editor top bar.
- Added five accessible workspace tabs: Edit, Media, Layouts (the source Motion workspace), Audio, and Deliver. Each tab routes to the destination's existing editor surface, media library, scene-template dialog, audio attachment picker, or export dialog rather than creating duplicate subsystems.
- Added a hamburger project/studio menu for new scene, open projects, save-status feedback, settings, and export; added Library and Properties shortcuts that open the existing media library and settings/property surface.
- Added responsive styling for narrow screens, horizontal tab scrolling, visible keyboard focus, menu dismissal on outside pointer press and Escape, and tab/menu ARIA roles.
- This is a navigation/orchestration layer, not a claim that the destination now has a cloud project library or a separate audio/motion engine. The Open action opens the destination's existing local Projects dialog; Save reflects the existing automatic local persistence. The source's authenticated cloud-save behavior remains unimplemented.
- Browser interaction and mobile visual regression tests remain required.

## Verification update — migration head before workspace navigation

- Build check run `48824212719`: **passed**.
- End-to-end video/audio run `48824212627`: **passed**, including real TTS/media workflow, Remotion MP4 verification, and artifact upload.
- These runs verify the earlier head `c81e4f90c4b44e8d3d35a55a89b13e12b32357b4`; they do not verify the new workspace-navigation commits. New CI runs are required for the current head.

## Visual-layer direct manipulation — 2026-12-11

- Revisited the source `src/components/studio/SceneLayersPanel.tsx` and `src/video/scene-layers.ts` against the destination's existing `SceneLayerInspector` and `scene-layer-editor` utilities.
- Adapted the missing direct-manipulation interaction into `components/SceneLayerInspector.tsx`: the selected overlay can now be repositioned by dragging its marker on a 16:9 positioning stage; arrow keys nudge it and Shift increases the movement step.
- Reused destination-native `moveSceneLayerToPointer` and `nudgeSceneLayer` helpers, preserving the target schema and existing grouped edit/history flow instead of copying the source implementation verbatim.
- Added responsive-sized positioning-stage styling and visible keyboard focus in `app/globals.css`.
- The destination already had numeric geometry, color, opacity, alignment, rotation, layer ordering and deletion controls; this transfer closes the pointer/keyboard positioning gap, but it is not a full replacement of the source's separate multi-layer stage UI.
- Pending verification: current-head build, E2E, browser pointer-capture behavior, keyboard interaction and visual regression.

## File-by-file inventory clarification

- The source repository contains 170 tracked files; many are framework scaffolding, generated artifacts, Supabase-specific integration, UI primitives or deployment configuration. These are not safe or meaningful to copy as same-path files into the Next.js/Remotion destination.
- Transfer is being assessed by capability and dependency graph, not raw filename equality. The source files that contain reusable product behavior are being mapped to destination-native equivalents; incompatible Vite/TanStack/Drizzle/Lovable scaffolding and generated files are excluded unless a concrete runtime dependency is identified.
- The source cloud/Supabase subsystem remains a major open capability and must be adapted only after checking destination auth, schema, storage policies and server-side secret handling.

## Scene media relevance and aspect-ratio ranking — 2026-12-11

- Adapted the source `src/video/media-relevance.ts` behavior into destination-native `lib/media-relevance.ts`: English/Arabic stop-word filtering, normalized query terms, scene query construction, descriptive overlap scoring, image-resolution weighting, aspect-fit weighting and provider-order fallback.
- Integrated ranking into `components/FreeMediaLibrary.tsx`; results are re-ranked against the current search text rather than displayed solely in provider return order.
- Passed the actual project output aspect ratio from `app/page.tsx` to the library, so landscape, portrait and square projects rank matching media dimensions appropriately.
- Manual selection remains explicit; the ranking does not auto-attach a result based only on score. The source's stronger auto-attachment confidence gate is not needed by this destination's manual media-library workflow.
- No new test framework was added: the destination package currently has no Vitest/Jest test runner. Build and real workflow checks are being used while a lightweight test strategy is evaluated.
- Pending verification: current-head build, E2E, and manual review of ranking for Arabic/English queries and portrait/square assets.

## Aspect-aware provider queries and rendition selection — 2026-12-11

- Extended the adapted media relevance module with `selectMediaRendition`, which chooses an adequate rendition near the requested output aspect ratio and avoids selecting the largest file by default.
- Updated the destination media-search API to accept only the supported `16:9`, `9:16`, and `1:1` aspect-ratio values; unsupported values safely fall back to landscape.
- Passed the project's actual ratio from the media library to the API and included it in the search cache key, preventing portrait/landscape result collisions.
- Pexels and Pixabay requests now request the closest supported orientation; Pixabay video rendition selection uses dimensions rather than always preferring the large rendition.
- Pending verification: current-head production build and E2E, plus provider-response checks. Third-party APIs may omit rendition dimensions; the helper has a URL-presence fallback for such results.

## Provider rendition and orientation adaptation — 2026-12-11

- Extended the destination media-search request with a validated output ratio and included it in cache identity.
- Adapted source rendition selection to destination provider schemas, including Pexels `link` and Pixabay `url` renditions.
- Both Pexels photo/video search and Pixabay photo search now request the closest supported orientation. Pexels video files and Pixabay video renditions are selected by dimensions and target ratio, preferring the smallest rendition that meets the output frame requirement.
- Provider responses without dimensions fall back to the first usable media URL instead of failing selection.
- This completes the source's core `media-query.ts` / `media-relevance.ts` behavior in the destination's existing server-side search route, without copying its Supabase Edge Function or TanStack components.

## Instructional visual-quality checks — 2026-12-11

- Compared the source `src/video/quality.ts` with destination `lib/video-quality.ts`.
- Adapted source checks that map cleanly to the destination schema: low-contrast accent colors, excessive overlay-layer density, sparse diagram-layout content, and overlong scene subtitles.
- Retained the destination's existing frame-based timing, caption-cue validation, narration overflow, repeated-media, visual repetition, and bounded geometry checks; the source's Blob/browser MP4 verification is not copied because the destination verifies rendered MP4 artifacts in its server-side E2E pipeline.
- The destination quality checker remains advisory and non-destructive; it reports issues without rewriting lesson content.

## Media relevance integration and provider rendition selection — 2026-12-11

- Completed the previously added relevance helper integration: when opening the free-media library for a selected scene, the search phrase is now assembled from its explicit media query, visual text, title and a small number of meaningful narration/description terms. English and Arabic stop words are filtered.
- Extended provider requests to carry the validated output ratio (16:9, 9:16 or 1:1). Pexels now requests matching image/video orientation; Pixabay requests vertical/horizontal images and selects the closest suitable video rendition; results cache is partitioned by query and ratio.
- Added `selectMediaRendition` to choose a video file by output orientation and adequate resolution instead of always taking the provider's largest rendition.
- The UI still requires a deliberate user selection; no search result is attached automatically.
- CI on commit `ec357a1f0859d484f81867a0a3716bec11f3fe54` passed both production build and end-to-end video/audio verification. The media-search changes after that commit require their own fresh workflow run.

## Media provider compatibility review — 2026-12-11

- Compared the source `src/video/media-query.ts` rendition-selection contract against the destination implementation.
- Found and corrected a provider-shape mismatch before verification: Pexels video renditions expose their media URL as `link`, while Pixabay uses `url`. The destination selector now accepts both forms, preventing valid Pexels videos from being discarded during aspect-aware selection.
- This correction is included in `lib/media-relevance.ts`; it is a compatibility fix discovered by the file-by-file comparison, not a new UI feature.
- Current media-provider path is now: scene-aware query → ratio-aware provider request → aspect/size rendition choice → relevance ranking → user-confirmed attach.
- Fresh CI results for the latest media-provider changes are not yet available; do not treat the earlier successful build/E2E run as covering these commits.

## CI syntax regression found and corrected — 2026-12-11

- The latest production build exposed a malformed Unsplash URL expression in `lib/media-search.ts`: a JavaScript template interpolation had been placed inside a normal quoted string, causing a compile-time syntax error.
- Replaced it with an explicit validated orientation variable (`portrait`, `squarish`, or `landscape`) and URL concatenation before calling the provider.
- The correction is committed on the migration branch. A fresh build/E2E run is required to verify it; the prior failure remains recorded and is not described as passing.

## Lesson-theme resolver hardening — 2026-12-11

- During the source/destination comparison, found that the destination theme resolver used the JavaScript `in` operator against a normal object. Prototype property names such as `toString` could therefore be accepted as theme IDs and return a non-theme value.
- Added `isLessonThemeId` using `Object.hasOwn` and routed `getLessonTheme` through that own-property check. Unknown and prototype-inherited names now fall back to the safe `clear-light` theme.
- This is a destination correctness fix in the transferred theme subsystem; current CI verification is still pending.

## Pedagogical AI Director analysis and approval — 2026-12-11

- Adapted the source LectureCraft director's structured teaching-analysis behavior into the existing destination-native `/api/video/auto-produce` pipeline and `lib/video-director.ts`.
- The AI response now includes a validated/sanitized analysis payload: central idea, learner level, learning objectives, prerequisites, key concepts with explanations, likely misconceptions, and source gaps. Lists and text are bounded before returning to the client.
- Expanded the destination AI Director dialog with an optional lecture-source text field, preserving the existing prompt-only workflow. The request now passes both prompt and source text to the already-supported server route.
- Changed the UI from immediate timeline replacement to a review-first proposal: users can inspect the teaching analysis, warnings and proposed scenes, then explicitly approve or discard. Approval supports replace or append; replacement is undoable and append assigns fresh scene IDs.
- This is a destination-native adaptation; no TanStack server functions, Supabase client, or source component styles were copied.
- Pending verification: production build, E2E, and manual browser review of proposal review/apply flows.

- Added responsive styling for the director's analysis/proposal review panel so long analyses remain scrollable within the dialog on smaller screens.

## Migrated utility regression coverage — 2026-12-11

- Added a Node built-in test suite and CI step for migrated layer normalization/CRUD, pointer and keyboard movement, contiguous timeline math, narration duration, media-query relevance, and aspect-aware rendition selection.
- The first run exposed a test expectation error, not an implementation failure: the timeline resize helper converts 10 pixels at 100% zoom into one second, while the test initially supplied 100 pixels but expected one second.
- Corrected the fixture to use a 10-pixel drag. The next current-head CI run must confirm the complete suite passes.


## Editor command-engine regression coverage — 2026-12-11

- Rechecked the source `src/editor/command-engine.ts` against the destination-native `lib/video-editor-commands.ts` and `lib/video-editor-command-schema.ts`.
- The destination already contains the translated immutable command model, strict Zod validation, bounded atomic batches, and bounded undo/redo history. The previous migration suite did not exercise these commands directly.
- Added `tests/editor-command-regression.test.mjs` and included it in `npm run test:migration`. The new cases cover project rename/aspect ratio, scene add/patch/duplicate/move/delete, last-scene and duplicate-ID guards, adjacent merge, narration split and stale audio/caption invalidation, atomic batch failure, bounded undo/redo, and rejection of malformed untrusted commands.
- Changed only the two command modules' imports from TypeScript path aliases to equivalent relative imports so Node's built-in test runner can load the same production modules. Runtime behavior and the Next.js alias configuration are unchanged.
- The command engine remains a validated reusable module; the main editor's ordinary UI mutations still use its existing `commit` / `updateSelected` state pathway. Do not claim the command engine is yet the single mutation path for all editor controls.
- Current migration head after this addition: `2e5ea036c8705a6fe4e97d8fd687fc9cac5cc20`. GitHub Actions runs for this exact head were not yet visible at the time of this register update; treat the new command tests and current-head build as pending until their run results are reported.


## Command-test CI failure and ESM import correction — 2026-12-11

- The first current-head Build check reached the new migration test step and failed before executing the new command cases: Node 22 could not resolve the extensionless runtime import `./video-editor-command-schema` from `lib/video-editor-commands.ts`.
- The seven existing migration utility tests passed in that same run; the new command test file failed to load, so no command-engine test result was claimed.
- Corrected the runtime import to `./video-editor-command-schema.ts` in commit `7753624d73b58dcb655ab65e7382a1d2fb4f8b62`. This is a Node ESM resolution fix; the import remains compatible with the TypeScript/Next.js toolchain.
- A fresh Build and End-to-End workflow run for the corrected head is still required. Do not report the correction as verified until those workflows finish.


## Export artifact and Gemini TTS functional port — 2026-12-11

- Added regression tests for scene-timed SRT generation, portable project-manifest privacy (no signed media URLs or storage paths), and media-credit de-duplication.
- Inspected all four active source Supabase Edge Functions and mapped them to the destination architecture:
  - `lecture-director` and `lecture-analyze`: their instructional analysis/storyboard responsibilities are adapted into the destination's server-side AI Director and provider-fallback pipeline, with review-before-apply behavior.
  - `lecture-media`: media search and image generation are split into destination-native `/api/media/search` and `/api/media/generate-image` routes, with server-side provider keys and request limits.
  - `lecture-voice`: the Gemini TTS provider was missing from the destination's existing Edge Neural/Groq voice engine. Added an explicit `gemini:kore` provider to `lib/tts.ts`, using the source Gemini Interactions audio contract, bounded style input, a 6,000-character per-scene limit, WAV validation, FFmpeg normalization when available, duration measurement and generated captions. The existing `/api/video/tts` route now passes the style setting; `.env.example` and README document `GEMINI_TTS_MODEL`.
- Added three Gemini TTS regression tests (provider visibility, missing-key behavior, and the text limit), plus three export-artifact regression tests. The suite now contains 21 test cases across the migration, command-engine, and Gemini TTS files.
- Source cloud persistence was audited separately. Its Supabase schema contains `projects`, `scenes`, `assets`, `source_files`, `render_jobs`, and `job_events`, with RLS enabled, plus a private `studio-files` bucket. The connected Supabase project is the source Lecture Studio backend, not a separate destination backend. Reusing it would mix the two apps' user data and is not an acceptable migration. No source project ID, credentials, or service-role secrets were copied. Cross-device cloud save/restore therefore remains open until a separate destination backend is provisioned and configured.
- Current-head Build and real MP4/TTS E2E workflows were triggered after these changes; their results are pending. Earlier head `178e26e11d52ad9e9d85c0b7ceaf8de4daba0e68` passed both the production build and the real Present Continuous MP4/TTS E2E workflow, including artifact upload.

## Semantic diagrams, timed visual cues, and grammar lessons — 2026-12-11

- Recompared the source `src/video/types.ts`, `src/video/LessonComposition.tsx`, and `src/video/GrammarScene.tsx` against the destination Remotion scene schema and renderer.
- Confirmed the target already had equivalent foundations for themes, contrast checking, scene layers, timeline math, quality scoring, workspace navigation, media search, and PPTX/Markdown/CSV extraction. These were not duplicated or copied from source.
- Added optional semantic graph data to the destination `VideoScene`: node IDs/labels/optional percentage coordinates and typed edges. The Zod scene/command schema validates unique node IDs and ensures every edge references an existing node.
- Extended the AI Director prompt and parser to request and safely normalize source-grounded diagram graphs, bounded node/edge counts, and timed visual cues. Invalid or unsupported graph edges are discarded rather than emitted.
- Added Remotion graph rendering with animated node/edge appearance and time-based node highlighting. The editor canvas preview now shows graph nodes and their labelled relationships.
- Added timed cue support for title, bullet, node-highlight, and caption events, with bounded times and text. Cue data is carried through editor commands, long-lecture render conversion, and MP4 scene payloads.
- Adapted the source bilingual grammar-scene contract into a destination-native `grammarVisual` schema. The AI Director can return stages for title, usage, formula, affirmative, negative, question, spelling, keywords, and practice, with Arabic translations and a timed practice-answer reveal. The Remotion renderer and editor preview now display these stages.
- Updated the portable project manifest so semantic diagrams, visual cues, and grammar teaching data survive export/import workflows.
- Extended deterministic quality review to flag invalid graph relationships, cues outside the scene duration, and practice answers scheduled after the scene ends.
- Added regression tests for graph/cue/grammar command history, validation, portable-manifest preservation, and preflight warnings.
- The target's PDF/DOCX/PPTX/TXT/Markdown/CSV and image-OCR extraction path was checked against the source extraction utility. It already supports the source formats plus image OCR and larger bounded text extraction; no duplicate extractor was copied.
- Remaining gaps after this pass: browser-level visual and interaction verification; source's exact illustrated GrammarScene artwork/animations (the learning stages and bilingual reveal behavior are adapted, not pixel-copied); full UI parity for all source workspace sub-panels; and durable cross-device user-owned project/asset persistence. Source Supabase data and credentials remain intentionally separate from the target's Render architecture.
- CI is being rerun for the latest migration head. Do not treat the current changes as production-build or real-render verified until the latest Build and E2E jobs finish.


## Final comparison pass — renderer and voice-control parity — 2026-12-11

- A source-to-target renderer review found two consecutive identical diagram branches in the target Remotion renderer. The first returned before the second, making timed `highlight-node` cues unreachable. Consolidated them into one branch that retains progressive node/edge animation and applies the latest eligible cue to the matching node. This restores a source-supported teaching-animation behavior rather than merely moving source code.
- The Gemini TTS provider was implemented in the server pipeline but was not yet exposed in the editor's voice selectors. Added `gemini:kore` to the shared voice options used by the scene inspector, settings, and director workflow, and added a regression test that checks the UI selector wiring.
- The latest fully completed verification before these two final changes passed both production build and real MP4/TTS E2E, including upload of the generated Present Continuous MP4. A new build workflow was triggered for the latest commit; its result is pending at the time of this update.
- Reconfirmed functional parity already present in the target: educational scene presets are wired into the template workspace; named themes are selectable and consumed by Remotion; deterministic quality review is connected to the export center; editable visual layers are available in the inspector and renderer; browser IndexedDB retains local scene media/audio/music; portable project backup, manifest, SRT, media-credit, and standalone HTML exports are available.
- Remaining functional gaps, not safe to mark as transferred: authenticated multi-device cloud project save/restore and private durable asset lifecycle; full source command-engine batch/history semantics (the target has its own undo/redo and scene actions, but not the same validated command contract); source lecture-director's complete teacher-analysis report (objectives, misconceptions, source gaps, scene purpose, structured diagram plan) beyond the target's current storyboard/director proposals; OCR parity for scanned PDFs and broader extraction edge cases; end-to-end persistence and completeness of media license/creator metadata; and production-grade queued rendering on durable worker infrastructure. The source README itself also documents limitations around OCR, browser-only export, and restoration of all scene media, so those are not falsely described as complete source capabilities.
- The source Supabase cloud implementation is intentionally not copied: its connected backend belongs to LectureCraft, and using it for Lecture Video would mix app data. The target's existing bridge filesystem store is not a substitute for authenticated multi-user cloud projects and may depend on a configured persistent Render disk. A dedicated target backend/storage decision and owner-auth model are required before this feature can be completed safely.

## Current-head verification update — 2026-12-11 21:08 UTC+1

- Verified pull request #8 head: `a238bb285b9ef4c2ca2fa772daa678c8b591228e`.
- GitHub Actions Build check run `48855394773`: completed successfully. Its steps confirm dependency installation, migrated-feature regression tests, dependency vulnerability audit, Node syntax check for the long-lecture renderer, and `npm run build` all passed.
- GitHub Actions End-to-End Video & Audio Verification run `48855394822`: completed successfully. Its steps confirm FFmpeg installation, dependency installation, Remotion Chromium preparation, real TTS/media/Present Continuous MP4 verification, and verified MP4 artifact upload all passed.
- These results apply to the exact PR head above. They supersede the earlier pending-verification notes for this head; they do not prove browser/mobile interaction parity, external provider availability beyond the tested workflow, or cloud persistence.
- Functional transfer is **not complete**. The remaining blockers are still: (1) a separate destination-owned authenticated backend and private durable asset storage for cross-device projects; (2) wiring the validated command engine into the editor's single mutation/history path; (3) browser-level integration and preview/render parity checks for layers, themes, workspaces, attribution, import/export, and IndexedDB recovery. No source credentials or source Supabase project configuration may be reused.

## Editor command-engine integration — 2026-12-11

- Added `lib/editor-scene-command-bridge.ts` to translate the destination editor's numeric scene IDs, mm:ss durations, narration, visual text, media, captions, themes, diagrams, cues, grammar visuals, and layers into the validated Remotion command document and back.
- Routed the editor's shared `commit()` transaction and selected-scene patch path through the command engine. The transaction adapter emits validated add/patch/delete/move operations, applies them atomically, preserves target-only scene metadata, and keeps at least one scene during full replacement.
- Mapped narration audio into the command document and clear stale generated voice metadata when the narration changes.
- Added `tests/editor-scene-command-bridge.test.mjs` for edits/reordering, metadata retention, replacing the only scene, and atomic rejection. Added it to `npm run test:migration`.
- Scope limitation: this is an integration step, not full command-engine parity. Legacy array-based undo/redo remains in the page; TTS/AI result handlers and some direct state updates still bypass the shared transaction adapter. Those paths must be migrated before the single-mutation-path item can be marked complete.
- Current branch head at this update: `9719d667ed6b511067abba717c933f714f921006`. CI runs started for the immediately preceding commit were cancelled when newer commits superseded them. No passing build or end-to-end result has yet been confirmed for this head. Run both workflows after the integration settles, then fix any type/test/build failures before continuing to mark this area complete.

## Latest editor-history migration update — 2026-12-11

This section supersedes earlier statements in this register that described the editor's undo/redo and narration-result paths as wholly outside the validated command bridge.

- The editor's undo and redo restoration now pass their target snapshots through `applyEditorSceneTransaction`, so restored states are validated and applied through the destination command engine rather than assigned directly.
- History restoration has an explicit `preserveAudioOnNarrationChange` option. Ordinary narration edits still invalidate stale generated voice, duration and captions; undo/redo can restore the audio and captions that belong to the restored narration snapshot.
- Single-scene TTS generation now records an undo checkpoint. Batch voice generation records one checkpoint for the completed batch.
- Added a regression case proving that history restoration can recover the matching narration asset while ordinary script edits still invalidate stale audio.
- The Node test runner exposed an extensionless runtime import in the editor bridge; it was corrected to `.ts` in commit `432270f8dc0b3f742d4217fba2fbd2ea6e694728`.
- The immediately preceding Build workflow failed at the migration-test step because of that import-resolution error; the other 27 tests passed. The E2E workflow for that run was cancelled when the PR head advanced. The follow-up import-fix workflows were started, but the editor-history commits made them stale; fresh Build and E2E results are still required for the latest head.
- Remaining editor work: audit every remaining direct state mutation (especially hydration/restoration and any non-scene project settings), ensure AI proposal application and scene/media operations consistently participate in one history policy, and verify the behavior in an actual browser.
- Durable authenticated cloud projects and private asset storage remain unimplemented. The connected Supabase project belongs to LectureCraft and must not be reused for Lecture Video. This requires a separately provisioned destination-owned backend and credentials; no credentials have been invented or copied.

## Project-backup import hardening — 2026-12-11

- Project backup import now requires the supported schema version and a bounded scene count, rejects missing/duplicate numeric IDs and malformed required fields/durations, and validates each imported scene against the strict destination Remotion scene schema before changing the active project.
- Imported scenes pass through the destination editor command bridge. The importer preserves the existing project and its IndexedDB media by assigning the import a new local project ID instead of clearing the current project's media vault.
- Added a regression test for rejecting malformed imported scene data. Strict validation is scoped to untrusted backup imports; it is not imposed on every live editor transaction.
- Build check passed for commit `328c7ca2d175682576fc76854ebb986aa8766180`, which included the undo/redo and TTS-history changes. The E2E run for that commit was cancelled when newer commits superseded it. The subsequent import-hardening commits are not yet covered by a completed current-head Build/E2E run; do not claim them verified until fresh workflows complete.
- Latest known migration branch head at this note: `3be49cb5036f2231b6f222a13ed78f5091ceb6d5`.



## Audio workflow parity follow-up — 2026-12-11

- Added an in-editor background-music preview with native playback controls, matching the source project's preview capability. The preview volume follows the export mix setting, and temporary object URLs are revoked when the selected file changes or is cleared.
- Hardened batch narration history: the single undo checkpoint is now recorded before the first successful scene mutation, so partial batch progress remains reversible if a later synthesis request fails.
- The destination render pipeline already loops background music to the MP4 duration, mixes it under scene narration with FFmpeg, applies the configured music volume, and verifies the resulting MP4 contains audio when expected.
- These two latest editor changes have not yet received a completed current-head CI result. Do not mark the audio workflow fully verified until the latest Build and Video/Audio E2E workflows pass.
- Still open: cloud-authenticated project and asset persistence on a separate destination-owned backend; full audit of remaining editor mutations and browser/mobile parity; full source-to-destination functional matrix review.

## Authoritative functional status — 2026-12-11

This matrix supersedes earlier interim status notes in this register.

| Capability | Current status | Destination evidence / limitation |
|---|---|---|
| Scene creation, delete, duplicate, reorder, split, merge, trim and context actions | Implemented | Destination-native scene operations; merge preserves visual fallback, bullets, diagrams, layers and local media. |
| Scene layers and inspector editing | Implemented | Layer CRUD, position, size, order and Remotion rendering are present. Manual pointer/keyboard review remains. |
| Editor mutation and undo/redo | Functionally implemented; architecture partially unified | Scene snapshots are applied through the validated command bridge. Undo/redo restore matching narration assets; the UI still uses bounded snapshot arrays rather than the engine's native history object end-to-end. |
| TTS and narration lifecycle | Implemented for supported providers | Gemini TTS validation/normalization, voice generation checkpoints and stale-audio invalidation are covered by regression and E2E workflows. |
| Background music and local media | Implemented locally | IndexedDB storage, scene/media identity checks, split/merge handling, looping playback preview and MP4 mixing exist. This is browser-local, not cross-device cloud storage. |
| Project backup import/export | Implemented with a media limitation | Versioned backup validation, unique scene IDs, destination schema validation, settings restore and separate-project import are present. Local binary media files are not embedded in the JSON backup and must be reattached unless separately available in the browser vault. |
| Lecture intake and document workflows | Implemented in destination | PDF/DOCX/PPTX/TXT/MD/CSV/image intake, multi-document merge, duplicate cleanup, analysis, beautification, slide creation and video storyboard/auto-production paths exist. Scanned PDF OCR remains outside the source's completed extraction capability; image OCR is a separate path. |
| AI Director, storyboard and educational presets | Implemented with review workflow | Structured analysis, storyboard generation, diagram proposals and scene presets are present; users retain control over applying generated changes. |
| Media search, provenance and credits | Implemented; lifecycle audit partial | Provider/author/source/license fields and media-credit exports exist. A full manual save/reopen/import audit across every provider remains. |
| Quality review and export diagnostics | Partially implemented | Scene timing, captions, empty visuals and related diagnostics exist. Full pre-export blocking and visual comparison against the final MP4 still need browser verification. |
| Workspace parity and responsive interaction | Partially implemented; manual verification pending | Edit/media/audio/delivery and related tools exist. Desktop/mobile interaction review is still outstanding. |
| Authenticated cloud projects and private cross-device assets | Missing — blocked on separate backend provisioning | The linked Supabase account has no dedicated Lecture Video Studio backend. The LectureCraft Supabase project must not be reused. A separate project, auth, private storage, RLS and destination credentials are required. |

### Latest verification evidence

- Verified code head: `f9365a299a0d5e0b54a262cacf6f9237aa2f6cf6`.
- Build check passed: migration regression tests **34/34**, dependency-audit step completed, Node syntax check passed and `npm run build` passed.
- Video/Audio E2E passed: real TTS, media and Present Continuous MP4 verification completed; the MP4 artifact upload step succeeded.
- PR #8 remains a draft and is not merged. The LectureCraft source repository and its Supabase project were not modified.
- The current migration is not complete until the cloud-backend gap is resolved and the pending browser/mobile/preview-parity checks are performed.

## Authoritative status correction — 2026-12-11

This section supersedes earlier status bullets in this register where they conflict. The earlier notes were written before the latest editor integration and must not be read as the current state.

### Confirmed implemented in the destination branch

| Capability | Current target evidence | Remaining boundary |
|---|---|---|
| Layer editor | `components/SceneLayerInspector.tsx` is mounted in `app/page.tsx`; layer edits use `updateSelected`; preview and `video-engine/render-long-lecture.mjs` carry layer data; server render payload validates and normalizes it. | Real browser pointer/keyboard interaction and preview-vs-MP4 visual comparison remain acceptance tests. |
| Scene command transactions | `lib/editor-scene-command-bridge.ts` translates editor snapshots into validated atomic command batches. `updateSelected`, undo/redo, AI storyboard replacement, AI-produced projects, Bridge imports, and TTS result application use this bridge. | Not every non-edit state transition should be treated as a user edit: project hydration, local-media URL restoration, and project switching intentionally replace/load state. Audit those separately from edit-history commands. |
| Undo/redo | Scene snapshots are retained for grouped edits, TTS generation, undo and redo reapply through the command bridge. | Full browser regression coverage for every scene operation and concurrent async edits remains. |
| Educational quality review | `lib/video-quality.ts`, `app/api/video/quality/route.ts`, and the quality-review UI in `app/page.tsx` are connected. Findings include timing, narration fit, text density, empty visuals, contrast, diagrams, captions, and layers. | The UI currently reports errors/warnings; a policy that blocks export for selected critical errors and browser acceptance coverage remain. |
| Background music | The editor stores music in IndexedDB, restores it for the active local project, exposes add/change/clear controls and volume, and submits the music file with the MP4 render request. | Cross-device persistence is not provided by IndexedDB. Verify the final MP4 audio mix on the current CI head, not only UI wiring. |
| Media provenance | Scene records retain author, provider, source URL, license and license URL; merge operations preserve the selected asset metadata; media-credit export deduplicates records. | Missing provenance is represented as incomplete metadata; validate attribution survives project backup/restore and every media replacement workflow. |
| Portable artifacts | The target provides SRT, portable JSON manifest, media-credit text and project backup export. | Word-level speech alignment is not claimed; SRT uses scene timing. |
| Local project continuity | Project metadata autosaves to browser localStorage and binary music/media/narration assets are stored in IndexedDB. | This is same-browser storage, not authenticated cloud project storage or recovery on another device. |

### Still missing or not yet proven equivalent

1. **Authenticated cloud project library and durable asset storage:** no independent target backend has been provisioned. Do not connect to the source LectureCraft Supabase project. A target-owned backend, private storage, ownership policies, asset cleanup and cross-device recovery are still required.
2. **Responsive workspace parity:** verify Edit/Media/Motion/Audio/Deliver navigation and focused mobile panels with real browser tests; do not count component presence as parity.
3. **Complete command-engine acceptance:** test atomic batch rollback, split/merge, reorder, scene deletion, layer edits, AI proposal acceptance/rejection, undo/redo and narration/media invalidation together.
4. **Render parity and audio QA:** verify music loop/level, scene narration, captions, preview timing and exported MP4 on representative portrait, square and landscape projects.
5. **Extraction and media edge cases:** fixture-test malformed Office documents, scanned PDF messaging, long-document truncation, provider failures, missing licenses and source URL persistence.
6. **Accessibility and mobile interaction:** keyboard focus, touch dragging, reduced viewport layouts, shortcut suppression while typing, and context-menu behavior remain to be demonstrated.

### Non-transfer decisions

- Source framework code (TanStack Start, Vite, Drizzle and Supabase client/Edge Function deployment) is intentionally not copied. Its product behavior is reimplemented in the target architecture where feasible.
- Source credentials, secrets and source-user data are never copied.
- A helper module or matching filename is not proof of parity; each row requires behavior and tests.

### Latest CI evidence previously observed

The latest observed PR checks for head `eb6b19d6c71d2dfa1360f7492a7e98e0d4448b68` completed successfully: Build check and End-to-End Video & Audio Verification. This evidence applies only to that exact head; re-check Actions after every later commit.

## Command-engine parity audit — 2026-12-11

A direct review of the source `src/editor/command-engine.ts`, `command-schema.ts`, and their tests against the destination `lib/video-editor-commands.ts`, `video-editor-command-schema.ts`, and editor bridge confirms that the destination already implements the source's nine command families in its native `VideoScene` model: project rename/aspect ratio; scene add, patch, delete, duplicate, move, adjacent merge, and split. The destination additionally validates its richer Remotion scene payload (diagrams, timed cues, grammar visuals, captions, and overlay layers), and its split behavior chooses a nearby sentence boundary and apportions duration by narration length. This is a behavior-preserving adaptation, not a literal port.

The source acceptance suite also explicitly requires a multi-command batch to create exactly one undo checkpoint and a failed batch to expose no partial history state. The destination already had atomic batch execution and history operations, but its regression suite did not directly assert that exact history contract. Added two focused tests in `tests/editor-command-regression.test.mjs`:
- A successful three-command batch is one undo step, and redo restores the entire batch.
- A failed batch cannot create a partial history checkpoint.

Commit: `e912e90f35fbd0d54b4b8a7ce5ec4f039997d9ef`. Build workflow run `48881647852` was started for this commit; its result is pending at the time of this note. Do not mark the new tests verified until that workflow completes.

This audit found no reason to copy the source command engine or Zod schema verbatim: the destination has equivalent native commands and stricter validation for its richer video-scene schema. Remaining command-engine risk is browser-level integration and async mutation concurrency, not missing command types.

## PDF extraction reliability correction — 2026-12-11

Reviewed destination `app/api/documents/extract/route.ts` against source `src/lib/lecture-extract.ts` and its extraction tests. The destination already provides richer server-side extraction (PDF positional reading order, DOCX, PPTX, text/Markdown/CSV, and Gemini-backed image OCR), but its PDF page lifecycle had one reliability gap: a page was cleaned up only after successful text extraction. A failure in `getTextContent()` could skip page cleanup even though the document itself was destroyed in the outer `finally`.

Updated the PDF loop so every acquired page is cleaned up in its own `finally`, while the document remains protected by the outer `finally`. The returned `pages` count now reports pages actually processed before a text-size cutoff rather than the PDF's total page count. This makes response metadata accurate for truncated extraction.

Commit: `628af651f73864001826edf53844e9a3787d7147`. A fresh workflow run for this commit has not yet appeared in the available run listing, so this change is recorded as implemented but not CI-verified. OCR still depends on a server-side `GEMINI_API_KEY`; scanned PDF pages are warned about but are not automatically OCR-processed by this route.


## Educational preset acceptance coverage — 2026-12-12

- Compared the eight target-native teaching presets with their intended source behavior: concept, definition, process, comparison, cause/effect, worked example, recap, and question/reveal.
- Added regression coverage proving every preset preserves scene identity, existing title/narration/media/bullets/overlay layers, and never shortens the scene below its suggested duration.
- Added checks that suggested bullets are inserted only into an empty bullet list, the original scene remains immutable, and unknown preset IDs are rejected.
- Test commit: `4a5011ebf83c3bcdc7a69ac0f9413396ce94cbfa`.
- CI verification for this commit and the register update is pending; do not mark these tests passed until the latest workflow runs complete.


## Latest verified transfer and remaining-gap correction — 2026-12-12

### Verification for the current migration head

- Current head tested: `7352974525ac9dbb20c041cc508017f969eb42ad`.
- Build workflow `48911680490`: **success**. Dependency installation, migrated-feature regression tests, dependency audit, Node syntax check, and `npm run build` all completed successfully.
- Video/Audio E2E workflow `48911680614`: **success**. The real TTS + media + Remotion/FFmpeg MP4 verification completed and the verified MP4 artifact was uploaded.
- These two checks refer to the same exact head SHA above. They do not establish browser/mobile acceptance or cloud persistence.

### Source-to-target re-audit: do not misclassify implemented work as missing

The following earlier open items are now present in the target code and should be treated as implemented at code/integration level, while retaining their stated manual acceptance boundaries:

- **Educational quality preflight and export gate:** `lib/video-quality.ts`, `app/api/video/quality/route.ts`, and `app/page.tsx` are connected. The export path submits the exact current scene snapshot to the quality endpoint and refuses to start rendering when the returned report contains critical errors. Warnings remain visible for correction; this is not a policy that blocks every warning.
- **Focused workspace navigation:** `components/StudioWorkspaceNav.tsx` supplies Edit, Media, Layouts/Motion, Audio, and Deliver workspaces, menu actions, and accessible tab/menu roles. The page wires these to the existing panels and dialogs. Responsive behavior, keyboard focus, touch interactions, and small-screen usability still require real-browser acceptance.
- **Educational presets:** the target catalogue currently contains nine presets (including Key ideas); tests cover identity/content preservation, blank bullet insertion, diagram semantics, immutability, and unknown IDs. The earlier note describing eight presets is superseded.
- **Theme selection:** target theme tokens are consumed by the editor inspector and the quality checker. Consistent visual parity across every editor surface and final MP4 still needs screenshot/render comparison.

### Cloud-project behavior comparison

A direct read of source `src/lib/cloud-studio.ts` and `src/lib/cloud-assets.ts` confirms that LectureCraft cloud behavior is substantially more than saving a project JSON: authenticated owner checks; create/update/list/load project records; stable scene IDs and scene-row upserts; deletion cleanup for removed scenes/assets; private media upload and expiring signed URLs; project music and per-scene image/video/narration persistence; source-file upload and extraction status; and cloud asset restoration.

The target currently has browser-local project metadata plus IndexedDB media storage. Its Bridge/render filesystem is not an authenticated project library. Therefore this source capability remains **not transferred**: cloud authentication, multi-project server library, private object storage, owner-scoped access policies, signed asset delivery, source-file cloud retention, deletion cleanup, and cross-device recovery. Do not mark it complete by pointing to IndexedDB or render storage.

This gap is blocked on provisioning a separate Lecture Video-owned backend (or another approved durable authenticated service), its schema/storage policies, and target credentials. The LectureCraft Supabase project and its credentials must not be reused or copied. No backend was provisioned and no credentials were created as part of this pass.

### Remaining acceptance work

1. Provision and implement the independent authenticated cloud project/asset service described above.
2. Run browser acceptance for workspace navigation, mobile layout, keyboard/touch layer editing, context menus, timeline trimming/snapping, and undo/redo under concurrent async updates.
3. Verify preview-to-MP4 parity for landscape, portrait, and square projects, including narration, background-music mix, captions, and attribution.
4. Add/complete extraction fixtures for malformed Office archives, scanned-PDF warnings, long-document truncation, and media-provider failure/provenance edge cases.
5. Verify project backup portability boundaries: JSON backup intentionally excludes binary local media; document this clearly in the UI or provide a separate media-package workflow before claiming full self-contained backup.

No source files were modified or deleted. PR #8 remains unmerged.

## Aspect-aware automatic media search correction — 2026-12-12

- Re-audit found that `findBestStockMedia` accepted the scene's `aspectRatio` and used it during result ranking, but omitted it when calling `searchFreeMedia`. The provider API therefore searched with its 16:9 default even for portrait or square scenes; the same omission existed in the shorter-query retry.
- Corrected both the primary and fallback search calls in `lib/media-matcher.ts` to forward `options.aspectRatio ?? "16:9"`.
- Added a migration regression test asserting both search paths pass the requested ratio.
- This is a targeted code-level correction. CI/browser verification for the resulting commit is pending; do not claim it has passed until Actions completes.
- Media attribution is already captured on scene records and exposed in the editor's manifest and credits downloads, including creator/provider/license/source/license URL when available. Full provider-by-provider save/reopen/import lifecycle verification remains pending.


## Bridge media metadata and aspect-ratio continuity — 2026-12-12

- The direct AI Bridge project-creation route now reads and validates the requested project aspect ratio, forwards it into automatic stock-media matching, and stores it in the bridge project payload.
- When stock media is selected, the bridge now retains creator, creator page, provider, source page, license name, and license URL on the scene. User-supplied attribution URLs are accepted only when they are valid HTTPS URLs and within the length bound.
- Added regression coverage for the aspect-ratio handoff, both media search attempts, and the bridge attribution fields.
- CI for the latest head is pending. The prior CI run exposed a test-regex defect in the first attempt; that test was corrected and a fresh run was triggered. Do not treat the earlier failed run as a product-code failure, and do not mark the latest commit verified until its own checks finish.


## Cloud workspace backend preparation — 2026-12-12

- Added a destination-owned Supabase migration at `supabase/migrations/202612120001_lecture_video_cloud_workspace.sql`. It defines projects, scenes, assets, and source-files tables, stable scene identities, owner-scoped row-level security, and a private Storage bucket with user-folder isolation.
- Added `docs/CLOUD_WORKSPACE_BACKEND.md` documenting the destination data contract, private object path convention, required application integration, and provisioning boundary.
- Added regression assertions for the presence of RLS on each table and private Storage ownership policies.
- This is backend preparation, not a live cloud implementation: the migration has not been applied; authentication UI, project CRUD, upload/download, signed URL restoration, deletion cleanup, local-to-cloud migration, and live cross-user security tests remain outstanding. A new Lecture Video-owned Supabase project and credentials are required. No external backend was created and no LectureCraft credentials were reused.


## Portable project backup now includes local binary media — 2026-12-12

- Replaced the JSON-only project export with schema version 2. It embeds the project's local IndexedDB media (scene images/video, generated narration audio, and background music) as Base64 records alongside the scene manifest.
- Import accepts both legacy schema version 1 backups and new schema version 2 packages. It validates media kinds, scene ownership references, item count, and a 100 MB total media ceiling; then restores media into a new project ID in IndexedDB and reconnects matching scene assets.
- Import cleanup removes partially restored media if restoration fails, and the previous project remains unchanged.
- Export checks the media size before Base64 encoding to avoid needlessly allocating large strings.
- Regression coverage was added for the portable export/import path. Build and real-media E2E workflows for head `82729773a8914b0c75dd8cba3fdaac444fa5175d` are currently running; the code is not marked verified until they finish.
- Limitation: the portable package is JSON/Base64 and can be large; it is capped at 100 MB of binary media. This does not replace authenticated cloud sync or a resumable upload system.


## CI runner repair for real video/audio verification — 2026-12-12

- The portable-backup regression initially failed because its assertion expected an async function declaration, while the UI entry point intentionally starts an async inner task from a synchronous file-input handler. The assertion was corrected to match the actual implementation.
- On the next run, all migrated-feature regression tests, dependency audit, Node syntax check, and production Next build passed.
- The video/audio E2E job did not reach the application tests: Ubuntu 26.04 runner image's optional Microsoft apt feed returned HTTP 403 during `apt-get update`, preventing FFmpeg installation. The workflow now removes only that unrelated optional feed before installing FFmpeg and espeak-ng from Ubuntu's signed repositories.
- A fresh E2E run is required to verify that this infrastructure correction works and that the real MP4 render completes.


## English/Arabic interface foundation — 2026-12-12

- Ported the source project's English/Arabic translation dictionary and persistent language preference into `lib/i18n.tsx`.
- Added a root `I18nProvider`, an interface-language switch in the main toolbar, and connected the primary navigation labels (Projects, AI Director, AI Assistant, scene templates, media import/library, and voice generation) to the dictionary.
- The language preference persists in localStorage and updates the document language and direction (LTR/RTL).
- This is the localization foundation and primary-navigation coverage, not a claim that every inspector label, modal, help string, or child component has been translated. Full Arabic UI string coverage and RTL visual QA remain outstanding.
- Regression coverage added for provider mounting and bilingual dictionary/navigation wiring; CI for the newest commit is pending.


## Owner cloud connection and diagnostics — 2026-12-12

- Adapted the source CloudConnectionPanel concept to the target's Next.js client architecture.
- Added the Supabase browser client using target-owned public configuration variables only; no service-role key or source-project credential is copied.
- Added owner-only email OTP sign-in/sign-out with account creation disabled, plus diagnostics for the owner-scoped projects table and private media bucket.
- Added the panel to Studio Settings, documented the required environment variables, and added a regression test for the auth restrictions and diagnostics wiring.
- This is an authentication/connection foundation, not cloud project synchronization. The SQL migration is still not applied to a live Supabase project; project CRUD, media/source uploads, signed URL restoration, local-to-cloud migration, and live security tests remain outstanding.
- CI for the current commit is running; do not treat it as verified until the build and real video/audio E2E workflows complete successfully.


### Cloud diagnostics parity extension

- Extended the target Settings panel to call `/api/studio/diagnostics` and show configured Groq, Gemini, Grok, persistent render storage, and Node runtime status alongside authenticated database and private-storage checks.
- These are configuration checks, not live provider/render tests. The regression test now asserts the diagnostics route is wired into the panel.
- Current branch build and real video/audio E2E checks must complete on the latest commit before this newest UI extension is marked verified.


## Cloud project persistence and source-document workflows — 2026-12-12

- Added `lib/cloud-projects.ts`: owner-authenticated project list/create/update/load/delete, stable local-scene-ID to cloud-scene-UUID mapping, scene snapshots, settings, media asset metadata, signed URL restoration, source-file upload/list/delete, and extraction-status/text updates.
- Added `components/CloudProjectLibrary.tsx` and connected it to the existing project manager. The UI saves the active project, updates an existing cloud copy, lists/restores/deletes cloud projects, and manages private source documents with download links and extracted-text viewing.
- Synced local IndexedDB scene media, narration audio, and background music into the destination-owned private bucket. Media rows retain attribution metadata and durable storage paths; signed URLs are generated only when restoring. Media belonging only to deleted/undoable local scenes is not uploaded as an unattached cloud asset.
- Cloud source documents are uploaded to the private bucket, processed through the target document extraction route, and stored with extraction status and extracted text. The library can download or delete them.
- Added explicit authenticated Data API table grants to the independent SQL migration; RLS policies remain the ownership boundary. The migration is still not applied to a live backend.
- Added graceful route/global error recovery screens adapted from the source error page.
- Adapted the source generated-image aspect-ratio hint to the target Cloudflare image-generation route; the selected project ratio now reaches the generation service.
- Added regression coverage for cloud library wiring, source document lifecycle, generated image aspect ratios, and error recovery screens.
- The current branch's CI build and video/audio E2E workflows are running; these additions are not marked verified until CI completes on the latest commit.

## Remaining cloud and integration limitations

- The current cloud workflow saves the active project and its IndexedDB media one project at a time; a guided bulk migration of every local project has not been added.
- Cloud SQL is not provisioned or applied to a live Supabase project. Live owner auth, RLS cross-user denial, storage isolation, and cross-device restoration therefore remain unverified.
- Media URLs that were not stored in the local media vault are retained as references; if those external URLs expire, the user may need to reattach the source media.


## AI Director and generated-media aspect-ratio parity — 2026-12-12

- Extended the target AI Director request contract to carry the active 16:9, 9:16, or 1:1 project format through the page, API route, scene image generation, and free-stock media matching.
- Generated educational illustrations now receive an explicit composition hint matching the selected format. The manual single-scene image generator and the full AI Director both use the same aspect-ratio-aware generator.
- Added regression assertions for both paths.


## Bulk migration of the local project library — 2026-12-12

- Added a sequential "Migrate all local projects" action to the Cloud Project Library.
- The action processes every locally saved project (up to the existing 20-project local-library cap), reuses existing cloud IDs when available, uploads each project's local IndexedDB media, and continues to the next project when an individual save fails.
- Successful local-to-cloud ID mappings are written back to the local project library after the batch, including partial-success batches. The active project's mapping is also reflected in the current editor state.
- Added regression assertions for the bulk migration control, per-project cloud save, and page wiring.
- This is now implemented in the branch; live Supabase provisioning, interrupted-batch recovery tests, and cross-user/storage security validation remain outstanding.


## Cloud persistence security hardening — 2026-12-12

- Reviewed the target cloud-project save/restore path against the target's local media-vault model.
- Hardened scene snapshot serialization so temporary Blob URLs and signed Supabase Storage URLs (including their bearer-token query parameter) are not persisted in the scene JSON. Durable media remains represented by owner-scoped asset rows and private storage paths; signed URLs are generated when restoring.
- Added regression assertions for signed-URL credential stripping and for clearing the previous cloud-project identity when creating a new local project, preventing a new project from accidentally updating the prior cloud copy.
- This hardening is committed to the migration branch. Build and end-to-end video/audio checks are pending for the latest commit; no live Supabase migration or live account security test has been performed.

- Follow-up CI review caught a TypeScript narrowing issue in the cloud-restore rollback URL list (CloudScene exposes extension fields as unknown). The restore path now stores each newly created object URL in a local string before assigning it to the extensible scene record and tracking it for rollback. This is a compile-time correction; the rerun must confirm it.

- Follow-up CI review caught a TypeScript narrowing issue in the cloud-restore rollback URL list: CloudScene exposes extension fields as unknown. The restore path now stores each newly created object URL in a local string before assigning it to the extensible scene record and tracking it for rollback. This is a compile-time correction; the rerun must confirm it.

- The next build exposed a second TypeScript narrowing issue: the cloud project ID remained optional after the create/update branches. Added an explicit guard before scene persistence, so subsequent operations and the return value only use a verified project ID. CI is rerunning against the new commit.

## Educational preset theme integration — 2026-12-12

- Fixed the target editor's educational-preset application path: applying a preset now writes its `themeId` as well as its background and accent. Previously, the preset catalogue carried a theme and the Remotion renderer supported it, but the editor omitted the theme ID when applying the preset, so the selected theme could be lost in preview/export.
- Added a regression test that checks the preset application block updates all three style values.
- This is a target-native integration fix; no source files were changed or deleted, and no database provisioning or PR merge was performed.
- Verification status: the code and regression assertion are committed; CI/build and rendered preview-versus-MP4 verification still need to run against the newest branch head.

## Scanned PDF OCR parity — 2026-12-12

- The source inventory and destination extraction audit showed that scanned/image-only PDFs were previously detected but not OCR-processed, although image uploads already used Gemini Vision.
- The destination PDF extractor now sends an image-only PDF directly to Gemini as `application/pdf` when `GEMINI_API_KEY` is configured, requesting faithful transcription of all pages with page markers and preservation of Arabic/English text, equations, lists, and tables.
- Searchable PDFs continue using local PDF text extraction. Mixed PDFs retain their selectable text and explicitly warn that scanned pages were not OCR-processed, avoiding silently replacing or duplicating the searchable content.
- If the Gemini key is absent, the API returns a clear configuration warning instead of pretending OCR occurred. OCR output carries a review warning because recognition may be imperfect.
- Added regression assertions for the PDF MIME path, page-marker instruction, mixed-PDF warning, and missing-key guidance.
- Corrected page separators to remain actual newline escapes in the extracted result.
- Verification: implementation and regression assertions are committed; build, test suite, real scanned-PDF OCR, and provider behavior still require CI/live verification. OCR depends on a valid Gemini key and model access.


## Mixed scanned-PDF OCR completion and resilience — 2026-12-12

- Extended the scanned-PDF path to mixed documents: searchable pages keep their original extracted text, while only pages with no selectable text are filled from Gemini OCR when page markers can be matched.
- If Gemini omits a usable page marker, that page remains explicitly marked unreadable rather than receiving text from the wrong page.
- Hardened the mixed-document path so a Gemini timeout, provider error, or unsupported PDF request does not discard the selectable text already extracted. The API now returns the preserved text with a clear OCR-failure warning.
- Updated regression expectations for the new mixed-PDF behavior and added an assertion for provider-failure fallback.
- Commits: `7c3784d` (update prior OCR expectations), `41b8607` (preserve searchable text on OCR failure), `3d74037` (failure-fallback regression assertion).
- Verification boundary: the previous Build check for head `7d149f7` failed because one test still asserted the superseded warning text (53 passed, 1 failed). That assertion was updated; the new commits require a fresh CI run. Do not treat this correction as verified until a new Build and E2E run completes.


## Latest verification correction — 2026-12-12, head c17e213d

- This entry supersedes earlier pending/failing verification notes for older heads. On exact head `c17e213d82e685c28a9292f3e3dcf92f54f7e2bf`, Build check run `48961923930` completed successfully: **54 tests passed, 0 failed**, dependency-audit step completed, Node syntax check passed, and the production Next.js build compiled successfully.
- On the same exact head, Video/Audio E2E run `48961923912` completed successfully. The workflow generated Arabic and English audio, rendered the 7-scene Present Continuous MP4, verified a 76.80-second output containing video and audio streams, and uploaded the verified MP4 artifact.
- Important provider boundary: the hosted Edge TTS endpoint returned HTTP 403 in CI; the test correctly exercised the configured local `espeak-ng` fallback. This verifies the fallback audio/render/export pipeline, but does not establish that the external Edge TTS service is currently reachable.
- Pull request #8 description was corrected to report this exact head and these exact verification limits. The PR remains open, draft, and unmerged.
- The latest successful automated checks do not close the remaining live-environment gaps: a separate Lecture Video-owned Supabase project and credentials, real cloud auth/RLS/storage/cross-device tests, and manual desktop/mobile browser acceptance remain outstanding.


## Batch media assignment parity — 2026-12-12

- Ported the source editor's batch scene-media fill workflow into the destination-native media library. Users can now search for images or video clips for scenes that do not yet have media, without leaving the current media workspace.
- The destination implementation uses its own `/api/media/search` route and `rankMediaForQuery` relevance scorer; it does not copy the source Supabase Edge Function or TanStack UI.
- Each scene receives only a sufficiently relevant result. Existing media is preserved, duplicate URLs are avoided within a batch, and provider/source/author/license metadata is copied to the scene for later review and credits.
- The action is sequential and capped at 25 scenes per run to stay within the destination search route's current per-minute request guard. Scenes without a sufficiently relevant result are skipped rather than filled with arbitrary media. The user can run another batch for remaining scenes.
- Added responsive controls to the media library and regression coverage for batch search wiring and attribution fields.
- This is a free-stock assignment path; it does not automatically generate paid/provider images. Users should review source licenses and provider usage terms before publishing.
- The latest source tree audit found the source's individual editor panels, command engine, media search, audio controls, document extraction, and cloud helpers all have destination-native counterparts. Framework-specific UI primitives and old source Supabase integration files are intentionally not copied.
- Cloud provisioning and cross-device verification remain external dependencies; this batch media feature works with the destination's current media search configuration and local project save workflow.



## Quality-review payload parity correction — 2026-12-12

- Source review found a real data-loss gap in the destination quality endpoint: the editor submitted semantic diagrams, timed visual cues, structured grammar-answer timing, and selected scene accents, but the API route discarded those fields before calling the quality checker.
- Updated `app/api/video/quality/route.ts` to preserve and bound/normalize diagram nodes and edges, visual cues, grammar-stage translations and answer reveal timing, and valid hex accent colors. It also retains validated scene layouts, theme IDs, backgrounds, captions, and visual layers.
- Updated both the manual quality-review request and the export preflight snapshot in `app/page.tsx` to include the selected scene accent color. This ensures the checker evaluates the same accent the learner sees in the editor.
- Added a regression test asserting that all those fields remain connected end-to-end and that both manual review and export preflight send the accent.
- The route still intentionally bounds scene counts, node/edge counts, cue counts, string lengths, and caption counts; malformed cue timing is retained as a non-finite number for the checker to flag rather than silently corrected.
- Verification for this correction is pending the GitHub Actions run on the resulting branch head. Do not treat it as CI-verified until that run completes.


## Latest verification checkpoint — 2026-12-12 (head `7e499faf24f60228caeb313c24dd10a873ed4d3b`)

- Source-to-destination audit found that the destination editor sent semantic diagrams, timed visual cues, structured grammar-answer reveal timing, and scene accent colors to the quality-review endpoint, but the endpoint did not preserve all of those fields. The route now validates and normalizes diagram nodes/edges, cues, grammar stages/translations/answer timing, and hex accent colors.
- Both manual quality review and export preflight now send the active scene accent color. Regression coverage checks the data path and verifies the edge/node normalization and answer/cue timing fields.
- GitHub Actions Build check on this exact head completed successfully: migrated-feature regression tests, dependency audit, Node syntax check, and production Next.js build all passed.
- GitHub Actions Video/Audio E2E on this exact head: setup, FFmpeg, npm dependencies, and Remotion Chromium preparation completed; the real TTS/media/MP4 render step was still in progress at the checkpoint. No E2E pass is claimed until verification and artifact upload complete.
- PR #8 description has been refreshed to identify this exact head and distinguish passed build verification from the still-running E2E job. PR remains draft/open and unmerged; source repository remains untouched.


## Verification result — 2026-12-12 (commit `c78d2e965da3c0f72988e08d780df4ebbd8f9273`)

- Build check passed on the exact commit: regression suite, dependency audit, Node syntax check, and production Next.js build all succeeded.
- Video/audio E2E passed on the exact commit. The test fetched and attached a real Wikimedia stock image, generated Arabic and English narration audio, rendered the seven-scene lesson, and verified a 76.80-second MP4 containing both video and audio streams.
- The verified MP4 (3.65 MB) was uploaded successfully as GitHub Actions artifact `present-continuous-verified-video` (artifact ID `16613115083`, run `48963801656`, retention 14 days).
- Important provider limitation: hosted Edge TTS returned HTTP 403 during this run; the CI used its local `espeak-ng` fallback. Arabic and English audio generation and the final render were verified, but live Edge TTS availability was not.
- The source-to-destination quality-review payload gap is fixed and covered by regression tests: diagram graph, timed cues, grammar stage/translations/answer reveal, and scene accent now reach the quality checker.
- This confirms CI build/render behavior on this commit; it does not replace manual desktop/mobile acceptance or live cloud auth/storage verification.


## AI Director learner-audience control — 2026-12-12

- Source parity review found that LectureCraft's Lecture Director allowed the user to specify the teaching audience/learner level, while the destination AI Director inferred learner level from source text but did not accept an explicit audience preference.
- Added a bounded (80-character) learner-audience field to the destination AI Director, passed it through the auto-produce API, and included it in the director's planning prompt. The director is instructed to adapt vocabulary, explanation depth, pacing, and examples to the requested audience while continuing to ground facts in the supplied lecture.
- Added a regression test covering editor-to-route-to-director wiring and the length bound. CI on head `6aba8061657f0d024eecf9745dd5cd512cb5299d` has been triggered; results are pending.


## Narration persistence and learner-audience parity — 2026-12-12

- The source Lecture Director exposed a configurable teaching audience. The destination AI Director now accepts an 80-character audience/learner-level preference and passes it through the API into planning instructions. The director is instructed to adapt vocabulary, explanation depth, pacing, and examples without inventing facts beyond the supplied lecture.
- Generated narration was previously retained only in the server-side TTS asset cache (12-hour TTL). This meant generated voice tracks were not guaranteed to survive server-cache expiry or travel with browser backups/cloud sync. The destination now copies generated MP3/WAV output into the browser IndexedDB scene-audio vault, keeps the displayed voice label separate from the local file identity, and reuses the cached file for portable backups and MP4 render uploads.
- Cloud restore now sets the local audio filename identity when it downloads a private narration asset, so the editor's IndexedDB restoration and render upload can reconnect the audio to the correct scene.
- Regression coverage was added for generated narration caching, local restore identity, portable backup restoration, cloud restore identity, and render FormData wiring.
- Arabic/English interface switching is now present through the shared i18n provider, with a saved language preference and document-level RTL/LTR direction. Translation coverage across all editor controls remains partial.

## Verification — implementation head `2f675f79d8f561abaa6ccff70a9a77cdc6518113`

- Build check passed: **60/60 tests**, dependency audit, Node syntax check, and production Next.js build succeeded.
- Video/Audio E2E passed on the exact implementation head: Wikimedia stock media fetched; Arabic narration generated (304,972 bytes with 9 word timings); the 7-scene lesson rendered to a 76.80-second MP4 with both video and audio streams; artifact upload succeeded (artifact ID `16612877907`, run `48964963678`).
- Hosted Edge TTS returned HTTP 403 during this CI run, so the workflow used local `espeak-ng` fallback. This verifies the TTS fallback and full render pipeline, not live Edge TTS availability.
- PR #8 remains open, draft, and unmerged. The source repository is unchanged.
- Still outstanding: separate destination-owned Supabase provisioning and live auth/RLS/storage/cross-device tests; complete visual comparison of editor preview and MP4 output; manual desktop/mobile interaction acceptance; complete translation of every editor control.


## Source-main re-audit and migration consolidation — 2026-12-12

This pass re-opened the current LectureCraft `main` README and platform audit, then checked both destination migration pull requests (#8 and #9). It is a capability audit, not a filename-copy exercise.

### Current source capabilities confirmed from LectureCraft

- Local project/scene editing, scene layers, undo/redo, timeline controls, Remotion Player preview and browser MP4 export.
- Lecture intake for selectable-text PDF, DOCX, PPTX, TXT, Markdown and CSV. Scanned-PDF OCR, legacy DOC/PPT conversion, and robust restoration of all media after reload are explicitly documented as incomplete in the source.
- Gemini/Grok instructional analysis and storyboard Edge Functions; diagram proposals are structured data.
- Manual per-scene image generation through Cloudflare Workers AI and scene-aware external media search.
- Per-scene narration through the authenticated Gemini TTS Edge Function, plus project-level background music.
- SRT, project manifest and media-credit exports.
- Supabase project/scene/asset/source-file persistence with owner-scoped RLS and a private `studio-files` bucket; these workflows require the source backend to be configured and deployed.
- No deployed background render queue/worker, no FFmpeg long-video concatenation service, and no ChatGPT-to-editor control bridge in the source's current README/audit.

### Destination consolidation decision

- PR #8 (`migration/lecturecraft-to-lecture-video`) is the broader destination-native migration: 62 changed files and 6,985 additions at the inspected head. It already contains a separate Lecture Video cloud schema, owner-only auth/library code, private-storage paths, source-document lifecycle, IndexedDB media continuity, editor command integration, themes/layers/diagrams/grammar visuals, TTS, media ranking, quality review and export artifacts.
- PR #9 (`migration/lecturecraft-functional-parity`) is a second, overlapping migration branch with an alternative cloud module layout. Its files overlap PR #8 in the editor page, document extraction, media matching, render jobs, AI director and Remotion composition. Its cloud modules are not blindly copied into PR #8 because that would create two competing project/storage abstractions.
- The two PRs are both open and unmerged. PR #8 remains the canonical continuation branch because its migration ledger and implementation cover the broader set of already-integrated destination workflows. PR #9 is retained as a comparison/reference branch, not treated as an additional independent feature bundle.
- The source repository and its Supabase project remain untouched. No credentials, source user records, or service-role keys are transferred.

### Important correction to the cloud status

PR #8 contains a destination-owned SQL migration and cloud project library implementation. Therefore the accurate status is **implemented in code; live provisioning and security acceptance remain blocked**, not “no cloud code exists.” The target SQL must be applied only to a separately provisioned Lecture Video Supabase project. The source LectureCraft Supabase project must never be reused. Until a target project and its public URL/publishable key are supplied/configured, OTP sign-in, RLS, private Storage, bulk local-project migration and cross-device recovery cannot be truthfully marked live-verified.

### Remaining acceptance work before source cleanup

1. Verify the latest PR #8 head with fresh Build and real Video/Audio E2E workflow runs; older green runs do not validate later commits.
2. Provision the independent Lecture Video backend, apply the target migration, configure only its public URL/publishable key, and test OTP, owner isolation, storage isolation, rollback, restore and deletion with separate test users.
3. Run desktop/mobile browser acceptance for workspace navigation, layer drag/nudge, timeline trim, context menus, keyboard shortcuts, local IndexedDB recovery and project import/restore.
4. Compare preview and rendered MP4 across 16:9, 9:16 and 1:1, including themes, diagrams, timed cues, captions, narration and background music.
5. Exercise source-file edge cases and provider attribution/credit persistence with fixtures and real save/reopen/import cycles.
6. Reconcile every remaining source-only behavior against the target. Do not delete, archive or overwrite the source repository until each relevant capability has destination evidence and tests.

### Explicit non-transfer items

Framework scaffolding (TanStack Start, Vite, Drizzle, Lovable gateway wiring and source-specific Supabase Edge Function deployment) is not copied as-is. Its user-visible behavior is adapted to the Next.js/Remotion destination where it adds capability. Generated files, lockfiles and framework configuration are not copied unless a destination runtime dependency is proven. Source limitations are not promoted as implemented features merely because the target could add them later.


## Further functional parity pass — 2026-12-12

### PR #9 comparison completed

Compared all 36 paths changed by PR #9 against the 62 paths in this canonical PR #8. The PR #9-only paths were inspected as a separate implementation, not copied by filename. Their useful behavior is already represented in PR #8's destination-native implementation:

- Grammar lesson visual: integrated in the canonical Remotion educational composition through its typed grammar visual data and grammar visual renderer; no second composition is needed.
- Lecture plan review, portable manifest and media credits: implemented in `lib/video-quality.ts` and `lib/project-export-artifacts.ts`, with editor export integration and regression tests.
- Media query terms and relevance ranking: implemented in `lib/media-intelligence.ts` and `lib/media-matcher.ts`, including orientation-aware matching and rejection of weak matches.
- Presets and themes: implemented in `lib/educational-presets.ts` and `lib/lesson-themes.ts`, integrated into the editor and Remotion renderer.
- Alternative `lib/cloud/*` and `lib/supabase/*` tree: not imported. PR #8 already has one owner-scoped cloud project model, private storage bucket, source-file lifecycle and bulk migration path. Copying PR #9's parallel Supabase abstraction would create competing project schemas and storage clients.

### Background music parity verified at source level

The source project-level background music behavior is present end-to-end in PR #8:
- Browser editor supports attaching/replacing/removing a music file and adjusting volume.
- Local media vault persists the music file with the local project.
- Cloud project save uploads the music asset to the target private bucket; restore creates a signed URL and restores it into the local media vault.
- Render form sends `project-music`; the render API validates audio MIME type and size; the render job stages the file; FFmpeg loops and mixes it with scene narration at the selected volume; FFprobe checks that an audio stream exists when music is expected.

A dedicated regression test was added to protect this full path: `project background music persists through local/cloud restore and is mixed into final MP4`.

### CI repair

The previous 60-test run had one stale text assertion in the cloud sign-in panel test. The component correctly stated that live synchronization requires a separately provisioned Lecture Video Studio Supabase project; the test still expected obsolete wording. The test now asserts the current provisioning message. The subsequent run completed the regression suite, dependency audit, JavaScript syntax check and entered the production build step successfully. A further regression test was then added for the background music path; the newest commit's CI must finish before this pass is marked green.

### Remaining blockers

- Target Supabase project provisioning, migration application, owner OTP and two-user RLS/storage acceptance.
- Latest build and real video/audio E2E must pass on the newest commit.
- Browser acceptance of scene-layer editing, responsive navigation, document upload, cloud restore and MP4 playback.
- Deployment verification of persistent render storage, process lifetime and long-job handling.

No source files or source-side cloud data have been deleted or modified.


## Final consolidation pass — 2026-12-12 (canonical branch update)

### Study workspace brought into the canonical migration branch

The study-tools work that had landed separately on the destination main through PR #10 was not present in the older canonical migration branch. Its three changed paths were reviewed and adapted into this branch:

- `app/api/documents/study-pack/route.ts`: source-grounded study-pack generation through the destination's existing server-side AI-provider fallback, with bounded input, strict output normalization, source quotes, glossary, flashcards, quiz and Mermaid source validation.
- `app/study-tools/page.tsx`: lecture-source import through the existing document extraction route, bilingual/Arabic/English study-pack workflow, vocabulary, flashcards, knowledge check, notes and Markdown export.
- `app/layout.tsx`: study-tools entry point added while preserving the migration branch's `AppProviders` wrapper and language provider. The separate page does not replace the video editor or create a second application shell.

This closes the code-transfer gap between the canonical migration branch and the already-merged study-tools contribution. It was adapted from the destination's own merged implementation, not copied from an unrelated repository. The LectureCraft source remains unchanged.

### Current verification evidence

- Build and video/audio E2E workflows both passed on canonical branch head `2ebf1a66ad4b432a78e2096e9cacdd0d3d5f0ff2` on 2026-12-12. Build included the regression suite, dependency audit, syntax check and production Next.js build. E2E included actual TTS, media retrieval, Remotion/FFmpeg MP4 output and audio/video stream verification.
- The study-tools integration above produced the newer branch head `31eaeaac489e572a427912eb1c49ee5f72280cbc`. Fresh workflow runs for this exact head have not yet appeared; do not attribute the previous green runs to this newer head until CI reruns.
- Destination main has since advanced by the separate PR #10 commit. The canonical migration branch contains the three functional study-tools changes adapted into its existing layout/provider architecture; the branch still needs a fresh CI run and final merge-base review before merge.

### Remaining items that cannot honestly be marked complete from repository code alone

1. Provision a separate Supabase project owned by Lecture Video Studio, apply `supabase/migrations/202612120001_lecture_video_cloud_workspace.sql`, configure the destination URL and publishable key, then verify OTP, owner-only RLS, private Storage and cross-device restore with independent test accounts. Do not reuse LectureCraft's Supabase project or credentials.
2. Perform browser acceptance on desktop and mobile for layer interactions, timeline trimming, context menus, keyboard navigation, upload/import, IndexedDB recovery and cloud restore.
3. Compare editor preview against Remotion output across all supported aspect ratios, themes, diagrams, captions, transitions, narration and background music.
4. Complete media-provider attribution round-trip tests (save, reopen, backup import and export) for author, provider, source and license fields.
5. Finish translation coverage for every editor and study-workspace control, including empty, error, loading and accessibility text.

These are deployment/acceptance items, not missing source files that can safely be copied. No source cleanup or deletion is authorized until the target equivalents and evidence are complete.


## Authoritative correction — 2026-12-13: cloud ownership and hosting boundary

This entry supersedes any earlier statement in this register or pull-request description claiming that the shared Supabase project is the destination's dedicated database, that live cloud sync is ready, or that Render is part of the destination deployment.

- The target branch contains a destination-native Supabase client, cloud project library, private asset lifecycle, UI, and a portable SQL migration. These are code/schema preparations.
- The Supabase project previously recorded as `wmjbsrrwscudaniloaou` is referenced by the LectureCraft source repository too. It is shared legacy infrastructure, not an independent Lecture Video Studio backend. Do not use it for destination data and do not make further changes to it. A private `lecture-video-private` bucket was recorded as additively created there; no existing rows/tables/buckets were intentionally removed.
- The separate Lecture Video Studio Supabase project has not yet been provisioned and verified. Keep cloud sync unconfigured until the user supplies the new project's URL and public publishable/anon key.
- The destination remains on the user's Lovable-hosted workflow. Render setup, environment variables, deployment, and storage are out of scope and must not be treated as migration work.
- After independent backend provisioning, apply the migration only to that new project and complete OTP, RLS, private Storage, cross-device restore, and two-user isolation tests.

The source repository remains untouched. No source files are eligible for deletion until every relevant destination behavior is implemented and accepted.


## Additional parity batch — 2026-12-13

### Portable media attribution strengthened

The shared Remotion scene type now carries the full stock-media attribution fields (asset name, creator and creator URL, provider, source URL, license and license URL). The reusable portable manifest builder exports those fields while continuing to exclude temporary media URLs and local storage paths. The reusable media-credits builder now includes creator and license links where supplied.

Regression coverage verifies that all attribution fields survive portable manifest construction and that the credits artifact includes both creator and license URLs. The editor's existing dedicated manifest and credits downloads already retained these fields; this closes the parity gap in the shared export-artifact helpers used by other integrations.

Remaining acceptance work is still required for browser-level export/import round trips and real provider attribution verification; this code change does not claim those external checks have been performed.


### Cloud restore made failure-safe

Cloud media restoration now writes downloaded scene media, narration and background music into a fresh temporary local project ID. The editor switches to that staged project only after all media have been downloaded and persisted. The previous stable cloud-restore cache is cleared only after the new project has been handed to the editor; on failure, only the temporary staging cache and its object URLs are cleaned. This prevents a failed restore from deleting the user's previous local media before the replacement is ready.

A regression test protects the ordering of staging, editor handoff, old-cache cleanup and failure cleanup. Live authenticated cloud restore still awaits provisioning of the separate destination Supabase project.


## Motion and audio finishing batch — 2026-12-13

Adapted the useful Concat-inspired finishing controls to the destination's existing editor and Remotion renderer rather than copying the source branch wholesale:
- Per-scene motion keyframes with bounded start/end scale and horizontal/vertical movement, interpolated during MP4 rendering.
- Per-scene narration gain plus fade-in/fade-out envelopes.
- Adjustable scene transition duration and three caption treatments (solid, outline, highlight).
- The editor exposes these settings in the scene inspector; render input normalization clamps values before rendering.
- Regression coverage verifies the settings remain represented across the editor, typed scene model, and Remotion export path.

These are code-level integrations. Real browser interaction and visual comparison of the rendered result remain part of final acceptance.


## Additional editor integration — multitrack timeline

The useful multitrack editing pattern from the separate Concat-inspired review branch has now been adapted into the canonical Lecture Video migration branch rather than leaving it isolated in a second PR.

- Added a switch between the existing compact timeline and a four-lane view for video scenes, titles/overlays, timed captions and narration.
- The multitrack view is bound to the real editor scene list: selecting a clip selects that scene, drag-and-drop reorders scenes through the existing validated editor transaction, and the duration controls commit scene-duration changes through the same transaction path.
- Added Alt+Left / Alt+Right keyboard scene reordering, zoom controls, a playback-position marker, and English/Arabic labels.
- Duration changes are bounded to the renderer's 30-minute scene limit. Multitrack styles are scoped so they do not alter the compact timeline's existing clip styles.
- Regression coverage checks the view wiring, selection, drag/drop reorder, duration updates, playback marker, keyboard shortcuts, styles and translations.

This is a scene-aligned multitrack representation, not an independent arbitrary audio/video clip compositor: each lane reflects the selected scene's existing media and timing. Browser pointer/touch acceptance and visual inspection on desktop/mobile remain outstanding.
