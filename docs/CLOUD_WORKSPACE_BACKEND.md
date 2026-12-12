# Lecture Video Studio cloud workspace

This is the destination-owned cloud contract for the authenticated project library adapted from LectureCraft. It is not connected to the LectureCraft Supabase project.

## Provisioning boundary

The migration in \`supabase/migrations/202612120001_lecture_video_cloud_workspace.sql\` creates:

- Owner-scoped projects with language, aspect ratio, settings, and lifecycle status.
- Stable scene records with ordered positions and a JSON layout snapshot.
- Project and scene assets for images, video, narration, music, and diagrams.
- Uploaded source documents with extraction status and extracted text.
- A private \`lecture-video-private\` Storage bucket with user-folder isolation.
- Row-level security policies for all four tables and Storage object access.

The migration has been added to the destination repository, but it has **not** been applied to a live backend. Applying it requires a new Supabase project owned by Lecture Video Studio. Do not use the source project's URL, anon key, service-role key, bucket, or database.

## Required storage path convention

All objects in the private bucket must use this path layout:

- \`{auth.uid()}/{project_id}/media/{uuid}-{kind}.{ext}\`
- \`{auth.uid()}/{project_id}/sources/{uuid}-{safe-file-name}\`

The first path segment is checked against \`auth.uid()\` by Storage RLS. Never accept a user ID from the request body as the ownership authority; derive it from the verified session.

## Destination data contract

- \`projects.id\` is the cloud project identity; the browser-local project ID must be mapped to it explicitly.
- \`scenes.id\` is a stable UUID. Keep a local-scene-ID to cloud-scene-ID map so media links survive subsequent saves.
- \`scenes.layout\` stores the destination-native scene payload, not LectureCraft's source type.
- \`assets.metadata\` stores provider, creator, source URL, license, license URL, and any media-specific metadata. Do not store signed URLs as durable identifiers.
- \`assets.storage_path\` is the durable object key. Generate a short-lived signed URL only when restoring or rendering an asset.
- \`source_files.storage_path\` is the durable original document key. \`extracted_text\` and \`extraction_status\` preserve the completed extraction result and its state.

## Implemented destination workflows

- Owner-only email OTP sign-in/sign-out using the target project's publishable key; public account creation is disabled.
- Owner-scoped cloud project list, create, update, load, and delete operations.
- Stable mapping from local numeric scene IDs to cloud UUID scene IDs, with destination-native scene JSON stored in `scenes.layout`.
- Sync of local IndexedDB scene images/video, narration audio, and background music to the private bucket. Replaced and removed scene assets are cleaned up where possible; deleted-scene leftovers in the local undo vault are not uploaded as orphan assets.
- Short-lived signed URLs are created when restoring cloud media; durable records store storage paths rather than signed URLs.
- Cloud source-document upload, download, extraction-status updates, extracted text persistence, and deletion. The existing extraction endpoint supports PDF, DOCX, PPTX, TXT, Markdown, and CSV files.
- Studio Settings includes database/storage diagnostics; the project manager includes cloud save/restore and source-document management.

## Remaining work and provisioning boundary

1. Apply the target-owned SQL migration to a separately provisioned Lecture Video Studio Supabase project and configure its public URL/publishable key in the hosting environment.
2. Provision the existing owner account in Supabase Auth and verify the OTP redirect allowlist for the production domain.
3. Run live integration tests with two distinct test users, including cross-user row denial, storage isolation, failed upload rollback, and deletion cleanup.
4. The project manager now includes a sequential bulk-migration action for all locally saved projects (up to the local library's 20-project limit), including each project's IndexedDB media. Verify the full migration on a provisioned test backend and validate interrupted/retried batches before production rollout.
5. Verify external media URLs that were never downloaded into the local vault; these remain references and may require reattachment if their original URLs expire.
6. Validate the cloud restore workflow in the deployed browser on desktop and mobile.

Never expose a service-role key in browser code or commit any secret. The app remains usable locally when cloud credentials are absent.

## Verification status

- SQL/RLS/storage policy source and explicit authenticated Data API grants: committed, not applied to a live backend.
- Browser owner sign-in and diagnostics: implemented; requires target Supabase configuration and a provisioned owner account.
- Project CRUD, scene snapshots, local media sync, signed-URL restore, and source-document lifecycle: implemented in the target branch; live backend behavior is not yet verified.
- Cross-device restore and cloud security tests: pending live provisioning.
- Latest build, regression, and real video/audio E2E results must be checked against the latest branch commit before declaring the migration validated.

## Current destination integration update — 2026-12-12

The target now includes:
- A browser Supabase client configured from `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or the legacy anon-key variable).
- An owner-only email OTP sign-in/sign-out panel in Studio Settings. It uses `shouldCreateUser: false`; public signup is not exposed.
- A diagnostics action that checks an authenticated query against `public.projects` and owner-folder access to the private `lecture-video-private` bucket. It performs no uploads and does not invoke AI providers.
- Regression coverage for the sign-in restrictions, configuration variables, database/storage checks, and settings integration.

The Supabase SQL migration remains unapplied to any live project. The project library code now includes authenticated project CRUD, cloud media upload/restore, source-file upload, and local-to-cloud migration. These workflows remain unverified against a live destination backend; live cross-user security tests, real OTP sign-in, and cross-device restore are still outstanding. The panel explicitly reports that synchronization is not enabled; sign-in and diagnostics must not be mistaken for cloud save/restore.

The Settings diagnostics panel also reads the target's `/api/studio/diagnostics` endpoint and displays the server-side Groq, Gemini, Grok, persistent-render-storage, and Node runtime configuration checks. These are configuration-presence checks only; a READY result does not claim that a live provider request or a render write has succeeded.

## Cloud project library implementation — 2026-12-12

The target now has `lib/cloud-projects.ts` and `components/CloudProjectLibrary.tsx`. The library provides owner-scoped cloud project listing, saving, updating, restoring, and deletion. It maps numeric editor scene IDs to stable cloud UUIDs, stores scene snapshots and metadata, uploads IndexedDB media-vault files to the private bucket, restores media through short-lived signed URLs, and cleans up deleted scene/project assets where possible.

Source documents can be uploaded to the private project bucket, passed through the existing document extraction route, and stored with extraction status and extracted text. The UI lists, downloads, and deletes these source records. The current flow saves the active project or runs a sequential bulk migration of the locally saved project library, and restores selected cloud projects.

The migration now grants the authenticated role explicit Data API table privileges while RLS remains the row-ownership boundary. No live Supabase database was provisioned or modified by this repository change.


## Reuse of the existing Lecture Studio Supabase project — 2026-12-12

The user explicitly chose to adapt the existing Supabase database rather than create a second project. The connected project was inspected and reused:

- Supabase project display name: `Lecture Studio`.
- Project ref: `wmjbsrrwscudaniloaou`.
- Region: `eu-west-1`.
- Project status at inspection: `ACTIVE_HEALTHY`.
- API URL: `https://wmjbsrrwscudaniloaou.supabase.co`.
- The LectureCraft source repository's `supabase/config.toml` also points at this same project ref. This database is therefore shared with the source project until that source is retired; no existing source tables, bucket, or rows were dropped.

The database already had the destination's twelve public tables (`projects`, `scenes`, `assets`, `source_files`, `render_jobs`, `job_events`, `project_analyses`, `scene_layers`, `diagrams`, `subtitle_tracks`, `narration_tracks`, `project_versions`), all with RLS enabled, owner policies, and the owner-parent foreign-key integrity constraints. The tables were empty at inspection. The existing `studio-files` bucket and its owner-folder policies were preserved.

An additive Supabase migration named `lecture_video_private_storage_bucket` was successfully applied. It created the private `lecture-video-private` bucket (50 MiB file limit, document/image/audio/video MIME allowlist) and owner-folder SELECT/INSERT/UPDATE/DELETE policies requiring the first object path segment to equal the authenticated user's ID. It did not drop or rename the existing bucket or public tables.

The Render web service `lecture-video-studio` (`srv-dcb7h93rjlhs73cadsg0`, free plan, Oregon) has been configured with the Supabase project URL and its publishable key using a merge-only environment update. No deploy was triggered by that update. The values will take effect on the next deployment; no secret/service-role key was placed in the browser or repository.

Important deployment boundary: Render currently tracks destination `main`, whose live deployment is commit `0732dd7822a952354c23c86283a94cbcfbbed64e`. The cloud project library/client (`lib/cloud-projects.ts`, `lib/supabase-browser.ts`, `components/CloudProjectLibrary.tsx`) is on the migration branch, not yet on `main`. Therefore environment configuration is saved, but the live site is not yet using cloud CRUD/media sync until PR #8 is integrated and deployed. Do not report live app-to-database operation as complete before that deployment and an authenticated browser test.

The canonical migration branch's latest commit `aace76edf7d3387627b4df5eac36516105121773` passed both Build check and End-to-End Video & Audio Verification. The PR is still open and draft, and is one commit behind `main`; GitHub reports it as diverged/unmergeable at this point. Resolve that integration before deploying the cloud client. Live OTP redirect allowlist, two-user cross-account isolation, and cross-device restore still require browser-level verification.
