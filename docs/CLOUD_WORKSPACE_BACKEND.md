# Lecture Video Studio — destination cloud workspace

## Provisioning state

The application code contains a target-native Supabase client, cloud project library, private asset upload/restore flow, and an additive schema migration. **A separate Lecture Video Studio Supabase project has not yet been provisioned and verified.** The app must remain unconfigured for cloud sync until that destination-owned project is supplied.

Do not use the LectureCraft source project's Supabase project or credentials for Lecture Video Studio. The source project is shared with the legacy application and is not an acceptable destination backend.

A previous setup record identified project ref `wmjbsrrwscudaniloaou` as shared by both repositories and recorded an additive `lecture-video-private` bucket creation there. That project must not be treated as destination-owned or used for new Lecture Video data. No existing tables, buckets, rows, or source files were intentionally deleted. Do not make further changes to that shared project as part of this migration.

## Target-native implementation already present on the migration branch

- `lib/supabase-browser.ts` creates a browser client only when a URL and public publishable/anon key are configured.
- `lib/cloud-projects.ts` implements owner-authenticated project list/save/load/delete, scene persistence, source-file handling, private media upload, signed URL restoration, and cleanup.
- `components/CloudConnectionPanel.tsx` and `components/CloudProjectLibrary.tsx` provide connection, project-library, migration, upload, and restore UI.
- `supabase/migrations/202612120001_lecture_video_cloud_workspace.sql` defines the destination schema additions, owner-scoped RLS, and private `lecture-video-private` storage bucket.
- Object paths are owner-scoped. Persist storage paths, not expiring signed URLs. Never expose a service-role key in browser code or Git.

These are code and schema preparations. They do not prove that an independent backend exists, that its migration has been applied, or that live authentication and cross-device restore have passed.

## Configuration contract

The current client expects these environment variables:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

It also accepts `NEXT_PUBLIC_SUPABASE_ANON_KEY` as a compatibility fallback. Configure only the URL and public publishable/anon key from the new Lecture Video Studio-owned project in the destination hosting project's environment/secrets. Never put a service-role key or provider secret in a `NEXT_PUBLIC_` variable.

No hosting provider other than the user's existing Lovable-hosted workflow is part of this migration. Do not create, configure, or deploy a Render service.

## Required completion gates

1. Create a separate Supabase project for Lecture Video Studio; do not reuse the LectureCraft project.
2. Apply the destination migration to that new project only, after reviewing the SQL against its existing schema.
3. Add the new project's URL and public key to the destination hosting environment; do not commit values to Git.
4. Configure the production authentication callback/redirect allowlist and provision the intended owner account through Supabase Auth.
5. Verify OTP sign-in and session persistence.
6. Verify create, save, list, update, restore, and delete for multiple projects.
7. Verify source-document upload and private image/audio/video upload, signed delivery, and cleanup.
8. Verify two-user isolation for both database rows and Storage objects.
9. Verify cross-device restore and retry behavior, plus attribution metadata round-trip.

Until these checks pass, describe cloud sync as implemented in code but awaiting independent backend provisioning and live acceptance—not as a completed production integration.
