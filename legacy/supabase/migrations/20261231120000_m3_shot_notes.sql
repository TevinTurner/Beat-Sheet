-- Milestone 3, part C3: shot notes.
--   shot_notes: one row per episode video (the original, not a watermarked copy). When you press
--   Read with AI on an episode, Claude looks at frames from each shot beside that episode's script
--   and story notes, through the Batch API (half price), and the worker saves what checks out:
--   each shot's scene, who's in it, what happens, its line, how charged it is, and whether it gives
--   something away. The worker writes it with the secret key; the owner can only read it (and it
--   goes when the file goes).

create table public.shot_notes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  file_id uuid not null unique references public.files (id) on delete cascade,
  episode_id uuid references public.episodes (id) on delete cascade,
  script_file_id uuid references public.files (id) on delete set null,
  status text not null default 'working' check (status in ('working', 'done', 'failed')),
  error text check (error is null or char_length(error) <= 300),
  notes jsonb,
  model text check (model is null or char_length(model) <= 80),
  batch_id text check (batch_id is null or char_length(batch_id) <= 120),
  usage_id uuid references public.ai_usage (id) on delete set null,
  updated_at timestamptz not null default now()
);
create index shot_notes_owner_idx on public.shot_notes (owner_id);
create index shot_notes_episode_idx on public.shot_notes (episode_id);
create index shot_notes_script_idx on public.shot_notes (script_file_id);
create index shot_notes_usage_idx on public.shot_notes (usage_id);

alter table public.shot_notes enable row level security;
alter table public.shot_notes force row level security;
revoke all on public.shot_notes from anon;
revoke all on public.shot_notes from authenticated;
grant select on public.shot_notes to authenticated;
create policy "owner reads own shot_notes" on public.shot_notes for select to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()));
