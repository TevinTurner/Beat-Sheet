-- Proves a second signed-in account can see and change nothing.
-- Every table in the public schema is checked, read from the database itself, so tables added or
-- removed later are covered without changing this file.
-- Runs entirely inside one transaction that is rolled back, so it leaves no trace.
-- Run it with the Supabase SQL editor or the Supabase connector. It ends by raising
-- 'ALL CHECKS PASSED' (which also forces the rollback); any other error is a failure.

do $$
declare
  owner uuid := (select user_id from private.app_owner limit 1);
  stranger uuid := gen_random_uuid();
  s_id uuid;
  c_id uuid;
  t text;
  n int;
begin
  -- Every table has its row-level rules on, for its owner too, and every rule asks for the one owner.
  select string_agg(c.relname, ', ') into t from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
    and not (c.relrowsecurity and c.relforcerowsecurity);
  if t is not null then raise exception 'FAIL: row-level rules are off on %', t; end if;
  select string_agg(p.tablename || ' (' || p.policyname || ')', ', ') into t from pg_policies p
  where p.schemaname = 'public'
    and (coalesce(p.qual, 'is_owner()') not like '%is_owner()%'
      or coalesce(p.with_check, 'is_owner()') not like '%is_owner()%');
  if t is not null then raise exception 'FAIL: rules that don''t check for the owner: %', t; end if;

  -- Setup, as the database owner: a series and a cut for the real owner, and a stranger account.
  insert into auth.users (id, aud, role, email) values (stranger, 'authenticated', 'authenticated', 'stranger@example.invalid');
  insert into public.series (owner_id, title) values (owner, 'Owner series') returning id into s_id;
  insert into public.cuts (owner_id, series_id, title, mode, episode_ids)
  values (owner, s_id, 'Owner cut', 'teaser', array[gen_random_uuid()]) returning id into c_id;

  -- Become the stranger, signed in.
  perform set_config('request.jwt.claims', json_build_object('sub', stranger, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  for t in select tablename from pg_tables where schemaname = 'public' order by tablename loop
    execute format('select count(*) from public.%I', t) into n;
    if n <> 0 then raise exception 'FAIL: stranger can see % rows of %', n, t; end if;
  end loop;
  select count(*) into n from storage.objects where bucket_id = 'vault';
  if n <> 0 then raise exception 'FAIL: stranger can see vault objects'; end if;

  begin
    insert into public.ai_usage (owner_id, purpose, label, model, estimate_usd)
    values (stranger, 'shot_notes', 'Planted', 'claude-opus-5-6', 0);
    raise exception 'FAIL: stranger could add AI usage';
  exception when insufficient_privilege then null;
  end;

  begin
    perform public.ai_reserve(owner, 'shot_notes', 'Planted', null, 'claude-opus-5-6', false, 0);
    raise exception 'FAIL: stranger could reserve AI spend';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.media_readings (owner_id, file_id, what) values (stranger, gen_random_uuid(), 'shots');
    raise exception 'FAIL: stranger could add shots';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.shot_notes (owner_id, file_id) values (stranger, gen_random_uuid());
    raise exception 'FAIL: stranger could add shot notes';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.cuts (owner_id, series_id, title, mode, episode_ids)
    values (owner, s_id, 'Planted cut', 'teaser', array[gen_random_uuid()]);
    raise exception 'FAIL: stranger could add a cut to the owner';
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

  update public.cuts set title = 'Changed' where id = c_id;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: stranger could change the owner''s cut'; end if;

  delete from public.cuts where id = c_id;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: stranger could delete the owner''s cut'; end if;

  begin
    insert into storage.objects (bucket_id, name, owner_id) values ('vault', stranger::text || '/x/planted.txt', stranger::text);
    raise exception 'FAIL: stranger could put a file in the vault';
  exception when insufficient_privilege then null;
  end;

  -- Signed-out visitors (anon) get nothing either.
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
  for t in select tablename from pg_tables where schemaname = 'public' order by tablename loop
    begin
      execute format('select count(*) from public.%I', t) into n;
      raise exception 'FAIL: signed-out visitor could read %', t;
    exception when insufficient_privilege then null;
    end;
  end loop;

  -- And the real owner does see their own series and cut.
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', owner, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.series where id = s_id;
  if n <> 1 then raise exception 'FAIL: the owner cannot see their own series'; end if;
  select count(*) into n from public.cuts where id = c_id;
  if n <> 1 then raise exception 'FAIL: the owner cannot see their own cut'; end if;

  raise exception 'ALL CHECKS PASSED';
end $$;
