begin;
\ir _helpers.psql
select plan(51);

select is_empty($$ select table_name from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public' $$,
  'anon has no privileges on public tables');
select table_privs_are('public', 'profiles', 'authenticated', array['SELECT'], 'profiles: select only at table level');
select column_privs_are('public', 'profiles', 'first_name', 'authenticated', array['SELECT', 'UPDATE'], 'profiles.first_name is editable');
select column_privs_are('public', 'profiles', 'email', 'authenticated', array['SELECT'], 'profiles.email is read-only');
select column_privs_are('public', 'workspaces', 'name', 'authenticated', array['SELECT', 'UPDATE'], 'workspaces.name is editable');
select column_privs_are('public', 'workspaces', 'kind', 'authenticated', array['SELECT'], 'workspaces.kind is read-only');
select table_privs_are('public', 'workspace_members', 'authenticated', array['SELECT'], 'memberships change only through functions');
select table_privs_are('public', 'workspace_invitations', 'authenticated', array['SELECT'], 'invitations change only through the Edge Function');
select table_privs_are('public', 'programs', 'authenticated', array['SELECT'], 'programs change only through RPCs');
select table_privs_are('public', 'folders', 'authenticated', array['SELECT'], 'folders change only through RPCs');
select table_privs_are('public', 'projects', 'authenticated', array['DELETE', 'INSERT', 'SELECT'], 'projects: select, insert, delete; columns for update');
select column_privs_are('public', 'projects', 'updated_at', 'authenticated', array['INSERT', 'SELECT'], 'projects.updated_at is never updated by users');
select column_privs_are('public', 'tasks', 'done', 'authenticated', array['SELECT', 'UPDATE'], 'tasks.done is editable');
select column_privs_are('public', 'tasks', 'title', 'authenticated', array['SELECT'], 'tasks.title is read-only');
select function_privs_are('app', 'my_workspace_ids', array['text'], 'authenticated', array['EXECUTE'], 'policies can call my_workspace_ids');
select function_privs_are('app', 'my_workspace_ids', array['text'], 'anon', array[]::text[], 'anon cannot');
select function_privs_are('app', 'has_role', array['uuid', 'text'], 'authenticated', array[]::text[], 'has_role is internal');

select table_privs_are('public', 'workspace_summaries', 'authenticated', array['SELECT'], 'views are readable by signed-in users');
select table_privs_are('public', 'workspace_summaries', 'anon', array[]::text[], 'anon cannot read the views');
select function_privs_are('public', 'create_team_workspace', array['text'], 'authenticated', array['EXECUTE'], 'signed-in users call the RPCs');
select function_privs_are('public', 'create_team_workspace', array['text'], 'anon', array[]::text[], 'anon cannot');
select function_privs_are('public', 'start_schedule_update', array['uuid', 'uuid', 'text', 'text', 'date', 'integer', 'boolean', 'text', 'text'], 'authenticated', array['EXECUTE'], 'signed-in users start a schedule update');
select column_privs_are('public', 'projects', c, 'authenticated', array['INSERT', 'SELECT', 'UPDATE'], format('projects.%s is set and edited', c))
  from unnest(array['program_id', 'status', 'stage', 'sector', 'location_lat', 'location_lng']) as c;
select table_privs_are('public', 'schedules', 'authenticated', array['DELETE', 'SELECT'], 'schedules: select and delete at table level; columns for insert and update');
select column_privs_are('public', 'schedules', 'code', 'authenticated', array['INSERT', 'SELECT', 'UPDATE'], 'schedules.code is set and edited');
select column_privs_are('public', 'schedules', 'is_current', 'authenticated', array['SELECT'], 'is_current changes only through set_current_schedule');
select column_privs_are('public', 'schedules', 'project_id', 'authenticated', array['INSERT', 'SELECT'], 'a schedule never moves to another project');
select column_privs_are('public', 'schedules', 'updated_at', 'authenticated', array['SELECT'], 'schedules.updated_at is never written by users');
select column_privs_are('public', 'schedules', c, 'authenticated', array['INSERT', 'SELECT'], format('schedules.%s is set on insert only', c))
  from unnest(array['folder_id', 'source_format', 'import_report', 'activity_count', 'data_file_path', 'calculation_mode']) as c;
select column_privs_are('public', 'schedules', c, 'authenticated', array['SELECT'], format('schedules.%s is never written directly by users', c))
  from unnest(array['copied_from_id', 'data_revision', 'locked_by']) as c;
select table_privs_are('public', 'schedule_items', 'authenticated', array['SELECT'], 'schedule_items is readable by signed-in users');
select table_privs_are('public', 'schedule_items', 'anon', array[]::text[], 'anon cannot read schedule_items');
select set_eq($$
  select n.nspname || '.' || p.proname || '(' || oidvectortypes(p.proargtypes) || ')'
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'app') and has_function_privilege('anon', p.oid, 'execute') $$,
  $$ values ('app.is_ai_token()'), ('app.refuse_ai_tokens()') $$,
  'anon can execute only the two boundary functions (call 9)');
select set_eq($$
  select n.nspname || '.' || p.proname || '(' || oidvectortypes(p.proargtypes) || ')'
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'app') and has_function_privilege('authenticated', p.oid, 'execute') $$,
  $$ values ('app.display_name(uuid)'), ('app.my_project_ids(text)'), ('app.my_workspace_ids(text)'),
            ('app.is_ai_token()'), ('app.refuse_ai_tokens()'),
            ('public.acquire_schedule_lock(uuid)'),
            ('public.copy_schedule(uuid, uuid, text, text, uuid, boolean, text, text)'),
            ('public.create_folder(uuid, uuid, text)'),
            ('public.create_program(uuid, text)'),
            ('public.create_team_workspace(text)'),
            ('public.delete_folder(uuid)'),
            ('public.delete_program(uuid)'),
            ('public.delete_project(uuid)'), ('public.delete_schedules(uuid[])'),
            ('public.force_release_schedule_lock(uuid)'),
            ('public.is_project_code_available(uuid, text)'),
            ('public.materialize_schedule_data(uuid, text, integer, text)'),
            ('public.move_schedules_to_folder(uuid[], uuid)'),
            ('public.release_schedule_lock(uuid)'), ('public.remove_member(uuid, uuid)'),
            ('public.rename_folder(uuid, text)'),
            ('public.rename_program(uuid, text)'),
            ('public.renew_schedule_lock(uuid)'),
            ('public.save_schedule_data(uuid, integer, text, integer, text, date)'),
            ('public.set_current_schedule(uuid)'), ('public.set_schedules_archived(uuid[], boolean)'),
            ('public.start_schedule_update(uuid, uuid, text, text, date, integer, boolean, text, text)'),
            ('public.update_member_role(uuid, uuid, text)'),
            ('public.update_schedule_details(uuid, text, text, date, text, text, integer)') $$,
  'signed-in users can execute exactly the twenty-four RPCs and five app helpers');
select ok(has_schema_privilege('anon', 'app', 'usage'), 'anon uses schema app for the pre-request');
select ok(has_schema_privilege('service_role', 'app', 'usage'), 'service_role uses schema app for the pre-request');
select function_privs_are('app', 'refuse_ai_tokens', array[]::text[], 'service_role', array['EXECUTE'], 'service_role runs the pre-request');
select function_privs_are('app', 'refuse_ai_token', array[]::text[], 'authenticated', array[]::text[], 'refuse_ai_token is internal');
select function_privs_are('app', 'refuse_ai_token', array[]::text[], 'anon', array[]::text[], 'refuse_ai_token is internal for anon too');

select * from finish();
rollback;
