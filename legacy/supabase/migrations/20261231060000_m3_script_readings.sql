-- Milestone 3, part A: reading the series script, in plain code (no AI).
--   script_readings: one row per script file (each version has its own), holding what the app
--     found: the season, the episodes with their scenes and lines, and plain-word warnings.
--     `outline` is the short summary the Library shows; `reading` is the whole thing.
--   episodes.script_confirmed_hash: set when the owner confirms "this is Episode 3 of the
--     script". It is the fingerprint of that episode's text, so if a new version of the script
--     changes that episode, the question is asked again; unchanged episodes stay confirmed.
-- Same locks as every other table: only the owner, only their own rows.

create table public.script_readings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  file_id uuid not null unique references public.files (id) on delete cascade,
  series_id uuid not null references public.series (id) on delete cascade,
  parser int not null check (parser between 1 and 1000),
  season_number int check (season_number is null or season_number between 1 and 99),
  outline jsonb not null,
  reading jsonb not null,
  warnings text[] not null default '{}' check (cardinality(warnings) <= 25),
  read_at timestamptz not null default now()
);
create index script_readings_owner_idx on public.script_readings (owner_id);
create index script_readings_series_idx on public.script_readings (series_id);

alter table public.episodes
  add column script_confirmed_hash text check (script_confirmed_hash is null or script_confirmed_hash ~ '^[0-9a-f]{64}$');

do $$
declare t text;
begin
  foreach t in array array['script_readings'] loop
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
