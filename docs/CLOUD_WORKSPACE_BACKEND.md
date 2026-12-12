# Lecture Video Studio — Supabase cloud workspace

## Active database selected by the user

The user requested reusing the existing Supabase database and adapting it to the destination application rather than creating a second project.

- Supabase project: `Lecture Studio`
- Project ref: `wmjbsrrwscudaniloaou`
- Region: `eu-west-1`
- Status at last check: `ACTIVE_HEALTHY`
- Project URL: `https://wmjbsrrwscudaniloaou.supabase.co`
- The LectureCraft source repository's `supabase/config.toml` references this same project. The database is therefore shared with the source project until the source is retired. No tables, existing buckets, or rows were dropped.
- The database was empty of application data at inspection: zero Auth users, projects, scenes, assets, and source-file records.

## Existing destination schema verified

All twelve public application tables already existed and had RLS enabled:

- `projects`
- `scenes`
- `assets`
- `source_files`
- `render_jobs`
- `job_events`
- `project_analyses`
- `scene_layers`
- `diagrams`
- `subtitle_tracks`
- `narration_tracks`
- `project_versions`

Owner policies were present for each table. Composite foreign keys enforce that scene/layer/asset records remain attached to their parent project and owner. Existing storage bucket `studio-files` and its policies were preserved.

## Private storage added for the target

An additive migration, `lecture_video_private_storage_bucket`, was applied successfully on 2026-12-12:

- Private bucket: `lecture-video-private`
- Public access: disabled
- Maximum object size: 50 MiB
- MIME allowlist: PDF, DOC/DOCX, PPTX, TXT/Markdown, JPEG/PNG/WebP, MP3/WAV/MP4 audio, MP4/WebM video
- Four Storage policies: authenticated owner-folder SELECT, INSERT, UPDATE, DELETE. The first path segment must equal `auth.uid()::text`.
- Existing `studio-files` bucket remains unchanged.

The project was rechecked after migration: bucket exists and is private, all four policies exist, all twelve public tables still have RLS enabled, and Supabase security/performance/health issue checks returned no findings.

## Destination client contract

The destination browser client uses:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

The legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY` remains a compatibility fallback. A service-role/secret key must never be placed in browser code or committed to Git.

The private Storage object paths are owner-scoped, for example:

- `{auth.uid()}/{project_id}/media/{uuid}-{kind}.{ext}`
- `{auth.uid()}/{project_id}/sources/{uuid}-{safe-file-name}`

Store durable object paths, never signed URLs. Generate short-lived signed URLs only when restoring or rendering media.

## Render connection status

The Render service `lecture-video-studio` (`srv-dcb7h93rjlhs73cadsg0`, free plan) has these two environment variables saved by a merge-only update:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

No deployment was triggered by the environment update. The values become active on the next deployment. No service-role key or other secret was copied.

Important: Render currently deploys destination `main` at commit `0732dd7822a952354c23c86283a94cbcfbbed64e`. The cloud client, cloud project library, and cloud project UI are currently on PR #8's migration branch, not yet on the deployed `main`. Therefore the database is prepared and Render variables are saved, but the currently live website is not yet executing cloud save/restore. Integrate PR #8 into `main`, deploy it, then perform authenticated browser verification before claiming the live application is connected.

## Auth account and live acceptance still required

The database currently has zero Auth users. The target's cloud sign-in flow is configured to prevent open public account creation. Provision the intended owner account through Supabase Auth (invite/create the account in the Dashboard) and allowlist the production callback URL before testing email OTP. Do not bypass this by writing directly to `auth.users`.

After deployment, verify:
1. Email OTP sign-in and session persistence on the deployed domain.
2. Create, save, list, update, restore, and delete a cloud project.
3. Upload and restore a source document and private image/audio/video assets.
4. Cross-user isolation with two independent test accounts (each must be unable to read or modify the other's rows or files).
5. Cross-device restore and interrupted/retried bulk migration.
6. Attribution metadata round-trip for provider, creator, source URL, license and license URL.

## Merge and deployment gate

The migration branch's code head `aace76edf7d3387627b4df5eac36516105121773` passed both Build check and Video/Audio E2E verification. A later documentation-only commit records this Supabase/Render state; its fresh CI was pending at last inspection. The PR is one commit behind `main`, currently diverged/unmergeable, and remains draft/open. Resolve the merge-base/conflicts and rerun CI before merge and production deployment.

The existing source project remains unchanged. Do not delete the source repository or its connected Supabase configuration until the destination is merged, deployed, and passes the live acceptance checks above.
