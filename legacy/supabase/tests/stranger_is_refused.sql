-- Proves a second signed-in account can see and change nothing.
-- Runs entirely inside one transaction that is rolled back, so it leaves no trace.
-- Run it with the Supabase SQL editor or the Supabase connector. It ends by raising
-- 'ALL CHECKS PASSED' (which also forces the rollback); any other error is a failure.

do $$
declare
  owner uuid := (select user_id from private.app_owner limit 1);
  stranger uuid := gen_random_uuid();
  s_id uuid;
  n int;
begin
  -- Setup, as the database owner: one series for the real owner, and a stranger account.
  insert into auth.users (id, aud, role, email) values (stranger, 'authenticated', 'authenticated', 'stranger@example.invalid');
  insert into public.series (owner_id, title) values (owner, 'Owner series') returning id into s_id;

  -- Become the stranger, signed in.
  perform set_config('request.jwt.claims', json_build_object('sub', stranger, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  select count(*) into n from public.series;
  if n <> 0 then raise exception 'FAIL: stranger can see % series', n; end if;
  select count(*) into n from public.files;
  if n <> 0 then raise exception 'FAIL: stranger can see files'; end if;
  select count(*) into n from storage.objects where bucket_id = 'vault';
  if n <> 0 then raise exception 'FAIL: stranger can see vault objects'; end if;
  select count(*) into n from public.script_readings;
  if n <> 0 then raise exception 'FAIL: stranger can see script readings'; end if;
  select count(*) into n from public.media_readings;
  if n <> 0 then raise exception 'FAIL: stranger can see shots and beats'; end if;
  select count(*) into n from public.ai_usage;
  if n <> 0 then raise exception 'FAIL: stranger can see AI usage'; end if;
  select count(*) into n from public.story_notes;
  if n <> 0 then raise exception 'FAIL: stranger can see story notes'; end if;

  begin
    insert into public.ai_usage (owner_id, purpose, label, model, estimate_usd)
    values (stranger, 'story_notes', 'Planted', 'claude-opus-5-6', 0);
    raise exception 'FAIL: stranger could add AI usage';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.story_notes (owner_id, file_id, series_id) values (stranger, gen_random_uuid(), s_id);
    raise exception 'FAIL: stranger could add story notes';
  exception when insufficient_privilege then null;
  end;

  begin
    perform public.ai_reserve(owner, 'story_notes', 'Planted', null, 'claude-opus-5-6', false, 0);
    raise exception 'FAIL: stranger could reserve AI spend';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.media_readings (owner_id, file_id, what) values (stranger, gen_random_uuid(), 'shots');
    raise exception 'FAIL: stranger could add shots';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.script_readings (owner_id, file_id, series_id, parser, outline, reading)
    values (stranger, gen_random_uuid(), s_id, 1, '{}', '{}');
    raise exception 'FAIL: stranger could add a script reading';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.series (owner_id, title) values (stranger, 'Stranger series');
    raise exception 'FAIL: stranger could add a series of their own';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.series (owner_id, title) values (owner, 'Planted series');
    raise exception 'FAIL: stranger could add a series to the owner';
  exception when insufficient_privilege then null;
  end;

  update public.series set title = 'Changed' where id = s_id;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: stranger could change the owner''s series'; end if;

  delete from public.series where id = s_id;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: stranger could delete the owner''s series'; end if;

  begin
    insert into storage.objects (bucket_id, name, owner_id) values ('vault', stranger::text || '/x/planted.txt', stranger::text);
    raise exception 'FAIL: stranger could put a file in the vault';
  exception when insufficient_privilege then null;
  end;

  -- Signed-out visitors (anon) get nothing either.
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
  begin
    select count(*) into n from public.series;
    raise exception 'FAIL: signed-out visitor could read series';
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.script_readings;
    raise exception 'FAIL: signed-out visitor could read script readings';
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.media_readings;
    raise exception 'FAIL: signed-out visitor could read shots and beats';
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.ai_usage;
    raise exception 'FAIL: signed-out visitor could read AI usage';
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.story_notes;
    raise exception 'FAIL: signed-out visitor could read story notes';
  exception when insufficient_privilege then null;
  end;

  -- And the real owner does see their own series.
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', owner, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.series where id = s_id;
  if n <> 1 then raise exception 'FAIL: the owner cannot see their own series'; end if;

  raise exception 'ALL CHECKS PASSED';
end $$;
