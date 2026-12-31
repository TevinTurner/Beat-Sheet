-- Milestone 4a, part 3: the beat sheet.
-- cuts.pool: the shots this cut can use, saved by the worker with each first cut or take: every
-- shot of the cut's episodes, safe or held back (with why), and what it shows from the shot notes.
-- The beat sheet offers only safe shots to swap in, and every saved version is checked against it,
-- so the spoiler rules live in one place (worker/beat_sheet_worker/first_cut.py).
alter table public.cuts
  add column pool jsonb check (pool is null or (jsonb_typeof(pool) = 'array' and octet_length(pool::text) <= 400000));
alter table public.cuts drop constraint cuts_job_check;
alter table public.cuts add constraint cuts_job_check check (job is null or job in ('angles', 'first_cut', 'take'));
