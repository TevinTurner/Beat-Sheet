-- Deleting a series: it waits in Recently deleted for 30 days, like files.
--   series.deleted_at: when it was deleted. Its files are marked deleted at exactly the same
--   moment, so restoring the series brings back those files and not ones deleted earlier.
--   The daily tidy-up removes the series (with its seasons and episodes) once its files are gone.
alter table public.series add column deleted_at timestamptz;
create index series_deleted_idx on public.series (deleted_at) where deleted_at is not null;
