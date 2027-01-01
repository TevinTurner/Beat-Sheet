-- Recently deleted: deleting a file only marks it. It waits 30 days, can be restored, and is then
-- removed for good (stored file, thumbnail and row) by the worker's daily tidy-up.
alter table public.files add column deleted_at timestamptz;
create index files_deleted_idx on public.files (deleted_at) where deleted_at is not null;
