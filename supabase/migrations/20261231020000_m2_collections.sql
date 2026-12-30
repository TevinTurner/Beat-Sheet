-- Collections replace folders. A file's real home is its series, season and episode; a collection
-- is a hand-picked set across them ("Instagram picks", "Press kit"), and a file can be in several.
-- Existing folders become collections with the same files. files.folder_id and the folders table
-- stay for now (unused by the app) and are removed in a later change, once collections are checked.
-- Also: logo files in the library become stills in a "Logos" collection; watermark logos live only
-- in Settings → Watermarks. And a series has one script, so scripts belong to the whole series.

create table public.collections (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  created_at timestamptz not null default now()
);
create unique index collections_owner_name_idx on public.collections (owner_id, lower(btrim(name)));

create table public.collection_files (
  collection_id uuid not null references public.collections (id) on delete cascade,
  file_id uuid not null references public.files (id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (collection_id, file_id)
);
create index collection_files_file_idx on public.collection_files (file_id);

-- Same four owner rules as every other table. Adding a file to a collection also checks that both
-- the collection and the file are the owner's.
do $$
declare t text;
begin
  foreach t in array array['collections', 'collection_files'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format($p$create policy "owner reads own %1$s" on public.%1$I for select to authenticated
      using (owner_id = (select auth.uid()) and (select private.is_owner()))$p$, t);
    execute format($p$create policy "owner changes own %1$s" on public.%1$I for update to authenticated
      using (owner_id = (select auth.uid()) and (select private.is_owner()))
      with check (owner_id = (select auth.uid()) and (select private.is_owner()))$p$, t);
    execute format($p$create policy "owner removes own %1$s" on public.%1$I for delete to authenticated
      using (owner_id = (select auth.uid()) and (select private.is_owner()))$p$, t);
  end loop;
end $$;
create policy "owner adds own collections" on public.collections for insert to authenticated
  with check (owner_id = (select auth.uid()) and (select private.is_owner()));
create policy "owner adds own collection_files" on public.collection_files for insert to authenticated
  with check (
    owner_id = (select auth.uid()) and (select private.is_owner())
    and exists (select 1 from public.collections c where c.id = collection_id and c.owner_id = (select auth.uid()))
    and exists (select 1 from public.files f where f.id = file_id and f.owner_id = (select auth.uid()))
  );

-- Folders become collections (same id, name and files).
insert into public.collections (id, owner_id, name, created_at)
select id, owner_id, name, created_at from public.folders;
insert into public.collection_files (collection_id, file_id, owner_id)
select folder_id, id, owner_id from public.files where folder_id is not null;

-- Logo files become stills, gathered in a "Logos" collection (one per owner who has any).
insert into public.collections (owner_id, name)
select distinct f.owner_id, 'Logos' from public.files f
where f.kind = 'logo'
  and not exists (select 1 from public.collections c where c.owner_id = f.owner_id and lower(btrim(c.name)) = 'logos');
insert into public.collection_files (collection_id, file_id, owner_id)
select c.id, f.id, f.owner_id from public.files f
join public.collections c on c.owner_id = f.owner_id and lower(btrim(c.name)) = 'logos'
where f.kind = 'logo'
on conflict do nothing;
update public.files set kind = 'still' where kind = 'logo';

-- A series has one script: scripts filed under a season or episode move up to the whole series.
update public.files set season_id = null, episode_id = null
where kind = 'script' and (season_id is not null or episode_id is not null);
