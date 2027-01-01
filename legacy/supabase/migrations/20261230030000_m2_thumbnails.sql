-- Milestone 2: thumbnails. The worker makes a small JPEG for each still, logo and episode and
-- stores it in the owner's own vault folder (<owner>/thumbs/<file>.jpg), so the existing
-- owner-only storage rules cover it. This column records where it is.
alter table public.files
  add column thumb_path text
  check (thumb_path is null or thumb_path ~ '^[0-9a-f-]{36}/thumbs/[0-9a-f-]{36}\.jpg$');
