-- Milestone 4a, part 1: cuts.
--   cuts: one row per teaser, trailer, episode promo or fan montage, with the settings chosen in
--     Set up a cut: what it is, which episodes go in (several for a trailer), the song (or none,
--     for the in-app sound), how much it may reveal, and where it's going.
--   cut_versions: the cut file, one row per change, never edited. Undo steps back a version;
--     Back to the first cut returns to the first cut's version. The same file drives the preview
--     and the export, so what you preview is what you export.
-- Both are the owner's own: read, add and remove; a cut's settings can change, its versions can't.

create table public.cuts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  series_id uuid not null references public.series (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  mode text not null check (mode in ('teaser', 'trailer', 'promo', 'montage')),
  episode_ids uuid[] not null check (cardinality(episode_ids) between 1 and 20),
  song_file_id uuid references public.files (id) on delete set null,
  reveal text not null default 'episode' check (reveal in ('episode', 'setup')),
  platform text not null default 'tiktok' check (platform in ('tiktok', 'reels', 'story')),
  angle text check (angle is null or char_length(angle) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index cuts_owner_idx on public.cuts (owner_id);
create index cuts_series_idx on public.cuts (series_id);
create index cuts_song_idx on public.cuts (song_file_id);
create index cuts_episodes_idx on public.cuts using gin (episode_ids);

create table public.cut_versions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  cut_id uuid not null references public.cuts (id) on delete cascade,
  number integer not null check (number >= 1),
  made_by text not null check (made_by in ('setup', 'first_cut', 'edit', 'take', 'restore')),
  cut jsonb not null check (jsonb_typeof(cut) = 'object' and octet_length(cut::text) <= 200000),
  created_at timestamptz not null default now(),
  unique (cut_id, number)
);
create index cut_versions_owner_idx on public.cut_versions (owner_id);

alter table public.cuts enable row level security;
alter table public.cuts force row level security;
alter table public.cut_versions enable row level security;
alter table public.cut_versions force row level security;
revoke all on public.cuts from anon;
revoke all on public.cut_versions from anon;
revoke all on public.cuts from authenticated;
revoke all on public.cut_versions from authenticated;
grant select, insert, update, delete on public.cuts to authenticated;
grant select, insert, delete on public.cut_versions to authenticated;

create policy "owner reads own cuts" on public.cuts for select to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()));
create policy "owner adds own cuts" on public.cuts for insert to authenticated
  with check (
    owner_id = (select auth.uid()) and (select private.is_owner())
    and exists (select 1 from public.series x where x.id = series_id and x.owner_id = (select auth.uid()))
  );
create policy "owner changes own cuts" on public.cuts for update to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()))
  with check (owner_id = (select auth.uid()) and (select private.is_owner()));
create policy "owner removes own cuts" on public.cuts for delete to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()));

create policy "owner reads own cut_versions" on public.cut_versions for select to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()));
create policy "owner adds own cut_versions" on public.cut_versions for insert to authenticated
  with check (
    owner_id = (select auth.uid()) and (select private.is_owner())
    and exists (select 1 from public.cuts c where c.id = cut_id and c.owner_id = (select auth.uid()))
  );
create policy "owner removes own cut_versions" on public.cut_versions for delete to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()));
