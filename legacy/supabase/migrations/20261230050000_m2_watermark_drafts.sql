-- Watermark station, live preview: a job starts as a draft when a file is chosen. The worker finds
-- its faces straight away (stored in layout) so the station can draw the logo live; pressing Make
-- queues it.
alter table public.watermark_jobs drop constraint watermark_jobs_status_check;
alter table public.watermark_jobs add constraint watermark_jobs_status_check
  check (status in ('draft', 'queued', 'working', 'done', 'failed'));
alter table public.watermark_jobs alter column status set default 'draft';
