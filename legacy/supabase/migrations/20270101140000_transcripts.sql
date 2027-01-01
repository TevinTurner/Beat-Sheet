-- The episode is the one source (January 1, 2027): no script to upload. The worker transcribes each
-- episode's dialogue instead, so captions and shot notes come from what's actually on screen.
--   transcripts: one row per episode video, each line with its start and end in the episode.
--   The worker writes it with the secret key; the owner can only read it, and it goes when the
--   file goes.

create table public.transcripts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  file_id uuid not null unique references public.files (id) on delete cascade,
  status text not null default 'working' check (status in ('working', 'done', 'failed')),
  error text check (error is null or char_length(error) <= 300),
  result jsonb check (result is null or pg_column_size(result) <= 400000),
  tool text check (tool is null or char_length(tool) <= 80),
  updated_at timestamptz not null default now()
);
create index transcripts_owner_idx on public.transcripts (owner_id);

alter table public.transcripts enable row level security;
alter table public.transcripts force row level security;
revoke all on public.transcripts from anon;
revoke all on public.transcripts from authenticated;
grant select on public.transcripts to authenticated;
create policy "owner reads own transcripts" on public.transcripts for select to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()));
