-- Independent Lecture Video Studio cloud workspace schema.
-- This migration is intentionally separate from the LectureCraft Supabase project.
-- Apply only to a newly provisioned Lecture Video Studio Supabase project.

create extension if not exists pgcrypto;

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  title text not null default 'Untitled lecture' check (char_length(title) <= 200),
  language text not null default 'en' check (language in ('ar', 'en')),
  aspect_ratio text not null default '16:9' check (aspect_ratio in ('16:9', '9:16', '1:1')),
  settings jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'ready', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists lecture_video_projects_owner_updated_idx
  on public.projects (owner_id, updated_at desc);

create table if not exists public.scenes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  position integer not null default 0 check (position >= 0),
  title text not null default '',
  script text not null default '',
  duration_ms integer not null default 3000 check (duration_ms between 1000 and 7200000),
  layout jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, id)
);

create index if not exists lecture_video_scenes_project_position_idx
  on public.scenes (project_id, position);

create table if not exists public.assets (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  scene_id uuid null,
  owner_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  kind text not null check (kind in ('image', 'video', 'audio', 'music', 'diagram')),
  name text not null check (char_length(name) <= 300),
  storage_path text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint lecture_video_assets_scene_project_fk
    foreign key (project_id, scene_id)
    references public.scenes(project_id, id)
    on delete cascade
);

create index if not exists lecture_video_assets_project_created_idx
  on public.assets (project_id, created_at desc);
create index if not exists lecture_video_assets_scene_kind_idx
  on public.assets (scene_id, kind, created_at desc);

create table if not exists public.source_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  file_name text not null check (char_length(file_name) <= 300),
  mime_type text,
  size_bytes bigint check (size_bytes is null or size_bytes between 0 and 52428800),
  storage_path text not null,
  extraction_status text not null default 'pending'
    check (extraction_status in ('pending', 'processing', 'done', 'failed')),
  extracted_text text,
  created_at timestamptz not null default now()
);

create index if not exists lecture_video_source_files_project_created_idx
  on public.source_files (project_id, created_at desc);

alter table public.projects enable row level security;
alter table public.scenes enable row level security;
alter table public.assets enable row level security;
alter table public.source_files enable row level security;

drop policy if exists "Owners manage their Lecture Video projects" on public.projects;
create policy "Owners manage their Lecture Video projects"
  on public.projects for all
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists "Owners manage their Lecture Video scenes" on public.scenes;
create policy "Owners manage their Lecture Video scenes"
  on public.scenes for all
  using (
    owner_id = auth.uid()
    and exists (select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid())
  )
  with check (
    owner_id = auth.uid()
    and exists (select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid())
  );

drop policy if exists "Owners manage their Lecture Video assets" on public.assets;
create policy "Owners manage their Lecture Video assets"
  on public.assets for all
  using (
    owner_id = auth.uid()
    and exists (select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid())
  )
  with check (
    owner_id = auth.uid()
    and exists (select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid())
    and (
      scene_id is null
      or exists (
        select 1 from public.scenes s
        where s.id = scene_id and s.project_id = project_id and s.owner_id = auth.uid()
      )
    )
  );

drop policy if exists "Owners manage their Lecture Video source files" on public.source_files;
create policy "Owners manage their Lecture Video source files"
  on public.source_files for all
  using (
    owner_id = auth.uid()
    and exists (select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid())
  )
  with check (
    owner_id = auth.uid()
    and exists (select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid())
  );

-- Explicit Data API privileges; row-level security remains the ownership boundary.
grant usage on schema public to authenticated;
grant select, insert, update, delete on table
  public.projects, public.scenes, public.assets, public.source_files
  to authenticated;

insert into storage.buckets (id, name, public, file_size_limit)
values ('lecture-video-private', 'lecture-video-private', false, 52428800)
on conflict (id) do update
set public = false, file_size_limit = excluded.file_size_limit;

drop policy if exists "Owners read their Lecture Video files" on storage.objects;
create policy "Owners read their Lecture Video files"
  on storage.objects for select
  using (
    bucket_id = 'lecture-video-private'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Owners upload their Lecture Video files" on storage.objects;
create policy "Owners upload their Lecture Video files"
  on storage.objects for insert
  with check (
    bucket_id = 'lecture-video-private'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Owners update their Lecture Video files" on storage.objects;
create policy "Owners update their Lecture Video files"
  on storage.objects for update
  using (
    bucket_id = 'lecture-video-private'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'lecture-video-private'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Owners delete their Lecture Video files" on storage.objects;
create policy "Owners delete their Lecture Video files"
  on storage.objects for delete
  using (
    bucket_id = 'lecture-video-private'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
