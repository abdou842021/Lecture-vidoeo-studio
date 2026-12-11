# LectureCraft → Lecture Video: Functional Migration Blueprint

Status: architecture translation and capability mapping. This document does not claim that the listed features have been implemented or tested.

## Migration rule

Re-express useful behavior in Lecture Video's Next.js 15, React 19, TypeScript, server-route, Remotion, and filesystem-backed asset architecture. Do not transplant TanStack Start, Vite, Supabase client wiring, Drizzle, or Lovable-specific code. Preserve the existing Lecture Video project format, AI provider fallback, media providers, TTS, subtitles, render jobs, and authenticated bridge.

## Capability map

| LectureCraft capability | Lecture Video destination | Migration decision |
|---|---|---|
| Scene command engine, undo/redo, atomic batches | Existing storyboard/editor state and API routes | Adapt command semantics to the current VideoScene/project schema; add validated atomic operations and bounded history rather than importing StudioProject types. |
| Scene layers (background, media, labels, callouts, foreground) | Remotion VideoScene and EducationalVideo composition | Add versioned visual layers with stable IDs, z-order, normalized geometry, opacity, and asset references; preserve legacy mediaSrc as a fallback layer. |
| Scene-layer selection and context actions | Existing scene/editor UI | Build an inspector/layer panel around the existing scene selection; keep actions keyboard-accessible and undoable. |
| AI lecture director and storyboard analysis | /api/video/storyboard, /api/video/auto-produce, /api/video/assistant | Consolidate into the existing AI provider abstraction; return strict, validated VideoScene proposals and require preview/approval before applying changes. |
| Gemini/Grok analysis alternatives | lib/ai-provider.ts | Retain Groq → Gemini → Grok fallback and server-only secrets; translate prompts and response schemas, not provider-specific source implementations. |
| Teaching diagrams and structured visual data | Existing Remotion diagram scene layouts | Normalize diagram nodes/edges into a typed schema consumed by Remotion; do not introduce a second renderer. |
| Scene templates and teaching layouts | Existing SceneLayout and Remotion compositions | Add education-specific presets (concept, definition, process, comparison, cause/effect, worked example, recap, question/reveal) that create ordinary scenes and never overwrite content silently. |
| Project-wide visual themes and design tokens | Remotion theme/layout props and app styling | Add typed accessible themes with a backward-compatible default; preview and final render must use the same theme resolver. |
| Scene quality review | Existing auto-production and render preflight | Add deterministic checks for missing narration/media, text density, duration, contrast, repeated visuals, and unsupported assets; distinguish blocking errors from warnings. |
| Cloud project persistence and private asset storage | Existing project/asset APIs and asset-store | Translate ownership, durable asset references, and project snapshots to the destination's storage model. Do not introduce Supabase or a second database as a prerequisite. |
| Cloud diagnostics and service readiness | Existing API routes and render job status | Provide server-side, redacted diagnostics for configured providers, storage, and render dependencies; never expose secret values or claim a service is deployed merely because a key exists. |
| Media provenance and credits | Existing media-search and export artifacts | Preserve author, provider, source URL, license, and license URL through project persistence and credits export. |
| Lecture document extraction | Existing /api/documents/extract and document reader | Reuse the destination extraction pipeline; add only missing format handling and robust errors. OCR for scanned PDFs remains a separate capability and must not be claimed unless implemented. |
| Narration and background audio | Existing TTS and Remotion audio pipeline | Keep the destination's existing TTS/subtitle flow; adapt per-scene audio controls and project-level music without importing Supabase Edge Functions. |
| Export artifacts | Existing MP4, SRT, manifest, and credits routes | Keep a single project representation as the source of truth; ensure all artifacts reflect the same approved scene state. |

## Required implementation sequence

1. Inspect current destination editor, project schema, render composition, and tests before modifying behavior.
2. Introduce versioned scene-layer and theme types with safe defaults for old project files.
3. Add schema validation and pure command operations (add/update/remove/reorder layer; apply template; apply approved AI proposal) with atomic undo/redo.
4. Render layers and themes in Remotion using the same normalized data consumed by the editor preview.
5. Add AI proposal review: show proposed changes, validate them, require user approval, then apply as one reversible operation.
6. Add deterministic quality checks and connect them to pre-export review.
7. Add persistence and asset provenance only through the destination's existing storage/API boundaries.
8. Add unit, migration-compatibility, and render tests; run lint, typecheck, and production build before considering any source cleanup.

## Data and security constraints

- Keep all provider keys and storage credentials on the server.
- Never copy environment-file values, service-role keys, or private credentials from LectureCraft.
- Store durable asset identifiers or storage paths, not temporary browser object URLs or expiring signed URLs.
- Validate all AI output and imported project JSON at runtime.
- AI output is a proposal, not an instruction to execute code or mutate storage.
- Keep old Lecture Video project files readable; unknown optional fields must not break rendering.
- Preserve attribution and license metadata for external media.
- Do not add an unauthenticated arbitrary-code execution endpoint.

## Source cleanup policy

A LectureCraft source file may be removed only after its behavior has been implemented in Lecture Video, the destination build and relevant tests pass, and the migrated behavior has been verified against the source behavior. Documentation, test fixtures, or files that contain unique information must not be deleted merely because a related feature exists. Keep a migration ledger recording each completed feature, destination files, verification evidence, and source files then eligible for deletion.

## Verification checklist

- [ ] Existing Lecture Video projects load and render unchanged.
- [ ] New layer data survives save/reopen and export.
- [ ] Layer add/update/remove/reorder operations are undoable and redoable.
- [ ] Templates preserve existing content and work across 16:9, 9:16, and 1:1.
- [ ] AI proposals are schema-validated and require explicit approval.
- [ ] Preview and MP4 render use identical theme and layer data.
- [ ] Quality review reports actionable errors and warnings.
- [ ] Media credits survive project save and export.
- [ ] No secrets are present in client bundles or committed files.
- [ ] Typecheck, tests, and production build pass.