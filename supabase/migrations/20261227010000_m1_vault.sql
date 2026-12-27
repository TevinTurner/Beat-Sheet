-- Milestone 1: sign-in and the vault.
-- Every table is owned by one user and locked twice:
--   1. row-level rules: a row is visible only to the user in its owner_id;
--   2. private.is_owner(): the signed-in user must be the one recorded owner.
-- So even if a second account were ever created, it would see and change nothing.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- The one owner, by user id (never by a typed email address).
create table private.app_owner (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
revoke all on private.app_owner from public, anon, authenticated;

create or replace function private.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.app_owner o where o.user_id = (select auth.uid()));
$$;
revoke all on function private.is_owner() from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.is_owner() to authenticated;

-- Record the owner: the single account that exists (created by hand in milestone 0).
do $$
begin
  if (select count(*) from auth.users) <> 1 then
    raise exception 'Expected exactly one account to record as the owner, found %', (select count(*) from auth.users);
  end if;
  insert into private.app_owner (user_id) select id from auth.users;
end $$;

-- ---------- tables ----------

create table public.series (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  created_at timestamptz not null default now()
);

create table public.seasons (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  series_id uuid not null references public.series (id) on delete cascade,
  number int not null check (number between 1 and 99),
  created_at timestamptz not null default now(),
  unique (series_id, number)
);

create table public.episodes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  season_id uuid not null references public.seasons (id) on delete cascade,
  number int not null check (number between 1 and 999),
  title text check (title is null or char_length(title) <= 160),
  created_at timestamptz not null default now(),
  unique (season_id, number)
);

create table public.folders (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  created_at timestamptz not null default now()
);

create table public.files (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('episode', 'still', 'song', 'script', 'logo')),
  series_id uuid references public.series (id) on delete set null,
  season_id uuid references public.seasons (id) on delete set null,
  episode_id uuid references public.episodes (id) on delete set null,
  folder_id uuid references public.folders (id) on delete set null,
  original_name text not null check (char_length(original_name) between 1 and 255),
  storage_path text not null unique,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  status text not null default 'uploading' check (status in ('uploading', 'ready', 'rejected')),
  reject_reason text,
  created_at timestamptz not null default now(),
  ready_at timestamptz
);
create index files_owner_created_idx on public.files (owner_id, created_at desc);
create index files_series_idx on public.files (series_id);
create index files_season_idx on public.files (season_id);
create index files_episode_idx on public.files (episode_id);
create index files_folder_idx on public.files (folder_id);
create index seasons_series_idx on public.seasons (series_id);
create index episodes_season_idx on public.episodes (season_id);

create table public.settings (
  owner_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- ---------- row-level rules ----------
-- Same four rules on every table: only the owner, only their own rows.

do $$
declare t text;
begin
  foreach t in array array['series', 'seasons', 'episodes', 'folders', 'files', 'settings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format($p$create policy "owner reads own %1$s" on public.%1$I for select to authenticated
      using (owner_id = (select auth.uid()) and (select private.is_owner()))$p$, t);
    execute format($p$create policy "owner adds own %1$s" on public.%1$I for insert to authenticated
      with check (owner_id = (select auth.uid()) and (select private.is_owner()))$p$, t);
    execute format($p$create policy "owner changes own %1$s" on public.%1$I for update to authenticated
      using (owner_id = (select auth.uid()) and (select private.is_owner()))
      with check (owner_id = (select auth.uid()) and (select private.is_owner()))$p$, t);
    execute format($p$create policy "owner removes own %1$s" on public.%1$I for delete to authenticated
      using (owner_id = (select auth.uid()) and (select private.is_owner()))$p$, t);
  end loop;
end $$;

-- ---------- private storage ----------
-- One private bucket. 50 MB a file matches the Free plan's cap (raised with Supabase Pro in milestone 4).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'vault', 'vault', false, 52428800,
  array['video/mp4', 'video/quicktime', 'image/jpeg', 'image/png', 'image/webp',
        'audio/mpeg', 'audio/wav', 'audio/mp4', 'audio/aac', 'text/plain']
);

-- Uploads: only into the owner's own folder, and only to a path the app reserved first
-- (a files row in 'uploading'), so the server chooses every path.
create policy "owner uploads to reserved paths" on storage.objects for insert to authenticated
with check (
  bucket_id = 'vault'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and (select private.is_owner())
  and exists (
    select 1 from public.files f
    where f.storage_path = storage.objects.name
      and f.owner_id = (select auth.uid())
      and f.status = 'uploading'
  )
);

create policy "owner reads own vault files" on storage.objects for select to authenticated
using (
  bucket_id = 'vault'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and (select private.is_owner())
);

create policy "owner removes own vault files" on storage.objects for delete to authenticated
using (
  bucket_id = 'vault'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and (select private.is_owner())
);
-- No update rule: files are never overwritten in place.
