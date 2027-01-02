-- The creative director: researched playbooks, A/B/C cuts, and saved Soul Cinema prompts.
--   trope_playbooks: what's working for each trope (hooks, drops, looks, styles to choose from), from
--     one web research pass and kept, so the next cut with the same trope costs nothing.
--   inspo_readings: the rhythm and layout read from one link or one inspiration file, kept the same way.
--   director_jobs: one row per Claude request. The web app writes the request's settings; the worker
--     makes the call under the monthly cap and leaves the answer; the web app checks it, and only then
--     is it a result. For the cuts, result is the A/B/C set.
--   soul_merges: the Lightbox's "two characters, one frame" prompts.
-- All the owner's own. The worker writes with the secret key.

-- Trailers, posters and collages to take ideas from. They guide a cut and never go into one.
alter table public.files drop constraint files_kind_check;
alter table public.files add constraint files_kind_check
  check (kind in ('episode', 'still', 'song', 'logo', 'inspo'));
-- Where a free song or sound came from, when it was brought in through the app's Pixabay links.
alter table public.files add column source_site text check (source_site is null or source_site = 'pixabay');

create table public.trope_playbooks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  trope text not null check (trope in (
    'first_spark', 'queer_joy', 'enemies_to_lovers', 'slow_burn_longing',
    'secret_confrontation', 'anxious_overwhelm', 'grounded_drama'
  )),
  playbook jsonb not null check (jsonb_typeof(playbook) = 'object' and octet_length(playbook::text) <= 40000),
  sources jsonb not null default '[]'::jsonb
    check (jsonb_typeof(sources) = 'array' and octet_length(sources::text) <= 40000),
  researched_at timestamptz not null default now(),
  unique (owner_id, trope)
);

create table public.inspo_readings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  source text not null check (char_length(source) between 1 and 300),
  file_id uuid references public.files (id) on delete cascade,
  reading jsonb not null check (jsonb_typeof(reading) = 'object' and octet_length(reading::text) <= 20000),
  created_at timestamptz not null default now(),
  unique (owner_id, source)
);
create index inspo_readings_file_idx on public.inspo_readings (file_id);

create table public.director_jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  cut_id uuid not null references public.cuts (id) on delete cascade,
  kind text not null check (kind in ('trope', 'research', 'inspo', 'variants')),
  -- working: with the worker. answered: Claude's answer is in, not checked yet. checking: the web app
  -- is checking it. done or failed: finished.
  status text not null default 'working' check (status in ('working', 'answered', 'checking', 'done', 'failed')),
  attempt smallint not null default 0 check (attempt between 0 and 5),
  input jsonb not null check (jsonb_typeof(input) = 'object' and octet_length(input::text) <= 20000),
  answer jsonb check (answer is null or octet_length(answer::text) <= 400000),
  result jsonb check (result is null or octet_length(result::text) <= 400000),
  error text check (error is null or char_length(error) <= 300),
  usage_id uuid references public.ai_usage (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index director_jobs_owner_idx on public.director_jobs (owner_id);
create index director_jobs_cut_idx on public.director_jobs (cut_id, created_at desc);
create index director_jobs_usage_idx on public.director_jobs (usage_id);
-- One paid request at a time for each cut, whatever two tabs or a double press ask for.
create unique index director_jobs_one_running on public.director_jobs (cut_id)
  where status in ('working', 'answered', 'checking');

create table public.soul_merges (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  series_id uuid not null references public.series (id) on delete cascade,
  character_a_still_id uuid not null references public.files (id) on delete cascade,
  character_b_still_id uuid not null references public.files (id) on delete cascade,
  location text not null check (char_length(btrim(location)) between 1 and 300),
  wardrobe_mode text not null check (wardrobe_mode in ('keep_original_outfits', 'custom_coordinated_swap')),
  custom_wardrobe text check (custom_wardrobe is null or char_length(custom_wardrobe) <= 300),
  expression_and_blocking text not null check (char_length(btrim(expression_and_blocking)) between 1 and 500),
  compiled_prompt text not null check (char_length(compiled_prompt) between 1 and 4000),
  uploaded_still_id uuid references public.files (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (character_a_still_id <> character_b_still_id)
);
create index soul_merges_owner_idx on public.soul_merges (owner_id, updated_at desc);
create index soul_merges_series_idx on public.soul_merges (series_id);
create index soul_merges_a_idx on public.soul_merges (character_a_still_id);
create index soul_merges_b_idx on public.soul_merges (character_b_still_id);
create index soul_merges_uploaded_idx on public.soul_merges (uploaded_still_id);

do $$
declare
  t text;
begin
  foreach t in array array['trope_playbooks', 'inspo_readings', 'director_jobs', 'soul_merges'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke all on public.%I from authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

create policy "owner reads own trope_playbooks" on public.trope_playbooks for select to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()));
create policy "owner adds own trope_playbooks" on public.trope_playbooks for insert to authenticated
  with check (owner_id = (select auth.uid()) and (select private.is_owner()));
create policy "owner changes own trope_playbooks" on public.trope_playbooks for update to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()))
  with check (owner_id = (select auth.uid()) and (select private.is_owner()));
create policy "owner removes own trope_playbooks" on public.trope_playbooks for delete to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()));

create policy "owner reads own inspo_readings" on public.inspo_readings for select to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()));
create policy "owner adds own inspo_readings" on public.inspo_readings for insert to authenticated
  with check (owner_id = (select auth.uid()) and (select private.is_owner()));
create policy "owner changes own inspo_readings" on public.inspo_readings for update to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()))
  with check (owner_id = (select auth.uid()) and (select private.is_owner()));
create policy "owner removes own inspo_readings" on public.inspo_readings for delete to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()));

create policy "owner reads own director_jobs" on public.director_jobs for select to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()));
create policy "owner adds own director_jobs" on public.director_jobs for insert to authenticated
  with check (
    owner_id = (select auth.uid()) and (select private.is_owner())
    and exists (select 1 from public.cuts c where c.id = cut_id and c.owner_id = (select auth.uid()))
  );
create policy "owner changes own director_jobs" on public.director_jobs for update to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()))
  with check (owner_id = (select auth.uid()) and (select private.is_owner()));
create policy "owner removes own director_jobs" on public.director_jobs for delete to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()));

create policy "owner reads own soul_merges" on public.soul_merges for select to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()));
create policy "owner adds own soul_merges" on public.soul_merges for insert to authenticated
  with check (
    owner_id = (select auth.uid()) and (select private.is_owner())
    and exists (select 1 from public.series x where x.id = series_id and x.owner_id = (select auth.uid()))
  );
create policy "owner changes own soul_merges" on public.soul_merges for update to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()))
  with check (owner_id = (select auth.uid()) and (select private.is_owner()));
create policy "owner removes own soul_merges" on public.soul_merges for delete to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()));
