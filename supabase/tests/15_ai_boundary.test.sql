begin;
\ir _helpers.psql
select plan(68);

do $$
declare
  v_owner uuid := tests.create_user('boundary.owner@test.dev', true, '{"first_name":"Bo","last_name":"Owner"}');
  v_friend uuid := tests.create_user('boundary.friend@test.dev', true, '{"first_name":"Fi","last_name":"Friend"}');
  v_third uuid := tests.create_user('boundary.third@test.dev', true, '{"first_name":"Th","last_name":"Third"}');
  v_ws uuid := tests.team_workspace('Boundary crew', v_owner);
  v_project uuid := tests.add_project(v_ws, 'B1');
  v_schedule uuid;
begin
  insert into public.schedules (project_id, name, code, source) values (v_project, 'Boundary', 'BD-1', 'blank')
    returning id into v_schedule;
  insert into public.schedule_shares (schedule_id, shared_with, shared_by) values (v_schedule, v_friend, v_owner);
  insert into storage.objects (bucket_id, name, owner_id) values
    ('schedule-data', v_ws || '/' || v_project || '/' || v_schedule || '/a.json.gz', v_owner::text),
    ('schedule-imports', v_ws || '/' || v_project || '/orig.xer', v_owner::text),
    ('project-covers', v_ws || '/' || v_project || '/cover.png', v_owner::text);
end $$;

-- The SQLSTATE a statement raises, or null when it runs. For the schedule_shares insert below (D36).
create function tests.error_code(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlstate;
end $$;
grant execute on function tests.error_code(text) to authenticated;

-- The SQLSTATE, hint and message a statement raises, joined with '|', or null when it runs.
-- throws_ok reads no hint, so this pins the guard's whole error shape (hint 'app' marks app copy).
create function tests.error_parts(p_sql text) returns text language plpgsql as $$
declare
  v_state text;
  v_hint text;
  v_message text;
begin
  execute p_sql;
  return null;
exception when others then
  get stacked diagnostics v_state = returned_sqlstate, v_hint = pg_exception_hint, v_message = message_text;
  return v_state || '|' || coalesce(v_hint, '') || '|' || v_message;
end $$;
grant execute on function tests.error_parts(text) to authenticated;

-- Layer 1: the pre-request (it can't run through PostgREST here; S4 sends real requests). 9 assertions.
select ok(exists (select 1 from pg_db_role_setting s join pg_roles r on r.oid = s.setrole
                  where r.rolname = 'authenticator' and 'pgrst.db_pre_request=app.refuse_ai_tokens' = any (s.setconfig)),
  'authenticator runs app.refuse_ai_tokens before every request');
select tests.authenticate_as_ai(tests.user_id('boundary.owner@test.dev'));
select throws_ok($$ select app.refuse_ai_tokens() $$, 'PT403', 'AI connections can only use the MCP endpoint.',
  'the pre-request refuses AI claims with PT403');
select is(app.is_ai_token(), true, 'claims with a client_id are an AI token');
select tests.authenticate_as(tests.user_id('boundary.owner@test.dev'));
select lives_ok($$ select app.refuse_ai_tokens() $$, 'the pre-request lets first-party claims through');
select is(app.is_ai_token(), false, 'first-party claims are not an AI token');
select tests.authenticate_as_ai(tests.user_id('boundary.owner@test.dev'), '');
select is(app.is_ai_token(), false, 'an empty client_id is not an AI token');
select tests.authenticate_as_anon();
select lives_ok($$ select app.refuse_ai_tokens() $$, 'the pre-request lets anon through');
select tests.clear_authentication();
select is(app.is_ai_token(), false, 'an empty claims setting is not an AI token');
select set_config('role', 'service_role', true);
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select lives_ok($$ select app.refuse_ai_tokens() $$, 'the pre-request lets the service role through');
-- service_role can't use schema tests (_helpers.psql grants it to anon and authenticated only), so reset inline;
-- the session user is postgres, so it may set the role back.
select set_config('role', 'postgres', true);
select set_config('request.jwt.claims', '', true);

-- Layer 2: helpers. 3 assertions.
select tests.authenticate_as_ai(tests.user_id('boundary.owner@test.dev'));
select is_empty($$ select app.my_workspace_ids() $$, 'my_workspace_ids returns nothing for AI claims');
select is_empty($$ select app.my_project_ids() $$, 'my_project_ids returns nothing for AI claims');
select tests.clear_authentication();
select set_config('request.jwt.claims', json_build_object('sub', tests.user_id('boundary.owner@test.dev'),
  'role', 'authenticated', 'client_id', 'c-1', 'session_id', gen_random_uuid())::text, true);
select is(app.has_role(tests.workspace_id('Boundary crew'), 'owner'), false, 'has_role is false for AI claims');
select tests.clear_authentication();

-- Layer 2: every RLS table, read. First-party sees the rows; the same user's AI token sees none. 17 assertions.
select tests.authenticate_as(tests.user_id('boundary.owner@test.dev'));
select isnt_empty(format('select 1 from public.%I', t), format('first-party reads public.%s', t))
  from unnest(array['profiles', 'workspaces', 'workspace_members', 'projects', 'schedules', 'schedule_shares']) as t;
select tests.authenticate_as_ai(tests.user_id('boundary.owner@test.dev'));
select is_empty(format('select 1 from public.%I', t), format('AI claims read nothing from public.%s', t))
  from unnest(array['profiles', 'subscriptions', 'workspaces', 'workspace_members', 'workspace_invitations',
                    'programs', 'projects', 'folders', 'schedules', 'schedule_shares', 'tasks']) as t;

-- Writes, on every table with a write policy (the first-party pairs follow below). 10 assertions.
-- The schedules insert may fail in the prepare_new_schedule trigger before RLS: still 42501, so no message is pinned.
select throws_ok(format($$ insert into public.projects (workspace_id, code, name) values (%L, 'AI', 'AI') $$,
  tests.workspace_id('Boundary crew')), '42501', null, 'AI claims insert no project');
select throws_ok(format($$ insert into public.schedules (project_id, name, code, source) values (%L, 'AI', 'AI-1', 'blank') $$,
  tests.project_id('B1')), '42501', null, 'AI claims insert no schedule');
-- D36: P2's shares_insert reads schedules, whose select policy reads schedule_shares, so Postgres stops every
-- signed-in insert here with 42P17 (infinite recursion) before no_ai_tokens runs. Either refusal writes nothing;
-- 01_schema pins the policy itself.
select matches(coalesce(tests.error_code(format(
    $$ insert into public.schedule_shares (schedule_id, shared_with, shared_by) values (%L, %L, %L) $$,
    tests.schedule_id('Boundary'), tests.user_id('boundary.third@test.dev'), tests.user_id('boundary.owner@test.dev'))),
  'no error'), '^(42501|42P17)$', 'AI claims share nothing');
select is_empty(format($$ update public.profiles set first_name = 'AI' where id = %L returning id $$,
  tests.user_id('boundary.owner@test.dev')), 'AI claims update no profile');
select is_empty(format($$ update public.workspaces set name = 'Renamed' where id = %L returning id $$,
  tests.workspace_id('Boundary crew')), 'AI claims update no workspace');
select is_empty(format($$ update public.projects set name = 'Renamed' where id = %L returning id $$,
  tests.project_id('B1')), 'AI claims update no project');
select is_empty(format($$ update public.schedules set name = 'Renamed' where id = %L returning id $$,
  tests.schedule_id('Boundary')), 'AI claims update no schedule');
select is_empty(format($$ delete from public.projects where id = %L returning id $$,
  tests.project_id('B1')), 'AI claims delete no project');
select is_empty(format($$ delete from public.schedules where id = %L returning id $$,
  tests.schedule_id('Boundary')), 'AI claims delete no schedule');
select is_empty(format($$ delete from public.schedule_shares where schedule_id = %L returning id $$,
  tests.schedule_id('Boundary')), 'AI claims delete no share');

-- storage.objects, every bucket: select, insert, update and delete (S3). 12 assertions.
-- No bucket has an UPDATE policy, so the update rows pin only that nothing changes; the registry pins the policy.
select is((select count(*)::int from storage.objects where bucket_id = b), 0, format('AI claims list nothing in %s', b))
  from unnest(array['schedule-data', 'schedule-imports', 'project-covers']) as b;
select throws_ok(format($$ insert into storage.objects (bucket_id, name, owner_id) values (%L, %L, 'x') $$,
  b, tests.workspace_id('Boundary crew') || '/' || tests.project_id('B1') || '/ai.bin'), '42501', null,
  format('AI claims upload nothing to %s', b))
  from unnest(array['schedule-data', 'schedule-imports', 'project-covers']) as b;
select is_empty(format($$ update storage.objects set metadata = '{}' where bucket_id = %L returning id $$, b),
  format('AI claims change no object in %s', b))
  from unnest(array['schedule-data', 'schedule-imports', 'project-covers']) as b;
select set_config('storage.allow_delete_query', 'true', true);
select is_empty(format($$ delete from storage.objects where bucket_id = %L returning id $$, b),
  format('AI claims delete no object in %s', b))
  from unnest(array['schedule-data', 'schedule-imports', 'project-covers']) as b;

-- The same user first-party: the objects are still there, and the same writes work. 5 assertions.
select tests.authenticate_as(tests.user_id('boundary.owner@test.dev'));
select is((select count(*)::int from storage.objects where bucket_id = b), 1, format('first-party lists %s', b))
  from unnest(array['schedule-data', 'schedule-imports', 'project-covers']) as b;
select isnt_empty(format($$ update public.profiles set first_name = 'Bo' where id = %L returning id $$,
  tests.user_id('boundary.owner@test.dev')), 'first-party updates its profile');
select isnt_empty(format($$ update public.workspaces set name = 'Boundary crew' where id = %L returning id $$,
  tests.workspace_id('Boundary crew')), 'first-party updates its workspace');

-- Definer RPCs (call 8): each raises 42501 under AI claims. 12 assertions.
select tests.authenticate_as_ai(tests.user_id('boundary.owner@test.dev'));
select throws_ok($$ select public.create_team_workspace('AI crew') $$, '42501', null, 'create_team_workspace refuses AI claims');
select is(tests.error_parts($$ select public.create_team_workspace('AI crew') $$),
  '42501|app|AI connections can only use the MCP endpoint.',
  'the guard refuses with 42501, hint app and the boundary message');
select throws_ok(format($$ select public.%s $$, call), '42501', null, format('%s refuses AI claims', split_part(call, '(', 1)))
  from unnest(array[
    format('acquire_schedule_lock(%L)', tests.schedule_id('Boundary')),
    format('release_schedule_lock(%L)', tests.schedule_id('Boundary')),
    format('force_release_schedule_lock(%L)', tests.schedule_id('Boundary')),
    format('renew_schedule_lock(%L)', tests.schedule_id('Boundary')),
    format('materialize_schedule_data(%L, %L, 0, %L)', tests.schedule_id('Boundary'), 'x', 'calculated'),
    format('save_schedule_data(%L, 0, %L, 0, %L, null)', tests.schedule_id('Boundary'), 'x', 'calculated'),
    format('update_member_role(%L, %L, %L)', tests.workspace_id('Boundary crew'), tests.user_id('boundary.friend@test.dev'), 'editor'),
    format('remove_member(%L, %L)', tests.workspace_id('Boundary crew'), tests.user_id('boundary.friend@test.dev'))
  ]) as call;
select throws_ok(format($$ select public.set_schedules_archived(array[%L]::uuid[], true) $$, tests.schedule_id('Boundary')),
  null, null, 'set_schedules_archived changes nothing under AI claims');
select tests.clear_authentication();
select is((select archived_at from public.schedules where name = 'Boundary'), null, 'the schedule stayed unarchived');

select tests.clear_authentication();
select * from finish();
rollback;
