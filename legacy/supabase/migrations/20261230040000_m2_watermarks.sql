-- Milestone 2: the watermark station.
--   watermarks: the saved logos (Settings → Watermarks), each with its size, opacity and placement.
--   watermark_jobs: one row per file being watermarked; the worker fills in progress and the result.
--   files.source_file_id: a watermarked copy points at its original.
-- Same locks as every other table: only the owner, only their own rows.

create table public.watermarks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  storage_path text unique check (storage_path is null or storage_path ~ '^[0-9a-f-]{36}/watermarks/[0-9a-f-]{36}-[0-9a-z]{8}\.png$'),
  width_px int check (width_px is null or width_px between 1 and 8000),
  height_px int check (height_px is null or height_px between 1 and 8000),
  size_pct int not null default 34 check (size_pct between 5 and 80),
  opacity_pct int not null default 38 check (opacity_pct between 5 and 100),
  placement text not null default 'action' check (placement in ('action', 'centre', 'corner')),
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index watermarks_one_default on public.watermarks (owner_id) where is_default;
create index watermarks_owner_idx on public.watermarks (owner_id);

create table public.watermark_jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  file_id uuid not null references public.files (id) on delete cascade,
  watermark_id uuid references public.watermarks (id) on delete set null,
  size_pct int not null check (size_pct between 5 and 80),
  opacity_pct int not null check (opacity_pct between 5 and 100),
  placement text not null check (placement in ('action', 'centre', 'corner')),
  status text not null default 'queued' check (status in ('queued', 'working', 'done', 'failed')),
  error text check (error is null or char_length(error) <= 300),
  result_file_id uuid references public.files (id) on delete set null,
  layout jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index watermark_jobs_owner_created_idx on public.watermark_jobs (owner_id, created_at desc);
create index watermark_jobs_file_idx on public.watermark_jobs (file_id);
create index watermark_jobs_watermark_idx on public.watermark_jobs (watermark_id);
create index watermark_jobs_result_idx on public.watermark_jobs (result_file_id);

alter table public.files add column source_file_id uuid references public.files (id) on delete set null;
create index files_source_idx on public.files (source_file_id);

do $$
declare t text;
begin
  foreach t in array array['watermarks', 'watermark_jobs'] loop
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

-- Logo uploads: like files, only to a path the app reserved first (a watermarks row with that
-- path), inside the owner's own folder. The worker writes watermarked copies with the secret key.
create policy "owner uploads reserved watermark logos" on storage.objects for insert to authenticated
with check (
  bucket_id = 'vault'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and (storage.foldername(name))[2] = 'watermarks'
  and (select private.is_owner())
  and exists (
    select 1 from public.watermarks w
    where w.storage_path = storage.objects.name
      and w.owner_id = (select auth.uid())
      and w.width_px is null
  )
);
