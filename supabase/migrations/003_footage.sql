-- BeatSheet migration 003: keep the footage.
--
-- Clips, scores and stamps dropped in the tray are uploaded from the browser straight to a private
-- `dailies` bucket (never through a serverless function), under <user_id>/. Each stored file gets a
-- row in public.footage with what the app read from it, including what was heard, so a saved cut
-- reopens on any device and re-rolls without listening again. Same locks as everything else:
-- the caller's own rows and folder, and only the owner at all.

create table public.footage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade not null default auth.uid(),
  storage_path text not null unique check (storage_path = user_id::text || '/' || id::text || '.' || split_part(storage_path, '.', 2)),
  name text not null check (length(name) between 1 and 200),
  kind text not null check (kind in ('video', 'audio', 'image')),
  mime text not null check (mime in ('video/mp4', 'video/quicktime', 'audio/mpeg', 'audio/wav', 'image/png')),
  size bigint not null check (size > 0 and size <= 52428800),
  duration_sec numeric check (duration_sec is null or (duration_sec > 0 and duration_sec <= 86400)),
  width integer check (width is null or (width > 0 and width <= 16384)),
  height integer check (height is null or (height > 0 and height <= 16384)),
  hearing jsonb check (hearing is null or pg_column_size(hearing) <= 65536),
  score jsonb check (score is null or pg_column_size(score) <= 16384),
  created_at timestamptz not null default now()
);
create index footage_user_created on public.footage (user_id, created_at desc);
create unique index footage_user_name_size on public.footage (user_id, name, size);

alter table public.footage enable row level security;
alter table public.footage force row level security;

revoke all on public.footage from anon, authenticated;
grant select, insert, delete on public.footage to authenticated;
-- Only what the app learns later may change: what was heard, the score's beats, the size of the picture.
grant update (hearing, score, duration_sec, width, height) on public.footage to authenticated;

create policy "footage_select_own" on public.footage
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "footage_insert_own" on public.footage
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "footage_update_own" on public.footage
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "footage_delete_own" on public.footage
  for delete to authenticated using ((select auth.uid()) = user_id);
create policy "footage_owner_only" on public.footage
  as restrictive for all to authenticated
  using ((select private.is_owner())) with check ((select private.is_owner()));

-- Storage: private dailies bucket, the tray's file types, 50 MB a file (the free plan's upload limit).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dailies', 'dailies', false, 52428800,
        array['video/mp4', 'video/quicktime', 'audio/mpeg', 'audio/wav', 'image/png'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "dailies_select_own" on storage.objects
  for select to authenticated
  using (bucket_id = 'dailies' and (select auth.uid())::text = (storage.foldername(name))[1]);
create policy "dailies_insert_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'dailies' and (select auth.uid())::text = (storage.foldername(name))[1]);
create policy "dailies_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'dailies' and (select auth.uid())::text = (storage.foldername(name))[1]);

create policy "dailies_owner_only" on storage.objects
  as restrictive for all to authenticated
  using (bucket_id <> 'dailies' or (select private.is_owner()))
  with check (bucket_id <> 'dailies' or (select private.is_owner()));
