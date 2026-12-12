# Supabase cloud setup

This branch contains a prepared Supabase integration. It is intentionally disconnected until the owner creates a Supabase project and supplies its project URL and publishable key.

## Included

- Typed browser and server clients using the current Supabase SSR package.
- Next.js 15 middleware that refreshes cookie sessions when credentials exist, but does not force sign-in or interrupt the local-only studio when they are absent.
- A database migration for projects, source lecture files, scenes, assets, render jobs, and job events.
- Owner-scoped Row Level Security (RLS) on every public table.
- A private Storage bucket named `studio-files`, with paths restricted to the authenticated user's own folder.
- Starter server-side helpers for creating, listing, and updating cloud projects.
- A private signed-download helper for files stored in the bucket.

## Connect a Supabase project later

1. Create a Supabase project in the owner's account.
2. Open **Project Settings / Connect** and copy the **Project URL** and **Publishable key**.
3. Add these environment variables to the local environment and the hosting provider's secret/environment settings:

   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```

4. Apply `supabase/migrations/20261212000100_initial_studio_cloud_schema.sql` once in the new project's SQL Editor (or apply it through the Supabase CLI migration workflow).
5. Confirm that the private `studio-files` bucket exists and that the migration's RLS policies are enabled.
6. Configure the desired Supabase Auth sign-in providers and allowed redirect URLs before enabling account screens.

Do not put a Supabase secret key or legacy `service_role` key in a `NEXT_PUBLIC_*` variable, browser code, GitHub, or the Render environment unless it is strictly server-only and actually required. This integration uses the publishable key with user JWTs and RLS; it does not require a service-role key.

## Important current boundary

The studio remains fully usable without Supabase credentials. The cloud clients and schema are prepared, but the existing editor's local IndexedDB autosave is not yet replaced by cloud autosave. The login/signup UI, project import/export synchronization, background render worker, and full scene/asset synchronization still need to be connected and tested after a real Supabase project is attached. No database has been created or modified by this code-only preparation.

## Data model

- `projects`: project metadata and settings.
- `source_files`: original lecture files and extracted text metadata.
- `scenes`: ordered scene scripts, durations, and layout JSON.
- `assets`: scene/project media metadata and Storage object paths.
- `render_jobs`: durable render queue/status records and output paths.
- `job_events`: progress and diagnostic events for render jobs.

All records carry an `owner_id`; RLS restricts access to the signed-in owner. The storage bucket is private and expects object paths shaped like `<user-id>/<project-id>/<file>`.

## Verification still required after connection

- Install the pinned packages and run the production build.
- Apply the migration to a disposable/new Supabase project and inspect RLS/security advisors.
- Verify sign-in, session refresh, owner isolation, private upload/download, and CRUD from two different test accounts.
- Connect editor autosave and reopen flows only after the above checks pass.
