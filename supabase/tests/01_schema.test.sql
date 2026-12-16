begin;
\ir _helpers.psql
select plan(55);

select has_table('public', t, format('table public.%s exists', t))
  from unnest(array['profiles', 'subscriptions', 'workspaces', 'workspace_members', 'workspace_invitations',
                    'programs', 'projects', 'folders', 'schedules', 'schedule_shares', 'tasks']) as t;

select is((select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity), 0, 'RLS is enabled on every public table');

select has_column('public', 'projects', c, format('projects.%s exists', c))
  from unnest(array['program_id', 'status', 'stage', 'sector', 'location_lat', 'location_lng']) as c;
select has_column('public', 'schedules', c, format('schedules.%s exists', c))
  from unnest(array['folder_id', 'copied_from_id', 'code', 'notes', 'is_current', 'baseline', 'update_number', 'archived_at', 'activity_count']) as c;
select has_column('public', 'schedules', c, format('schedules.%s exists', c))
  from unnest(array['source_format', 'source_file_size', 'source_file_sha256', 'source_project_code', 'parser_version', 'import_mapping', 'import_report']) as c;
select has_column('public', 'schedules', c, format('schedules.%s exists', c))
  from unnest(array['data_file_path', 'data_revision', 'calculation_mode', 'locked_by', 'locked_at', 'lock_expires_at']) as c;
select has_view('public', 'schedule_items', 'view schedule_items exists');

do $$
declare v_owner uuid := tests.create_profile('owner@test.dev'); v_ws uuid;
begin
  insert into public.workspaces (name, kind, created_by) values ('Crew', 'team', v_owner) returning id into v_ws;
  insert into public.projects (workspace_id, code, name, status_date, updated_at) values (v_ws, 'P1', 'Pier', '2026-10-12', '2026-01-01T00:00:00Z');
end $$;

select throws_ok($$ insert into public.workspace_members (workspace_id, user_id, role) values (tests.workspace_id('Crew'), tests.user_id('owner@test.dev'), 'member') $$,
  '23514', null, 'roles are owner, editor or viewer');
select throws_ok($$ insert into public.projects (workspace_id, code, name) values (tests.workspace_id('Crew'), 'p1', 'Copy') $$,
  '23505', null, 'project codes are unique per workspace, ignoring case');
select throws_ok($$ insert into public.workspace_invitations (workspace_id, email, role) values (tests.workspace_id('Crew'), 'Ann@test.dev', 'editor') $$,
  '23514', null, 'invitation emails are stored lowercased');
insert into public.workspace_invitations (workspace_id, email, role) values (tests.workspace_id('Crew'), 'ann@test.dev', 'editor');
select throws_ok($$ insert into public.workspace_invitations (workspace_id, email, role) values (tests.workspace_id('Crew'), 'ann@test.dev', 'viewer') $$,
  '23505', null, 'one pending invitation per workspace and email');
update public.workspace_invitations set revoked_at = now() where email = 'ann@test.dev';
select lives_ok($$ insert into public.workspace_invitations (workspace_id, email, role) values (tests.workspace_id('Crew'), 'ann@test.dev', 'viewer') $$,
  'a revoked invitation does not block a new one');

update public.projects set name = 'Pier 2' where code = 'P1';
select is((select updated_at from public.projects where code = 'P1'), now(), 'an update without updated_at sets it to now');
update public.projects set updated_at = '2026-02-02T00:00:00Z' where code = 'P1';
select is((select updated_at from public.projects where code = 'P1'), '2026-02-02T00:00:00Z'::timestamptz, 'an explicit updated_at is kept');
insert into public.schedules (project_id, name, source) values (tests.project_id('P1'), 'Baseline', 'blank');
select is((select status_date from public.schedules where name = 'Baseline' and project_id = tests.project_id('P1')), '2026-10-12'::date, 'a new schedule copies the project status date');
select is((select updated_at from public.projects where code = 'P1'), now(), 'a new schedule touches its project');

create function tests.refuses_ai(p_schema text, p_table text) returns boolean language sql stable as $$
  select exists (select 1 from pg_policies p
                 where p.schemaname = p_schema and p.tablename = p_table and p.policyname = 'no_ai_tokens'
                   and p.permissive = 'RESTRICTIVE' and p.cmd = 'ALL' and p.roles = '{public}'
                   and p.qual like '%is_ai_token%' and p.with_check like '%is_ai_token%') $$;
select is_empty($$
  select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity and not tests.refuses_ai('public', c.relname) $$,
  'every RLS table in public refuses AI tokens (R6)');
select ok(tests.refuses_ai('storage', 'objects'), 'storage.objects refuses AI tokens on every bucket (R6)');
select ok(to_regclass('realtime.messages') is null or tests.refuses_ai('realtime', 'messages'),
  'realtime.messages refuses AI tokens when it exists (call 10)');
select is_empty($$ select tablename from pg_publication_tables where pubname = 'supabase_realtime' $$,
  'no table is published to Realtime (call 10)');
select is_empty($$
  select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef and p.prosrc like '%auth.uid()%'
    and p.prosrc not like '%app.refuse_ai_token()%'
    and p.proname not in ('update_member_role', 'remove_member') -- they refuse through app.has_role (call 8)
  $$, 'every definer RPC that reads auth.uid() refuses AI tokens first (R6 layer 2, call 8)');

select * from finish();
rollback;
