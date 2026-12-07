-- Release 1: start the next schedule update in one step (update cycle spec §4.6 R19–R21, D13).
-- One function copies the schedule as copy_schedule does and, in the same transaction, sets the
-- status date, the update number and, when asked, the current flag, so a failure never leaves a
-- half-made update. Earlier migrations are never edited.

-- 1. R21. Definer like copy_schedule: it writes is_current through set_current_schedule. The
-- checks below come first, in the spec's order; copy_schedule then checks the empty name, the
-- empty code and a duplicate code (23505), and the update number's unique index refuses a number
-- another schedule of the project holds (23505 on schedules_project_update_uq).
create function public.start_schedule_update(
  p_schedule_id uuid,
  p_new_schedule_id uuid,
  p_name text,
  p_code text,
  p_status_date date,
  p_update_number int,
  p_make_current boolean,
  p_source_file_path text,
  p_data_file_path text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_src public.schedules;
  v_id uuid;
begin
  -- Lock the project's schedules first, in the order set_current_schedule uses (schedules, then the
  -- project row through its trigger), so two starts or a start and a make-current in the same
  -- project wait for each other instead of deadlocking.
  perform 1
  from public.schedules s
  where s.project_id = (select x.project_id from public.schedules x where x.id = p_schedule_id)
    and s.project_id in (select app.my_project_ids('viewer'))
  for update;

  select s.* into v_src
  from public.schedules s
  where s.id = p_schedule_id
    and s.project_id in (select app.my_project_ids('viewer'))
  for update;
  if not found then
    raise exception using errcode = 'no_data_found', hint = 'app',
      message = 'Schedule not found';
  end if;
  if v_src.project_id not in (select app.my_project_ids('editor')) then
    raise exception using errcode = 'insufficient_privilege',
      message = 'Only editors and owners can start an update.';
  end if;
  if v_src.archived_at is not null then
    raise exception using errcode = 'check_violation', hint = 'app',
      message = 'Restore this schedule before starting an update.';
  end if;
  -- The schedules.name column allows 80 characters; copy_schedule's own limit is 120.
  if char_length(trim(coalesce(p_name, ''))) > 80 then
    raise exception using errcode = 'check_violation', hint = 'app',
      message = 'Use 80 characters or fewer.';
  end if;
  if p_status_date is null then
    raise exception using errcode = 'check_violation', hint = 'app',
      message = 'Enter the status date.';
  end if;
  if v_src.status_date is not null and p_status_date <= v_src.status_date then
    raise exception using errcode = 'check_violation', hint = 'app',
      message = 'Choose a status date after the one this update starts from.';
  end if;
  if p_update_number is null or p_update_number not between 1 and 999 then
    raise exception using errcode = 'check_violation', hint = 'app',
      message = 'Enter an update number from 1 to 999.';
  end if;

  -- The copy keeps the source's folder and has baseline 'none' (copy_schedule).
  v_id := public.copy_schedule(
    p_schedule_id, p_new_schedule_id, p_name, p_code, null, true,
    p_source_file_path, p_data_file_path
  );
  update public.schedules s
  set status_date = p_status_date,
      update_number = p_update_number
  where s.id = v_id;
  if coalesce(p_make_current, true) then
    perform public.set_current_schedule(v_id);
  end if;
  return v_id;
end
$$;

-- 2. Privileges: revoke PUBLIC execute, then grant explicitly.
revoke execute on function
  public.start_schedule_update(uuid, uuid, text, text, date, int, boolean, text, text)
from public, anon, authenticated;

grant execute on function
  public.start_schedule_update(uuid, uuid, text, text, date, int, boolean, text, text)
to authenticated;
