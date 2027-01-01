-- Milestone 3, part B: what the worker finds in a file.
--   media_readings: one row per file. For an episode, its shots (where each cut is); for a song,
--   its beats, downbeats and tempo. The worker writes it with the secret key; the owner can only
--   read it (and it goes when the file goes). Preview copies wait for the editor (milestone 4).

create table public.media_readings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  file_id uuid not null unique references public.files (id) on delete cascade,
  what text not null check (what in ('shots', 'beats')),
  status text not null default 'working' check (status in ('working', 'done', 'failed')),
  error text check (error is null or char_length(error) <= 300),
  result jsonb,
  tool text check (tool is null or char_length(tool) <= 80),
  updated_at timestamptz not null default now()
);
create index media_readings_owner_idx on public.media_readings (owner_id);

alter table public.media_readings enable row level security;
alter table public.media_readings force row level security;
revoke all on public.media_readings from anon;
revoke all on public.media_readings from authenticated;
grant select on public.media_readings to authenticated;
create policy "owner reads own media_readings" on public.media_readings for select to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()));
