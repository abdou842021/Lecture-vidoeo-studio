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

## Application work still required

The SQL schema alone does not enable cloud saving. The destination still needs:

1. A server/browser auth integration and sign-in/sign-out UI using the new project's public URL and anon key.
2. Owner-authenticated project create/list/load/update/delete operations.
3. A save transaction that upserts scenes, maps stable IDs, and removes deleted scene assets safely.
4. Private media/source uploads, signed-URL restoration, and deletion cleanup.
5. A migration path from existing browser-local projects and IndexedDB blobs into the signed-in user's cloud library.
6. Integration tests against a separately provisioned test backend, including cross-user denial and storage isolation.

Use the provider's publishable/anon key only in the supported client auth flow. Never expose a service-role key in browser code or commit any secret. The app must remain usable locally when cloud credentials are absent.

## Verification status

- SQL and RLS policy source: added to the migration branch.
- Live schema application: not run.
- Authenticated project CRUD: not implemented yet.
- Cross-device media restoration: not implemented yet.
- Security tests against a live backend: pending.

## Current destination integration update — 2026-12-12

The target now includes:
- A browser Supabase client configured from `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or the legacy anon-key variable).
- An owner-only email OTP sign-in/sign-out panel in Studio Settings. It uses `shouldCreateUser: false`; public signup is not exposed.
- A diagnostics action that checks an authenticated query against `public.projects` and owner-folder access to the private `lecture-video-private` bucket. It performs no uploads and does not invoke AI providers.
- Regression coverage for the sign-in restrictions, configuration variables, database/storage checks, and settings integration.

The Supabase SQL migration remains unapplied to any live project. Authenticated project CRUD, cloud media upload/restore, source-file upload, local-to-cloud migration, and live cross-user security tests remain outstanding. The panel explicitly reports that synchronization is not enabled; sign-in and diagnostics must not be mistaken for cloud save/restore.

The Settings diagnostics panel also reads the target's `/api/studio/diagnostics` endpoint and displays the server-side Groq, Gemini, Grok, persistent-render-storage, and Node runtime configuration checks. These are configuration-presence checks only; a READY result does not claim that a live provider request or a render write has succeeded.
