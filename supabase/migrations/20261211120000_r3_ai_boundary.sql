-- Release 3: AI tokens work only at the MCP endpoint (AI connection spec §4.2 R6 layers 1 and 2,
-- §2.2 S3, §5.1, D23, D25, D33; plan calls 8, 9, 10 and 27). An AI token is a JWT whose claims carry
-- a non-empty client_id (Supabase Auth's OAuth 2.1 server). It is refused in two database layers:
-- 1. PostgREST runs app.refuse_ai_tokens() before every request (pgrst.db_pre_request), which
--    raises PT403, so REST and RPC answer 403. (GraphQL never gets this far: graphql_public
--    isn't exposed, D33.)
-- 2. The database itself, for the paths that skip the pre-request (Storage, Realtime, and any
--    future caller): a restrictive no_ai_tokens policy on every RLS table in public, on
--    storage.objects and on realtime.messages; the role helpers return nothing; and the
--    security definer RPCs that check auth.uid() directly call app.refuse_ai_token() first.
-- The policies are written to public (call 27) so they cover whatever role a token carries.
-- Earlier migrations are never edited.

-- 1. The boundary functions. Invoker: they read only the request's own claims.
create function app.is_ai_token() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'client_id', '') <> ''
$$;

-- The PostgREST pre-request (layer 1). PT403 makes PostgREST answer HTTP 403 with this message.
create function app.refuse_ai_tokens() returns void
language plpgsql stable set search_path = '' as $$
begin
  if app.is_ai_token() then
    raise sqlstate 'PT403' using message = 'AI connections can only use the MCP endpoint.';
  end if;
end
$$;

-- The guard for security definer RPCs (layer 2). Internal: no API role may call it directly.
create function app.refuse_ai_token() returns void
language plpgsql stable set search_path = '' as $$
begin
  if app.is_ai_token() then
    raise exception using errcode = 'insufficient_privilege', hint = 'app',
      message = 'AI connections can only use the MCP endpoint.';
  end if;
end
$$;

-- 2. Restrictive policies (R6 layer 2): every command, every role. A row is visible or writable
-- only when a permissive policy allows it and the request isn't an AI token.
create policy no_ai_tokens on public.profiles as restrictive for all to public
  using (not (select app.is_ai_token())) with check (not (select app.is_ai_token()));
create policy no_ai_tokens on public.subscriptions as restrictive for all to public
  using (not (select app.is_ai_token())) with check (not (select app.is_ai_token()));
create policy no_ai_tokens on public.workspaces as restrictive for all to public
  using (not (select app.is_ai_token())) with check (not (select app.is_ai_token()));
create policy no_ai_tokens on public.workspace_members as restrictive for all to public
  using (not (select app.is_ai_token())) with check (not (select app.is_ai_token()));
create policy no_ai_tokens on public.workspace_invitations as restrictive for all to public
  using (not (select app.is_ai_token())) with check (not (select app.is_ai_token()));
create policy no_ai_tokens on public.programs as restrictive for all to public
  using (not (select app.is_ai_token())) with check (not (select app.is_ai_token()));
create policy no_ai_tokens on public.projects as restrictive for all to public
  using (not (select app.is_ai_token())) with check (not (select app.is_ai_token()));
create policy no_ai_tokens on public.folders as restrictive for all to public
  using (not (select app.is_ai_token())) with check (not (select app.is_ai_token()));
create policy no_ai_tokens on public.schedules as restrictive for all to public
  using (not (select app.is_ai_token())) with check (not (select app.is_ai_token()));
create policy no_ai_tokens on public.schedule_shares as restrictive for all to public
  using (not (select app.is_ai_token())) with check (not (select app.is_ai_token()));
create policy no_ai_tokens on public.tasks as restrictive for all to public
  using (not (select app.is_ai_token())) with check (not (select app.is_ai_token()));

-- Storage skips the pre-request. One policy covers every bucket, signed URLs, image transforms,
-- TUS and the S3 protocol, and any bucket added later.
create policy no_ai_tokens on storage.objects as restrictive for all to public
  using (not (select app.is_ai_token())) with check (not (select app.is_ai_token()));

-- Realtime skips the pre-request too. No table is published today (01_schema pins it), and
-- realtime.messages carries the same policy for private channels (call 10).
do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'create policy no_ai_tokens on realtime.messages as restrictive for all to public '
      'using (not (select app.is_ai_token())) with check (not (select app.is_ai_token()))';
  end if;
end
$$;

-- 3. The role helpers return nothing for AI tokens, so every policy and RPC built on them refuses
-- even where the restrictive policy doesn't reach (definer functions bypass RLS).
create or replace function app.my_workspace_ids(p_min_role text default 'viewer') returns setof uuid
language sql stable security definer set search_path = '' as $$
  select m.workspace_id
  from public.workspace_members m
  where m.user_id = (select auth.uid())
    and app.role_rank(m.role) >= app.role_rank(p_min_role)
    and not app.is_ai_token()
$$;

create or replace function app.my_project_ids(p_min_role text default 'viewer') returns setof uuid
language sql stable security definer set search_path = '' as $$
  select p.id
  from public.projects p
  where p.workspace_id in (select app.my_workspace_ids(p_min_role))
    and not app.is_ai_token()
$$;

create or replace function app.has_role(p_workspace_id uuid, p_min_role text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.workspace_members m
    where m.workspace_id = p_workspace_id
      and m.user_id = (select auth.uid())
      and app.role_rank(m.role) >= app.role_rank(p_min_role)
      and not app.is_ai_token()
  )
$$;

-- 4. Guards (call 8): the definer RPCs that check auth.uid() directly, or reach a schedule through
-- a share keyed on it, refuse AI tokens first. The bodies are otherwise unchanged:
-- create_team_workspace from 20261025221814_views_and_rpc.sql; acquire_schedule_lock,
-- release_schedule_lock, force_release_schedule_lock and materialize_schedule_data from
-- 20261121121500_p4_core_schedule_data.sql; renew_schedule_lock and save_schedule_data from
-- 20261126230453_p4_fixes.sql. update_member_role and remove_member refuse through app.has_role.

-- Creates a team workspace owned by the caller and returns its summary.
create or replace function public.create_team_workspace(p_name text) returns public.workspace_summaries
language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := (select auth.uid());
  v_name text := trim(coalesce(p_name, ''));
  v_workspace_id uuid;
  v_summary public.workspace_summaries;
begin
  perform app.refuse_ai_token();
  if v_user_id is null then
    raise exception using errcode = 'insufficient_privilege', message = 'Sign in to create a workspace.';
  end if;
  if char_length(v_name) not between 2 and 40 then
    raise exception using errcode = 'check_violation', hint = 'app', message = 'Use 2–40 characters';
  end if;

  insert into public.workspaces (name, kind, created_by)
  values (v_name, 'team', v_user_id)
  returning id into v_workspace_id;
  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_workspace_id, v_user_id, 'owner');

  select * into v_summary from public.workspace_summaries ws where ws.id = v_workspace_id;
  return v_summary;
end
$$;

create or replace function public.acquire_schedule_lock(p_schedule_id uuid)
returns table (user_id uuid, user_name text, locked_at timestamptz, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_caller uuid := (select auth.uid());
  v_project_id uuid;
  v_archived_at timestamptz;
  v_locked_by uuid;
  v_lock_expires_at timestamptz;
  v_now timestamptz := now();
  v_expires timestamptz := v_now + interval '15 minutes';
begin
  perform app.refuse_ai_token();
  select s.project_id, s.archived_at, s.locked_by, s.lock_expires_at
  into v_project_id, v_archived_at, v_locked_by, v_lock_expires_at
  from public.schedules s
  where s.id = p_schedule_id
    and (
      s.project_id in (select app.my_project_ids('viewer'))
      or exists (
        select 1 from public.schedule_shares sh
        where sh.schedule_id = s.id and sh.shared_with = v_caller
      )
    )
  for update;
  if not found then
    raise exception using errcode = 'no_data_found', hint = 'app', message = 'Schedule not found';
  end if;
  if v_project_id not in (select app.my_project_ids('editor')) then
    raise exception using errcode = 'insufficient_privilege',
      message = 'Only editors and owners can edit schedules.';
  end if;
  if v_archived_at is not null then
    raise exception using errcode = 'check_violation', hint = 'app',
      message = 'Restore this schedule before editing it.';
  end if;
  if v_locked_by is not null and v_locked_by <> v_caller and v_lock_expires_at > v_now then
    raise exception using errcode = 'serialization_failure', hint = 'app',
      message = 'This schedule is being edited by ' || app.display_name(v_locked_by) || '.';
  end if;

  update public.schedules s
  set locked_by = v_caller,
      locked_at = v_now,
      lock_expires_at = v_expires
  where s.id = p_schedule_id;

  return query select v_caller, app.display_name(v_caller), v_now, v_expires;
end
$$;

create or replace function public.renew_schedule_lock(p_schedule_id uuid)
returns table (user_id uuid, user_name text, locked_at timestamptz, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_caller uuid := (select auth.uid());
  v_project_id uuid;
  v_locked_by uuid;
  v_locked_at timestamptz;
  v_lock_expires_at timestamptz;
  v_now timestamptz := now();
  v_expires timestamptz := v_now + interval '15 minutes';
begin
  perform app.refuse_ai_token();
  select s.project_id, s.locked_by, s.locked_at, s.lock_expires_at
  into v_project_id, v_locked_by, v_locked_at, v_lock_expires_at
  from public.schedules s
  where s.id = p_schedule_id
    and (
      s.project_id in (select app.my_project_ids('viewer'))
      or exists (
        select 1 from public.schedule_shares sh
        where sh.schedule_id = s.id and sh.shared_with = v_caller
      )
    )
  for update;
  if not found then
    raise exception using errcode = 'no_data_found', hint = 'app', message = 'Schedule not found';
  end if;
  if v_project_id not in (select app.my_project_ids('editor')) then
    raise exception using errcode = 'insufficient_privilege',
      message = 'Only editors and owners can edit schedules.';
  end if;
  if v_locked_by is distinct from v_caller or v_lock_expires_at is null or v_lock_expires_at <= v_now then
    raise exception using errcode = 'serialization_failure', hint = 'app',
      message = 'Your edit lock expired. Download your changes or reload the schedule.';
  end if;

  update public.schedules s
  set lock_expires_at = v_expires
  where s.id = p_schedule_id;

  return query select v_caller, app.display_name(v_caller), v_locked_at, v_expires;
end
$$;

create or replace function public.release_schedule_lock(p_schedule_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_caller uuid := (select auth.uid());
  v_project_id uuid;
begin
  perform app.refuse_ai_token();
  select s.project_id into v_project_id
  from public.schedules s
  where s.id = p_schedule_id
    and (
      s.project_id in (select app.my_project_ids('viewer'))
      or exists (
        select 1 from public.schedule_shares sh
        where sh.schedule_id = s.id and sh.shared_with = v_caller
      )
    )
  for update;
  if not found then
    raise exception using errcode = 'no_data_found', hint = 'app', message = 'Schedule not found';
  end if;
  if v_project_id not in (select app.my_project_ids('editor')) then
    raise exception using errcode = 'insufficient_privilege',
      message = 'Only editors and owners can edit schedules.';
  end if;

  update public.schedules s
  set locked_by = null, locked_at = null, lock_expires_at = null
  where s.id = p_schedule_id and s.locked_by = v_caller;
end
$$;

create or replace function public.force_release_schedule_lock(p_schedule_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_caller uuid := (select auth.uid());
  v_project_id uuid;
begin
  perform app.refuse_ai_token();
  select s.project_id into v_project_id
  from public.schedules s
  where s.id = p_schedule_id
    and (
      s.project_id in (select app.my_project_ids('viewer'))
      or exists (
        select 1 from public.schedule_shares sh
        where sh.schedule_id = s.id and sh.shared_with = v_caller
      )
    )
  for update;
  if not found then
    raise exception using errcode = 'no_data_found', hint = 'app', message = 'Schedule not found';
  end if;
  if v_project_id not in (select app.my_project_ids('owner')) then
    raise exception using errcode = 'insufficient_privilege',
      message = 'Only workspace owners can unlock another user''s schedule.';
  end if;

  update public.schedules s
  set locked_by = null, locked_at = null, lock_expires_at = null
  where s.id = p_schedule_id;
end
$$;

create or replace function public.materialize_schedule_data(
  p_schedule_id uuid,
  p_data_file_path text,
  p_activity_count int,
  p_calculation_mode text
) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_caller uuid := (select auth.uid());
  v_project_id uuid;
  v_workspace_id uuid;
  v_existing_path text;
  v_existing_rev int;
begin
  perform app.refuse_ai_token();
  select s.project_id, p.workspace_id, s.data_file_path, s.data_revision
  into v_project_id, v_workspace_id, v_existing_path, v_existing_rev
  from public.schedules s
  join public.projects p on p.id = s.project_id
  where s.id = p_schedule_id
    and (
      s.project_id in (select app.my_project_ids('viewer'))
      or exists (
        select 1 from public.schedule_shares sh
        where sh.schedule_id = s.id and sh.shared_with = v_caller
      )
    )
  for update of s;
  if not found then
    raise exception using errcode = 'no_data_found', hint = 'app', message = 'Schedule not found';
  end if;
  if v_project_id not in (select app.my_project_ids('editor')) then
    raise exception using errcode = 'insufficient_privilege',
      message = 'Only editors and owners can prepare schedule data.';
  end if;
  if p_data_file_path is null
     or p_data_file_path !~ (
       '^' || v_workspace_id || '/' || v_project_id || '/' || p_schedule_id
       || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.json\.gz$'
     ) then
    raise exception using errcode = 'check_violation',
      message = 'The stored schedule data path doesn''t match the schedule.';
  end if;
  if v_existing_path is not null then
    return v_existing_rev;
  end if;

  -- None of these columns are in schedules_set_updated_at, so updated_at stays unchanged (R7).
  update public.schedules s
  set data_file_path = p_data_file_path,
      data_revision = 1,
      activity_count = p_activity_count,
      calculation_mode = p_calculation_mode
  where s.id = p_schedule_id;

  return 1;
end
$$;

create or replace function public.save_schedule_data(
  p_schedule_id uuid,
  p_expected_revision int,
  p_data_file_path text,
  p_activity_count int,
  p_calculation_mode text,
  p_status_date date
) returns table (data_revision int, previous_data_file_path text)
language plpgsql security definer set search_path = '' as $$
declare
  v_caller uuid := (select auth.uid());
  v_project_id uuid;
  v_workspace_id uuid;
  v_archived_at timestamptz;
  v_locked_by uuid;
  v_lock_expires_at timestamptz;
  v_prev_path text;
  v_current_rev int;
  v_next_rev int;
begin
  perform app.refuse_ai_token();
  select s.project_id, p.workspace_id, s.archived_at, s.locked_by, s.lock_expires_at,
         s.data_file_path, s.data_revision
  into v_project_id, v_workspace_id, v_archived_at, v_locked_by, v_lock_expires_at,
       v_prev_path, v_current_rev
  from public.schedules s
  join public.projects p on p.id = s.project_id
  where s.id = p_schedule_id
    and (
      s.project_id in (select app.my_project_ids('viewer'))
      or exists (
        select 1 from public.schedule_shares sh
        where sh.schedule_id = s.id and sh.shared_with = v_caller
      )
    )
  for update of s;
  if not found then
    raise exception using errcode = 'no_data_found', hint = 'app', message = 'Schedule not found';
  end if;
  if v_project_id not in (select app.my_project_ids('editor')) then
    raise exception using errcode = 'insufficient_privilege',
      message = 'Only editors and owners can save schedules.';
  end if;
  if v_archived_at is not null then
    raise exception using errcode = 'check_violation', hint = 'app',
      message = 'Restore this schedule before editing it.';
  end if;
  if v_locked_by is distinct from v_caller or v_lock_expires_at is null or v_lock_expires_at <= now() then
    raise exception using errcode = 'serialization_failure', hint = 'app',
      message = 'Your edit lock expired. Download your changes or reload the schedule.';
  end if;
  if v_current_rev is distinct from p_expected_revision then
    raise exception using errcode = 'serialization_failure', hint = 'app',
      message = 'This schedule was changed elsewhere. Reload and try again.';
  end if;
  if p_data_file_path is null
     or p_data_file_path !~ (
       '^' || v_workspace_id || '/' || v_project_id || '/' || p_schedule_id
       || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.json\.gz$'
     ) then
    raise exception using errcode = 'check_violation',
      message = 'The stored schedule data path doesn''t match the schedule.';
  end if;

  v_next_rev := v_current_rev + 1;
  update public.schedules s
  set data_file_path = p_data_file_path,
      data_revision = v_next_rev,
      activity_count = p_activity_count,
      calculation_mode = p_calculation_mode,
      status_date = p_status_date,
      updated_at = now()
  where s.id = p_schedule_id;

  return query select v_next_rev, v_prev_path;
end
$$;

-- 5. Privileges: revoke PUBLIC execute on every created or replaced function, then grant explicitly.
-- PostgREST runs the pre-request as the request's role, so anon, authenticated and service_role
-- need schema app and both boundary functions; without them every API call would fail (call 9).
-- app.refuse_ai_token() and app.has_role() get no API grant.
grant usage on schema app to anon, service_role;

revoke execute on function app.is_ai_token(), app.refuse_ai_tokens(), app.refuse_ai_token() from public, anon, authenticated;
grant execute on function app.is_ai_token(), app.refuse_ai_tokens() to anon, authenticated, service_role;

revoke execute on function
  app.my_workspace_ids(text),
  app.my_project_ids(text),
  app.has_role(uuid, text),
  public.create_team_workspace(text),
  public.acquire_schedule_lock(uuid),
  public.renew_schedule_lock(uuid),
  public.release_schedule_lock(uuid),
  public.force_release_schedule_lock(uuid),
  public.materialize_schedule_data(uuid, text, int, text),
  public.save_schedule_data(uuid, int, text, int, text, date)
from public, anon, authenticated;

grant execute on function
  app.my_workspace_ids(text),
  app.my_project_ids(text),
  public.create_team_workspace(text),
  public.acquire_schedule_lock(uuid),
  public.renew_schedule_lock(uuid),
  public.release_schedule_lock(uuid),
  public.force_release_schedule_lock(uuid),
  public.materialize_schedule_data(uuid, text, int, text),
  public.save_schedule_data(uuid, int, text, int, text, date)
to authenticated;

-- 6. Layer 1: PostgREST calls the pre-request before every Data API request, then reloads its
-- in-database configuration.
alter role authenticator set pgrst.db_pre_request = 'app.refuse_ai_tokens';

notify pgrst, 'reload config';
