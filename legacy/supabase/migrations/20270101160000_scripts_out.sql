-- The episode is the one source (January 1, 2027): scripts come out of Beat Sheet.
-- The AI now reads each episode from its frames and its transcript, so the script's reading, its
-- story notes and the episode-matching fingerprint go. Nothing of the owner's is lost: at the time
-- of writing there were no scripts, readings or story notes. The three past story-notes charges in
-- ai_usage stay, so this month's spend is still right; their purpose stays allowed for that reason.

drop table if exists public.story_notes;
drop table if exists public.script_readings;

alter table public.shot_notes drop column if exists script_file_id;
alter table public.episodes drop column if exists script_confirmed_hash;

-- No file is a script any more, and none can be uploaded as one.
delete from public.files where kind = 'script';
alter table public.files drop constraint files_kind_check;
alter table public.files add constraint files_kind_check
  check (kind in ('episode', 'still', 'song', 'logo'));

-- Plain text was only ever for scripts.
update storage.buckets
set allowed_mime_types = array_remove(allowed_mime_types, 'text/plain')
where id = 'vault';
