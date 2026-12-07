begin;
\ir _helpers.psql
select plan(11);

-- Release 1 R19–R21, D13: start_schedule_update copies a schedule and, in the same transaction,
-- sets the status date, the update number and the current flag. Blank schedules with null file
-- paths keep the storage side out of these tests.
do $$
declare
  v_olive uuid := tests.create_user('olive@test.dev', true, '{"first_name":"Olive","last_name":"Owner"}');
  v_ed uuid := tests.create_user('ed@test.dev', true, '{"first_name":"Ed","last_name":"Editor"}');
  v_vi uuid := tests.create_user('vi@test.dev', true, '{"first_name":"Vi","last_name":"Viewer"}');
  v_crew uuid := tests.team_workspace('Crew', v_olive);
  v_p1 uuid;
begin
  perform tests.add_member(v_crew, v_ed, 'editor');
  perform tests.add_member(v_crew, v_vi, 'viewer');
  v_p1 := tests.add_project(v_crew, 'P1');

  -- 'R1 update 1' is the project's first schedule, so it is the current one.
  insert into public.schedules (project_id, name, code, source, status_date, update_number) values
    (v_p1, 'R1 update 1', 'UP-01', 'blank', '2026-11-01', 1);
  insert into public.schedules (project_id, name, code, source, status_date, archived_at) values
    (v_p1, 'R1 old draft', 'DR-01', 'blank', '2026-10-01', now());
end $$;

-- 1. The function exists with its signature.
select has_function('public', 'start_schedule_update',
  ARRAY['uuid','uuid','text','text','date','integer','boolean','text','text'],
  'start_schedule_update(uuid, uuid, text, text, date, integer, boolean, text, text) exists');

-- 2-5. R21: an editor starts the next update in one step.
select tests.authenticate_as(tests.user_id('ed@test.dev'));
select lives_ok(
  $$ select public.start_schedule_update(tests.schedule_id('R1 update 1'), gen_random_uuid(),
       'R1 update 2', 'UP-02', '2026-11-08', 2, true, null, null) $$,
  'R21: an editor starts an update from the current schedule');
select results_eq(
  $$ select status_date, update_number from public.schedules where name = 'R1 update 2' $$,
  $$ values ('2026-11-08'::date, 2) $$,
  'R21: the new schedule has the new status date and update number');
select ok(
  (select is_current from public.schedules where name = 'R1 update 2'),
  'R21: the new schedule is the current one');
select ok(
  not (select is_current from public.schedules where name = 'R1 update 1'),
  'R21: the source is no longer current');

-- 6. Viewers can't start an update.
select tests.authenticate_as(tests.user_id('vi@test.dev'));
select throws_ok(
  $$ select public.start_schedule_update(tests.schedule_id('R1 update 2'), gen_random_uuid(),
       'R1 update 3', 'UP-03', '2026-11-15', 3, true, null, null) $$,
  '42501', 'Only editors and owners can start an update.',
  'R19: a viewer is refused');

-- 7-10. The checks and the update number's unique index.
select tests.authenticate_as(tests.user_id('ed@test.dev'));
select throws_ok(
  $$ select public.start_schedule_update(tests.schedule_id('R1 update 2'), gen_random_uuid(),
       'R1 update 3', 'UP-03', '2026-11-08', 3, true, null, null) $$,
  '23514', 'Choose a status date after the one this update starts from.',
  'R20: the source''s own status date is refused');
select throws_ok(
  $$ select public.start_schedule_update(tests.schedule_id('R1 old draft'), gen_random_uuid(),
       'R1 update 3', 'UP-03', '2026-11-15', 3, true, null, null) $$,
  '23514', 'Restore this schedule before starting an update.',
  'R19: an archived source is refused');
select throws_ok(
  $$ select public.start_schedule_update(tests.schedule_id('R1 update 2'), gen_random_uuid(),
       repeat('x', 81), 'UP-03', '2026-11-15', 3, true, null, null) $$,
  '23514', 'Use 80 characters or fewer.',
  'R20: an 81-character name is refused');
select throws_ok(
  $$ select public.start_schedule_update(tests.schedule_id('R1 update 2'), gen_random_uuid(),
       'R1 update 3', 'UP-03', '2026-11-15', 1, true, null, null) $$,
  '23505', null,
  'R20: an update number another schedule of the project holds is refused');

-- 11. With p_make_current false, the source stays current.
select public.start_schedule_update(tests.schedule_id('R1 update 2'), gen_random_uuid(),
  'R1 update 3', 'UP-03', '2026-11-15', 3, false, null, null);
select results_eq(
  $$ select name, is_current from public.schedules where name in ('R1 update 2', 'R1 update 3') order by name $$,
  $$ values ('R1 update 2'::text, true), ('R1 update 3', false) $$,
  'R21: without make-current, the source stays current');

select tests.clear_authentication();
select * from finish();
rollback;
