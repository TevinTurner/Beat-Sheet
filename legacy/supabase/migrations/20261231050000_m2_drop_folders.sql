-- Folders were replaced by collections (20261231020000_m2_collections.sql), which copied every
-- folder and its files across with the same ids. Nothing in the app or the worker reads
-- files.folder_id or the folders table any more, so both go.
drop index if exists public.files_folder_idx;
alter table public.files drop column folder_id;
drop table public.folders;
