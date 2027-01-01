-- BeatSheet 002: what each AI run cost, so the app can hold its own monthly limit.
-- Rows are written by the /api/direct route with the owner's session; nobody else can read or write.

create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade not null default auth.uid(),
  project_id uuid references public.projects (id) on delete set null,
  route text not null check (length(route) between 1 and 40),
  model text not null check (length(model) between 1 and 80),
  input_tokens integer not null check (input_tokens >= 0),
  output_tokens integer not null check (output_tokens >= 0),
  cache_read_tokens integer not null default 0 check (cache_read_tokens >= 0),
  cache_write_tokens integer not null default 0 check (cache_write_tokens >= 0),
  cost_usd numeric(10, 6) not null check (cost_usd >= 0),
  created_at timestamptz not null default now()
);

create index ai_usage_user_month on public.ai_usage (user_id, created_at desc);

alter table public.ai_usage enable row level security;
alter table public.ai_usage force row level security;

revoke all on public.ai_usage from anon, authenticated;
-- Usage is a ledger: it can be read and added to, never changed or removed.
grant select, insert on public.ai_usage to authenticated;

create policy "ai_usage: read own" on public.ai_usage
  for select to authenticated using (user_id = (select auth.uid()));
create policy "ai_usage: add own" on public.ai_usage
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "ai_usage: owner only" on public.ai_usage
  as restrictive for all to authenticated
  using ((select private.is_owner())) with check ((select private.is_owner()));
