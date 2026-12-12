-- Lecture Video Studio cloud foundation.
-- Safe to apply once to a new Supabase project. All user-owned rows are protected by RLS.

create extension if not exists pgcrypto;

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  language text not null default 'en',
  aspect_ratio text not null default '16:9',
  status text not null default 'draft',
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, owner_id)
);

create table public.source_files (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id uuid not null,
  file_name text not null,
  mime_type text,
  size_bytes bigint check (size_bytes is null or size_bytes >= 0),
  storage_path text not null,
  extraction_status text not null default 'pending',
  extracted_text text,
  created_at timestamptz not null default now(),
  foreign key (project_id, owner_id) references public.projects(id, owner_id) on delete cascade
);

create table public.scenes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  position integer not null default 0,
  title text not null default '',
  script text not null default '',
  duration_ms integer not null default 8000 check (duration_ms > 0),
  layout jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, owner_id),
  foreign key (project_id, owner_id) references public.projects(id, owner_id) on delete cascade
);

create table public.assets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id uuid not null,
  scene_id uuid references public.scenes(id) on delete set null,
  kind text not null,
  name text not null,
  storage_path text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  foreign key (project_id, owner_id) references public.projects(id, owner_id) on delete cascade
);

create table public.render_jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id uuid not null,
  job_type text not null default 'render_mp4',
  status text not null default 'queued',
  progress integer not null default 0 check (progress between 0 and 100),
  options jsonb not null default '{}'::jsonb,
  output_path text,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, owner_id),
  foreign key (project_id, owner_id) references public.projects(id, owner_id) on delete cascade
);

create table public.job_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  job_id uuid not null,
  level text not null default 'info',
  message text not null,
  created_at timestamptz not null default now(),
  foreign key (job_id, owner_id) references public.render_jobs(id, owner_id) on delete cascade
);

create index projects_owner_idx on public.projects (owner_id, updated_at desc);
create index source_files_project_idx on public.source_files (project_id);
create index source_files_owner_idx on public.source_files (owner_id);
create index scenes_project_idx on public.scenes (project_id, position);
create index scenes_owner_idx on public.scenes (owner_id);
create index assets_project_idx on public.assets (project_id);
create index assets_scene_idx on public.assets (scene_id);
create index assets_owner_idx on public.assets (owner_id);
create index render_jobs_project_idx on public.render_jobs (project_id, created_at desc);
create index render_jobs_owner_idx on public.render_jobs (owner_id);
create index job_events_job_idx on public.job_events (job_id, created_at);
create index job_events_owner_idx on public.job_events (owner_id);

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger projects_touch before update on public.projects
for each row execute function public.touch_updated_at();
create trigger scenes_touch before update on public.scenes
for each row execute function public.touch_updated_at();
create trigger render_jobs_touch before update on public.render_jobs
for each row execute function public.touch_updated_at();

alter table public.projects enable row level security;
alter table public.source_files enable row level security;
alter table public.scenes enable row level security;
alter table public.assets enable row level security;
alter table public.render_jobs enable row level security;
alter table public.job_events enable row level security;

create policy "Users manage their own projects" on public.projects
for all to authenticated using ((select auth.uid()) = owner_id)
with check ((select auth.uid()) = owner_id);
create policy "Users manage their own source files" on public.source_files
for all to authenticated using ((select auth.uid()) = owner_id)
with check ((select auth.uid()) = owner_id);
create policy "Users manage their own scenes" on public.scenes
for all to authenticated using ((select auth.uid()) = owner_id)
with check ((select auth.uid()) = owner_id);
create policy "Users manage their own assets" on public.assets
for all to authenticated using ((select auth.uid()) = owner_id)
with check ((select auth.uid()) = owner_id);
create policy "Users manage their own render jobs" on public.render_jobs
for all to authenticated using ((select auth.uid()) = owner_id)
with check ((select auth.uid()) = owner_id);
create policy "Users manage their own job events" on public.job_events
for all to authenticated using ((select auth.uid()) = owner_id)
with check ((select auth.uid()) = owner_id);

insert into storage.buckets (id, name, public)
values ('studio-files', 'studio-files', false)
on conflict (id) do update set public = false;

create policy "Users read their own studio files" on storage.objects
for select to authenticated
using (bucket_id = 'studio-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Users upload their own studio files" on storage.objects
for insert to authenticated
with check (bucket_id = 'studio-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Users update their own studio files" on storage.objects
for update to authenticated
using (bucket_id = 'studio-files' and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'studio-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Users delete their own studio files" on storage.objects
for delete to authenticated
using (bucket_id = 'studio-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
