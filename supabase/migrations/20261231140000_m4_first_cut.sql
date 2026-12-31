-- Milestone 4a, part 2: Pick an angle and the first cut.
-- The worker does both in the background and reports back on the cut's row:
--   job: what it's doing (angles, or the first cut); job_status working / done / failed; job_error
--   in plain words; job_usage_id, the AI Usage row it reserved (none for a cut without AI help).
--   angles: the two or three directions Claude suggested, [{title, line}].
-- The chosen angle is already in cuts.angle (null for a cut without AI help).
-- The worker writes these with the secret key; the owner's own row-level rules are unchanged.

alter table public.cuts
  add column job text check (job is null or job in ('angles', 'first_cut')),
  add column job_status text check (job_status is null or job_status in ('working', 'done', 'failed')),
  add column job_error text check (job_error is null or char_length(job_error) <= 300),
  add column job_usage_id uuid references public.ai_usage (id) on delete set null,
  add column job_updated_at timestamptz,
  add column angles jsonb check (angles is null or (jsonb_typeof(angles) = 'array' and jsonb_array_length(angles) <= 3));
create index cuts_job_usage_idx on public.cuts (job_usage_id);
