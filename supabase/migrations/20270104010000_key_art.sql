-- The Release page: posters, collages and captions for one cut.
--   key_art_frames: every frame and still looked at for key art, once: where its faces are, and what
--     Claude said it's good for. Frames from an episode are kept in the vault at full quality (path);
--     a still uses its own file (path is null, at_sec is null). reading is null when it's out of focus.
--   key_art_rounds: each four posters or collages made for a cut. Together they are what's been used, so
--     "4 more" never repeats a frame or a layout. picked is the one chosen.
--   Captions are the creative director's: a director_jobs row of their own kind, like the frames step.

alter table public.director_jobs drop constraint director_jobs_kind_check;
alter table public.director_jobs add constraint director_jobs_kind_check
  check (kind in ('trope', 'research', 'inspo', 'variants', 'frames', 'captions'));

create table public.key_art_frames (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  file_id uuid not null references public.files (id) on delete cascade,
  at_sec numeric(9, 3) check (at_sec is null or at_sec >= 0),
  path text check (path is null or char_length(path) <= 300),
  width int not null check (width between 1 and 20000),
  height int not null check (height between 1 and 20000),
  faces jsonb not null default '[]'::jsonb
    check (jsonb_typeof(faces) = 'array' and octet_length(faces::text) <= 10000),
  reading jsonb check (reading is null or (jsonb_typeof(reading) = 'object' and octet_length(reading::text) <= 4000)),
  kept_out boolean not null default false,
  created_at timestamptz not null default now(),
  unique nulls not distinct (file_id, at_sec),
  check ((at_sec is null) = (path is null))
);
create index key_art_frames_owner_idx on public.key_art_frames (owner_id);

create table public.key_art_rounds (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  cut_id uuid not null references public.cuts (id) on delete cascade,
  kind text not null check (kind in ('posters', 'collages')),
  take smallint not null check (take between 0 and 50),
  items jsonb not null check (jsonb_typeof(items) = 'array' and octet_length(items::text) <= 60000),
  picked text check (picked is null or char_length(picked) <= 80),
  created_at timestamptz not null default now(),
  -- Two tabs asking for more at once make one round, not two of the same.
  unique (cut_id, kind, take)
);
create index key_art_rounds_owner_idx on public.key_art_rounds (owner_id);

do $$
declare
  t text;
begin
  foreach t in array array['key_art_frames', 'key_art_rounds'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke all on public.%I from authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

create policy "owner reads own key_art_frames" on public.key_art_frames for select to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()));
create policy "owner adds own key_art_frames" on public.key_art_frames for insert to authenticated
  with check (
    owner_id = (select auth.uid()) and (select private.is_owner())
    and exists (select 1 from public.files f where f.id = file_id and f.owner_id = (select auth.uid()))
  );
create policy "owner changes own key_art_frames" on public.key_art_frames for update to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()))
  with check (owner_id = (select auth.uid()) and (select private.is_owner()));
create policy "owner removes own key_art_frames" on public.key_art_frames for delete to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()));

create policy "owner reads own key_art_rounds" on public.key_art_rounds for select to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()));
create policy "owner adds own key_art_rounds" on public.key_art_rounds for insert to authenticated
  with check (
    owner_id = (select auth.uid()) and (select private.is_owner())
    and exists (select 1 from public.cuts c where c.id = cut_id and c.owner_id = (select auth.uid()))
  );
create policy "owner changes own key_art_rounds" on public.key_art_rounds for update to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()))
  with check (owner_id = (select auth.uid()) and (select private.is_owner()));
create policy "owner removes own key_art_rounds" on public.key_art_rounds for delete to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()));
