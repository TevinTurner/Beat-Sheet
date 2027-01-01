-- Four more things a cut can be: a cold-open teaser, a character spot, a full trailer and a scene cut,
-- beside the first four. Cuts already made are untouched.
alter table public.cuts drop constraint cuts_mode_check;
alter table public.cuts add constraint cuts_mode_check check (
  mode in (
    'teaser', 'trailer', 'promo', 'montage',
    'teaser_15s', 'promo_30s', 'trailer_90s', 'scene_cut_120s'
  )
);
