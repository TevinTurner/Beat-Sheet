-- Versions, duplicates and the storage meter.
-- replaces_id: a new version points at the file it replaces. The older file counts as replaced while
--   a ready, not-deleted newer version exists, so deleting the new version brings the old one back.
-- content_hash: the SHA-256 the browser works out before uploading, so the same file isn't added twice.

alter table public.files add column replaces_id uuid references public.files (id) on delete set null;
alter table public.files add column content_hash text check (content_hash is null or content_hash ~ '^[0-9a-f]{64}$');
create index files_replaces_idx on public.files (replaces_id) where replaces_id is not null;
create index files_owner_hash_idx on public.files (owner_id, content_hash) where content_hash is not null;
