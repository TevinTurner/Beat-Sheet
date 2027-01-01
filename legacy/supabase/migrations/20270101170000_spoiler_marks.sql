-- Spoiler marks: the owner's say over what a promo may show, one row per episode video (the
-- original, not a watermarked copy). Where the story turns and where the ending starts, in
-- seconds, and "show" or "keep out" on any shot (by the shot's id, sh1, sh2, ...). These win over
-- the AI's reading, but the worker never lets anything past the cutoff into a cut. Kept apart from
-- shot_notes so reading an episode again never wipes them. The owner reads and writes them; the
-- worker reads them with the secret key.

create table public.spoiler_marks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  file_id uuid not null unique references public.files (id) on delete cascade,
  turn_at numeric check (turn_at is null or (turn_at >= 0 and turn_at <= 86400)),
  ending_at numeric check (ending_at is null or (ending_at >= 0 and ending_at <= 86400)),
  shots jsonb not null default '{}'::jsonb
    check (jsonb_typeof(shots) = 'object' and pg_column_size(shots) <= 16384),
  updated_at timestamptz not null default now()
);
create index spoiler_marks_owner_idx on public.spoiler_marks (owner_id);

alter table public.spoiler_marks enable row level security;
alter table public.spoiler_marks force row level security;
revoke all on public.spoiler_marks from anon;
revoke all on public.spoiler_marks from authenticated;
grant select, insert, update, delete on public.spoiler_marks to authenticated;

create policy "owner reads own spoiler_marks" on public.spoiler_marks for select to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()));
create policy "owner adds own spoiler_marks" on public.spoiler_marks for insert to authenticated
  with check (owner_id = (select auth.uid()) and (select private.is_owner()));
create policy "owner changes own spoiler_marks" on public.spoiler_marks for update to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()))
  with check (owner_id = (select auth.uid()) and (select private.is_owner()));
create policy "owner removes own spoiler_marks" on public.spoiler_marks for delete to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()));
