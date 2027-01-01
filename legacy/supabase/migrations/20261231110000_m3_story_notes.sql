-- Milestone 3, part C2: story notes.
--   story_notes: one row per script file (each version gets its own when you press Read with AI).
--   Claude reads the whole season script once and the worker saves what it found, after checking
--   every scene and line it points to exists in the script: each episode's beats, what must stay
--   out of promos, strong lines, and each character's arc. The worker writes it with the secret
--   key; the owner can only read it (and it goes when the file goes).

create table public.story_notes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  file_id uuid not null unique references public.files (id) on delete cascade,
  series_id uuid not null references public.series (id) on delete cascade,
  status text not null default 'working' check (status in ('working', 'done', 'failed')),
  error text check (error is null or char_length(error) <= 300),
  notes jsonb,
  model text check (model is null or char_length(model) <= 80),
  usage_id uuid references public.ai_usage (id) on delete set null,
  updated_at timestamptz not null default now()
);
create index story_notes_owner_idx on public.story_notes (owner_id);
create index story_notes_series_idx on public.story_notes (series_id);

alter table public.story_notes enable row level security;
alter table public.story_notes force row level security;
revoke all on public.story_notes from anon;
revoke all on public.story_notes from authenticated;
grant select on public.story_notes to authenticated;
create policy "owner reads own story_notes" on public.story_notes for select to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()));
