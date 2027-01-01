-- Milestone 4a, part 4: Preview.
-- A small copy of each episode video (the long side 640 pixels, H.264, a keyframe every half second)
-- so a cut plays on the beat sheet without streaming the original. Made by the worker the first time
-- an episode goes into a cut, kept beside the thumbnails in the owner's own folder of the private
-- vault bucket (so the same storage rules cover it), and removed with the file.
alter table public.files
  add column preview_path text
    check (preview_path is null or preview_path ~ '^[0-9a-f-]{36}/previews/[0-9a-f-]{36}\.mp4$'),
  add column preview_status text
    check (preview_status is null or preview_status in ('working', 'done', 'failed'));
