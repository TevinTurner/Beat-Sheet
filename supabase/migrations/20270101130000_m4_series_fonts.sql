-- Milestone 4a, PR 6a: series fonts (Settings → Series fonts).
--   series_fonts: each series' title font and plain companion font, picked from Google Fonts (the
--   app keeps its own copy) or uploaded as a font file. Kept in private storage, so the browser
--   preview and the worker's export use the same file. A series with none uses the default font.
-- Same locks as every other table: only the owner, only their own rows.

create table public.series_fonts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  series_id uuid not null references public.series (id) on delete cascade,
  role text not null check (role in ('title', 'companion')),
  source text not null check (source in ('google', 'file')),
  family text not null check (char_length(btrim(family)) between 1 and 80),
  storage_path text not null unique
    check (storage_path ~ '^[0-9a-f-]{36}/fonts/[0-9a-f-]{36}\.(ttf|otf|woff2)$'),
  size_bytes int check (size_bytes is null or size_bytes between 1 and 10485760),
  -- False while the file is on its way (a reserved place); true once it's checked.
  ready boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index series_fonts_one_per_role on public.series_fonts (series_id, role) where ready;
create index series_fonts_owner_idx on public.series_fonts (owner_id);
create index series_fonts_series_idx on public.series_fonts (series_id);

alter table public.series_fonts enable row level security;
alter table public.series_fonts force row level security;
revoke all on public.series_fonts from anon;
grant select, insert, update, delete on public.series_fonts to authenticated;
create policy "owner reads own series_fonts" on public.series_fonts for select to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()));
create policy "owner adds own series_fonts" on public.series_fonts for insert to authenticated
  with check (
    owner_id = (select auth.uid()) and (select private.is_owner())
    and exists (select 1 from public.series s where s.id = series_id and s.owner_id = (select auth.uid()))
  );
create policy "owner changes own series_fonts" on public.series_fonts for update to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()))
  with check (owner_id = (select auth.uid()) and (select private.is_owner()));
create policy "owner removes own series_fonts" on public.series_fonts for delete to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()));

-- Font uploads: like files and logos, only to a path the app reserved first (a series_fonts row
-- with that path, not yet checked), inside the owner's own folder.
create policy "owner uploads reserved fonts" on storage.objects for insert to authenticated
with check (
  bucket_id = 'vault'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and (storage.foldername(name))[2] = 'fonts'
  and (select private.is_owner())
  and exists (
    select 1 from public.series_fonts f
    where f.storage_path = storage.objects.name
      and f.owner_id = (select auth.uid())
      and not f.ready
  )
);

-- The vault takes font files too.
update storage.buckets
set allowed_mime_types = allowed_mime_types || array['font/ttf', 'font/otf', 'font/woff2']
where id = 'vault' and not ('font/ttf' = any (allowed_mime_types));
