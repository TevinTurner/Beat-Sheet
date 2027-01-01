-- BeatSheet, first migration: the series profile, projects, and the private brand-assets bucket.
--
-- Two locks on every row and every file:
--   1. auth.uid() = user_id (or the caller's own folder in storage), as the spec asks.
--   2. private.is_owner(): the signed-in email must be the one row in private.owner. Google sign-in
--      creates a Supabase user for anyone who tries it, before the app's callback can sign them out;
--      this restrictive policy means such a user can't read, write or upload anything even by calling
--      Supabase directly. The owner's email is set once with SQL and never lives in this repo:
--        insert into private.owner (email) values ('<owner email>');

-- ---------------------------------------------------------------------------------------------
-- Owner lock

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create table private.owner (
  id boolean primary key default true check (id), -- at most one row
  email text not null check (email = lower(email) and length(email) between 3 and 320)
);
revoke all on private.owner from public, anon, authenticated;

create or replace function private.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.owner o
    where o.email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;
revoke all on function private.is_owner() from public, anon;
grant execute on function private.is_owner() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Series profile: one per user

create table public.series_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade not null unique,
  series_title text not null default 'UNTITLED SERIES' check (length(series_title) between 1 and 60),
  default_aspect_ratio text not null default '9:16' check (default_aspect_ratio in ('9:16', '16:9')),
  default_genre text not null default 'BL / Slow-Burn' check (length(default_genre) between 1 and 60),
  default_lut text not null default 'moody_cinema'
    check (default_lut in ('moody_cinema', 'golden_hour_35mm', 'high_contrast_noir', 'luxury_champagne', 'daylight_pop')),
  watermark_storage_path text check (watermark_storage_path is null or watermark_storage_path = user_id::text || '/watermark.png'),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------------------------
-- Projects

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade not null,
  title text not null check (length(title) between 1 and 120),
  aspect_ratio text not null check (aspect_ratio in ('9:16', '16:9')),
  cut_format text not null check (length(cut_format) between 1 and 60),
  genre_trope text not null check (length(genre_trope) between 1 and 60),
  director_note text check (director_note is null or length(director_note) <= 300),
  edl_json jsonb not null default '{}'::jsonb check (pg_column_size(edl_json) <= 262144),
  poster_plan_json jsonb not null default '{}'::jsonb check (pg_column_size(poster_plan_json) <= 65536),
  seo_copy_json jsonb not null default '{}'::jsonb check (pg_column_size(seo_copy_json) <= 65536),
  created_at timestamptz not null default now()
);
create index projects_user_id_created_at_idx on public.projects (user_id, created_at desc);

-- ---------------------------------------------------------------------------------------------
-- Row-level security

alter table public.series_profiles enable row level security;
alter table public.series_profiles force row level security;
alter table public.projects enable row level security;
alter table public.projects force row level security;

revoke all on public.series_profiles, public.projects from anon, authenticated;
grant select, insert, update, delete on public.series_profiles, public.projects to authenticated;

-- 1. Each user sees and changes only their own rows.
create policy "series_profiles_select_own" on public.series_profiles
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "series_profiles_insert_own" on public.series_profiles
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "series_profiles_update_own" on public.series_profiles
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "series_profiles_delete_own" on public.series_profiles
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "projects_select_own" on public.projects
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "projects_insert_own" on public.projects
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "projects_update_own" on public.projects
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "projects_delete_own" on public.projects
  for delete to authenticated using ((select auth.uid()) = user_id);

-- 2. And only the owner at all (restrictive: must pass on top of the policies above).
create policy "series_profiles_owner_only" on public.series_profiles
  as restrictive for all to authenticated
  using ((select private.is_owner())) with check ((select private.is_owner()));
create policy "projects_owner_only" on public.projects
  as restrictive for all to authenticated
  using ((select private.is_owner())) with check ((select private.is_owner()));

-- ---------------------------------------------------------------------------------------------
-- Storage: private brand-assets bucket, PNG only, 5 MB, files under <user_id>/

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('brand-assets', 'brand-assets', false, 5242880, array['image/png'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "brand_assets_select_own" on storage.objects
  for select to authenticated
  using (bucket_id = 'brand-assets' and (select auth.uid())::text = (storage.foldername(name))[1]);
create policy "brand_assets_insert_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'brand-assets' and (select auth.uid())::text = (storage.foldername(name))[1]);
create policy "brand_assets_update_own" on storage.objects
  for update to authenticated
  using (bucket_id = 'brand-assets' and (select auth.uid())::text = (storage.foldername(name))[1])
  with check (bucket_id = 'brand-assets' and (select auth.uid())::text = (storage.foldername(name))[1]);
create policy "brand_assets_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'brand-assets' and (select auth.uid())::text = (storage.foldername(name))[1]);

create policy "brand_assets_owner_only" on storage.objects
  as restrictive for all to authenticated
  using (bucket_id <> 'brand-assets' or (select private.is_owner()))
  with check (bucket_id <> 'brand-assets' or (select private.is_owner()));
