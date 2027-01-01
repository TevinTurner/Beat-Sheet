-- Milestone 2: titles, descriptions and notes you can edit (December 30, 2026).
-- Additive only: three new optional text columns. The existing row-level rules
-- ("owner changes own …") already cover updating them.

alter table public.series
  add column description text check (description is null or char_length(description) <= 2000);

alter table public.episodes
  add column synopsis text check (synopsis is null or char_length(synopsis) <= 4000);

alter table public.files
  add column note text check (note is null or char_length(note) <= 2000);
