-- Milestone 3, part C: the AI cap and Usage.
--   ai_usage: one row per Claude call. The worker writes it with the secret key; the owner can
--   only read it. Before a call the worker reserves the estimated cost through ai_reserve(), which
--   refuses if this month's spend plus the estimate would pass the cap. After the call the row is
--   settled with the real token counts and cost.
--   The cap lives in settings.data.ai_cap_usd (whole dollars; $10 when not set), and is never read
--   above $50 whatever is stored. Anthropic's own spending limit stays the safety net behind it.

create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  purpose text not null check (purpose in ('story_notes', 'shot_notes', 'creative_help')),
  label text not null check (char_length(label) between 1 and 200),
  file_id uuid references public.files (id) on delete set null,
  model text not null check (char_length(model) <= 80),
  batch boolean not null default false,
  status text not null default 'reserved' check (status in ('reserved', 'done', 'failed')),
  estimate_usd numeric(10, 4) not null check (estimate_usd >= 0),
  cost_usd numeric(10, 4) not null default 0 check (cost_usd >= 0),
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  cache_read_tokens integer not null default 0 check (cache_read_tokens >= 0),
  cache_write_tokens integer not null default 0 check (cache_write_tokens >= 0),
  error text check (error is null or char_length(error) <= 300),
  settled_at timestamptz
);
create index ai_usage_owner_month_idx on public.ai_usage (owner_id, created_at desc);

alter table public.ai_usage enable row level security;
alter table public.ai_usage force row level security;
revoke all on public.ai_usage from anon;
revoke all on public.ai_usage from authenticated;
grant select on public.ai_usage to authenticated;
create policy "owner reads own ai_usage" on public.ai_usage for select to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_owner()));

-- What counts toward the cap this month (calendar month, UTC): settled calls at their real cost,
-- calls still waiting at their estimate. Kept in one place so the worker and the app agree.
create or replace function private.ai_month_spend(p_owner uuid)
returns numeric
language sql stable security definer set search_path = ''
as $$
  select coalesce(sum(case when status = 'reserved' then estimate_usd else cost_usd end), 0)
  from public.ai_usage
  where owner_id = p_owner and created_at >= date_trunc('month', now(), 'UTC');
$$;

create or replace function private.ai_cap(p_owner uuid)
returns numeric
language sql stable security definer set search_path = ''
as $$
  select least(greatest(coalesce(
    (select case when jsonb_typeof(data -> 'ai_cap_usd') = 'number' then (data ->> 'ai_cap_usd')::numeric end
       from public.settings where owner_id = p_owner),
    10), 0), 50);
$$;

-- Reserves a call's estimated cost, or raises 'ai_cap_reached' when it won't fit under the cap.
-- One owner at a time (an advisory lock), so two calls started together can't both slip under.
create or replace function public.ai_reserve(
  p_owner uuid, p_purpose text, p_label text, p_file uuid, p_model text, p_batch boolean, p_estimate numeric
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  new_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('ai_usage:' || p_owner::text, 0));
  if private.ai_month_spend(p_owner) + p_estimate > private.ai_cap(p_owner) then
    raise exception 'ai_cap_reached' using errcode = 'P0001';
  end if;
  insert into public.ai_usage (owner_id, purpose, label, file_id, model, batch, estimate_usd)
  values (p_owner, p_purpose, p_label, p_file, p_model, p_batch, p_estimate)
  returning id into new_id;
  return new_id;
end;
$$;

revoke all on function private.ai_month_spend(uuid) from public, anon, authenticated;
revoke all on function private.ai_cap(uuid) from public, anon, authenticated;
revoke all on function public.ai_reserve(uuid, text, text, uuid, text, boolean, numeric) from public, anon, authenticated;
grant execute on function public.ai_reserve(uuid, text, text, uuid, text, boolean, numeric) to service_role;
