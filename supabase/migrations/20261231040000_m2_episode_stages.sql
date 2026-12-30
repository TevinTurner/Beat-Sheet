-- Episode stages: Upload -> Gather -> Watermark -> Ready to post -> Posted.
-- Upload, Gather and Watermark are worked out from the episode's files each time, so nothing is
-- stored for them. Ready to post and Posted are set by hand and stored here.
alter table public.episodes
  add column ready_at timestamptz,
  add column posted_on date,
  add column posted_tiktok boolean not null default false,
  add column posted_instagram boolean not null default false,
  -- Posted means a date and at least one place; not posted means neither.
  add constraint episodes_posted_check check (
    (posted_on is null and not posted_tiktok and not posted_instagram)
    or (posted_on is not null and (posted_tiktok or posted_instagram))
  );

-- A series can start the Watermark tab with its own watermark. Empty means the account-wide default.
alter table public.series
  add column default_watermark_id uuid references public.watermarks (id) on delete set null;

create index series_default_watermark_idx on public.series (default_watermark_id);
