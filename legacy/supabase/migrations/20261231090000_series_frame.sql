-- Each series is shot in one frame: vertical (9:16, the default) or widescreen (16:9).
-- It's chosen when the series is set up and is the shape the editor will export episodes in
-- (Milestone 4). A widescreen series also gets tall promo cuts for TikTok and Reels.
alter table public.series
  add column frame text not null default 'vertical'
  constraint series_frame_check check (frame in ('vertical', 'wide'));
