-- Spec 007 part A: cook verification, assignments, one-day cook changes and cook management (AC-ADM-01..21).
-- Never edit applied migrations; this one is new. The rules mirror lib/admin/*.ts, and the database enforces the hard ones
-- (only an approved cook can hold a home, steps go forward one at a time) so a modified app cannot skip them.

-- ---------- permission table: five new actions, same matrix as lib/auth/permissions.ts ----------
create or replace function mymeal.can(p_action text) returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select coalesce((
    select
      case when u.role = 'dietitian' then 'dietitian' when u.role = 'admin' then u.admin_role end
        = any (
          case p_action
            when 'manage_team' then array['super_admin']
            when 'assign_cooks' then array['super_admin', 'operations']
            when 'manage_cooks' then array['super_admin', 'operations']
            when 'view_customers' then array['super_admin', 'operations', 'support']
            when 'read_health' then array['super_admin', 'ai_quality', 'dietitian']
            when 'whatsapp' then array['super_admin', 'operations', 'support']
            when 'payments' then array['super_admin', 'operations', 'support']
            when 'ai_config' then array['super_admin']
            when 'ai_monitoring' then array['super_admin', 'ai_quality']
            when 'review_cooks' then array['super_admin', 'operations']
            when 'manage_complaints' then array['super_admin', 'operations', 'support']
            when 'view_safety_log' then array['super_admin', 'ai_quality']
            when 'view_audit_log' then array['super_admin']
            when 'reveal_health' then array['super_admin', 'operations']
            else array[]::text[]
          end)
    from mymeal.users u where u.id = auth.uid() and u.active
  ), false)
$$;

create function mymeal.india_today() returns date
language sql stable set search_path = pg_catalog, pg_temp as $$
  select (now() at time zone 'Asia/Kolkata')::date
$$;

-- ---------- columns ----------
alter table mymeal.cook_profiles
  add column background_recorded boolean not null default false,
  add column suspended boolean not null default false,
  add column removed_at timestamptz,
  add column photo text,
  add column special_dishes text[] not null default '{}';

alter table mymeal.assignments
  add column end_date date,
  add column meals text[] not null default '{}' check (meals <@ array['breakfast', 'lunch', 'snack', 'dinner']),
  add column visit_start time,
  add column visit_end time,
  add column decline_reason text,
  add column declined_by uuid references mymeal.users (id),
  add check (end_date is null or start_date is null or end_date >= start_date),
  add check (visit_start is null or visit_end is null or visit_end > visit_start);
create index on mymeal.assignments (cook_id) where cook_id is not null;
create index on mymeal.assignments (household_id);

-- one cook for one day in place of the assignment's own cook (AC-ADM-16)
create table mymeal.assignment_overrides (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references mymeal.assignments (id) on delete cascade,
  day date not null,
  cook_id uuid not null references mymeal.users (id),
  reason text,
  created_by uuid references mymeal.users (id),
  created_at timestamptz not null default now(),
  unique (assignment_id, day)
);
create index on mymeal.assignment_overrides (cook_id);

-- who moved a cook application, when, and why (AC-ADM-05). Append-only like the other logs.
create table mymeal.cook_reviews (
  id uuid primary key default gen_random_uuid(),
  cook_id uuid not null references mymeal.users (id),
  from_status text not null,
  to_status text not null,
  reason text,
  decided_by uuid references mymeal.users (id),
  decided_at timestamptz not null default now()
);
create index on mymeal.cook_reviews (cook_id);
create trigger cook_reviews_append_only before update or delete on mymeal.cook_reviews
  for each row execute function mymeal.forbid_change();
create trigger cook_reviews_no_truncate before truncate on mymeal.cook_reviews
  for each statement execute function mymeal.forbid_change();

-- ---------- rules the database always enforces ----------
-- a cook application moves forward one step at a time, and approval needs the background check recorded (AC-ADM-04, 05)
create function mymeal.guard_cook_status() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare steps text[] := array['submitted', 'documents_checked', 'background_check', 'approved'];
begin
  if new.verification_status = old.verification_status then return new; end if;
  if mymeal.is_service() then return new; end if;
  if old.verification_status = 'rejected' then
    if new.verification_status <> 'submitted' or coalesce(mymeal.my_admin_role(), '') <> 'super_admin' then
      raise exception 'only a super admin can reopen a rejected application' using errcode = 'check_violation';
    end if;
    new.background_recorded := false;
    return new;
  end if;
  if new.verification_status = 'rejected' then return new; end if;
  if array_position(steps, new.verification_status) is distinct from array_position(steps, old.verification_status) + 1 then
    raise exception 'cook steps go forward one at a time' using errcode = 'check_violation';
  end if;
  if new.verification_status in ('background_check', 'approved') and not new.background_recorded then
    raise exception 'record the background check first' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger cook_profiles_status_path before update of verification_status on mymeal.cook_profiles
  for each row execute function mymeal.guard_cook_status();

-- only an approved, active, unsuspended cook can hold a home; and an assignment only follows its status path (AC-ADM-07, 12)
create function mymeal.guard_assignment() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if new.cook_id is not null and new.status in ('requested', 'accepted', 'active')
     and (tg_op = 'INSERT' or new.cook_id is distinct from old.cook_id or new.status is distinct from old.status) then
    if not exists (
      select 1 from mymeal.cook_profiles cp join mymeal.users u on u.id = cp.user_id
      where cp.user_id = new.cook_id and cp.verification_status = 'approved' and u.active and u.role = 'cook'
        and not cp.suspended and cp.removed_at is null
    ) then
      raise exception 'that cook is not approved or is turned off' using errcode = 'check_violation';
    end if;
  end if;
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if not (case old.status
        when 'needs_assignment' then new.status in ('requested', 'cancelled')
        when 'requested' then new.status in ('accepted', 'needs_assignment', 'cancelled')
        when 'accepted' then new.status in ('active', 'cancelled')
        when 'active' then new.status in ('completed', 'paused', 'cancelled')
        when 'paused' then new.status in ('active', 'cancelled')
        else false end) then
      raise exception 'an assignment cannot go from % to %', old.status, new.status using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;
create trigger assignments_guard before insert or update on mymeal.assignments
  for each row execute function mymeal.guard_assignment();

-- ---------- audited admin functions ----------
create function mymeal.review_cook(p_cook uuid, p_to text, p_reason text default null, p_background boolean default false) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_from text; v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not mymeal.can('review_cooks') then
    raise exception 'not allowed to review cooks' using errcode = 'insufficient_privilege';
  end if;
  select verification_status into v_from from mymeal.cook_profiles where user_id = p_cook for update;
  if not found then raise exception 'no such cook' using errcode = 'no_data_found'; end if;
  if p_to not in ('submitted', 'documents_checked', 'background_check', 'approved', 'rejected') then
    raise exception 'that status does not exist' using errcode = 'invalid_parameter_value';
  end if;
  if (p_to = 'rejected' or v_from = 'rejected') and v_reason = '' then
    raise exception 'give a reason' using errcode = 'invalid_parameter_value';
  end if;
  if p_to = 'background_check' and not coalesce(p_background, false) then
    raise exception 'record the background check result first' using errcode = 'check_violation';
  end if;
  update mymeal.cook_profiles
    set verification_status = p_to, background_recorded = background_recorded or (p_to = 'background_check')
    where user_id = p_cook;
  insert into mymeal.cook_reviews (cook_id, from_status, to_status, reason, decided_by)
  values (p_cook, v_from, p_to, nullif(v_reason, ''), auth.uid());
  perform mymeal.audit_auth('cook_review', p_cook, jsonb_build_object('from', v_from, 'to', p_to, 'reason', nullif(v_reason, '')));
  if p_to = 'rejected' then
    insert into mymeal.notifications (user_id, message) values (p_cook, 'Your application was not approved. ' || v_reason);
  end if;
end;
$$;

-- documents are for operations and super admin only (AC-ADM-06); a cook can read their own
create function mymeal.cook_documents(p_cook uuid) returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if p_cook is distinct from auth.uid() and not mymeal.can('review_cooks') then
    raise exception 'not allowed to read cook documents' using errcode = 'insufficient_privilege';
  end if;
  return (select documents from mymeal.cook_profiles where user_id = p_cook);
end;
$$;

create function mymeal.assign_cook(p_assignment uuid, p_cook uuid, p_override_reason text default null) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare a mymeal.assignments%rowtype; v_clashes text[] := '{}'; v_reason text := btrim(coalesce(p_override_reason, ''));
begin
  if not mymeal.can('assign_cooks') then
    raise exception 'not allowed to assign cooks' using errcode = 'insufficient_privilege';
  end if;
  select * into a from mymeal.assignments where id = p_assignment for update;
  if not found then raise exception 'no such assignment' using errcode = 'no_data_found'; end if;
  if a.status <> 'needs_assignment' then raise exception 'this home is not waiting for a cook' using errcode = 'check_violation'; end if;
  if cardinality(a.meals) = 0 or a.start_date is null or a.visit_start is null or a.visit_end is null then
    raise exception 'choose the meals, dates and visit time first' using errcode = 'check_violation';
  end if;

  if exists (select 1 from mymeal.assignments o
             where o.cook_id = p_cook and o.id <> a.id and o.status in ('requested', 'accepted', 'active')
               and o.start_date <= coalesce(a.end_date, 'infinity') and a.start_date <= coalesce(o.end_date, 'infinity')
               and o.visit_start < a.visit_end and a.visit_start < o.visit_end) then
    v_clashes := v_clashes || 'cook_busy';
  end if;
  if exists (select 1 from mymeal.assignments o
             where o.household_id = a.household_id and o.id <> a.id and o.cook_id is not null and o.status in ('requested', 'accepted', 'active')
               and o.start_date <= coalesce(a.end_date, 'infinity') and a.start_date <= coalesce(o.end_date, 'infinity')
               and o.meals && a.meals) then
    v_clashes := v_clashes || 'home_covered';
  end if;
  if cardinality(v_clashes) > 0 and v_reason = '' then
    raise exception 'clash: %', array_to_string(v_clashes, ',') using errcode = 'check_violation';
  end if;

  update mymeal.assignments set cook_id = p_cook, status = 'requested', decline_reason = null, declined_by = null where id = a.id;
  insert into mymeal.notifications (user_id, message) values (p_cook, 'A new home is waiting for your answer.');
  perform mymeal.audit_auth('assign_cook', p_cook, jsonb_build_object('assignment', a.id, 'household', a.household_id, 'clashes', v_clashes, 'override_reason', nullif(v_reason, '')));
end;
$$;

-- the cook accepts or declines; the home is told only when the cook accepts (AC-ADM-13)
create function mymeal.respond_assignment(p_assignment uuid, p_accept boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare a mymeal.assignments%rowtype; v_reason text := btrim(coalesce(p_reason, '')); v_name text; v_owner uuid;
begin
  select * into a from mymeal.assignments where id = p_assignment for update;
  if not found or a.cook_id is distinct from auth.uid() or a.status <> 'requested' or not mymeal.is_active() then
    raise exception 'there is no request for you to answer' using errcode = 'insufficient_privilege';
  end if;
  if p_accept then
    update mymeal.assignments set status = 'accepted' where id = a.id;
    select full_name into v_name from mymeal.users where id = a.cook_id;
    select owner_id into v_owner from mymeal.households where id = a.household_id;
    insert into mymeal.notifications (user_id, message) values (v_owner, coalesce(v_name, 'Your cook') || ' will be cooking for you.');
    perform mymeal.audit_auth('assignment_accepted', a.cook_id, jsonb_build_object('assignment', a.id));
  else
    if v_reason = '' then raise exception 'give a reason for declining' using errcode = 'invalid_parameter_value'; end if;
    update mymeal.assignments set status = 'needs_assignment', cook_id = null, decline_reason = v_reason, declined_by = a.cook_id where id = a.id;
    perform mymeal.audit_auth('assignment_declined', a.cook_id, jsonb_build_object('assignment', a.id, 'reason', v_reason));
  end if;
end;
$$;

create function mymeal.move_assignment(p_assignment uuid, p_to text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.can('assign_cooks') then
    raise exception 'not allowed to change assignments' using errcode = 'insufficient_privilege';
  end if;
  update mymeal.assignments set status = p_to where id = p_assignment;
  if not found then raise exception 'no such assignment' using errcode = 'no_data_found'; end if;
  perform mymeal.audit_auth('move_assignment', null, jsonb_build_object('assignment', p_assignment, 'to', p_to));
end;
$$;

-- a different cook for one day (AC-ADM-16)
create function mymeal.change_for_day(p_assignment uuid, p_day date, p_cook uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare a mymeal.assignments%rowtype; v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not mymeal.can('assign_cooks') then
    raise exception 'not allowed to assign cooks' using errcode = 'insufficient_privilege';
  end if;
  select * into a from mymeal.assignments where id = p_assignment;
  if not found or a.status not in ('requested', 'accepted', 'active') or a.start_date > p_day or coalesce(a.end_date, 'infinity') < p_day then
    raise exception 'this home has no visit on that day' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from mymeal.cook_profiles cp join mymeal.users u on u.id = cp.user_id
                 where cp.user_id = p_cook and cp.verification_status = 'approved' and u.active and not cp.suspended and cp.removed_at is null) then
    raise exception 'that cook is not approved or is turned off' using errcode = 'check_violation';
  end if;
  if v_reason = '' and exists (select 1 from mymeal.assignments o
                               where o.cook_id = p_cook and o.id <> a.id and o.status in ('requested', 'accepted', 'active')
                                 and o.start_date <= p_day and coalesce(o.end_date, 'infinity') >= p_day
                                 and o.visit_start < a.visit_end and a.visit_start < o.visit_end) then
    raise exception 'clash: cook_busy' using errcode = 'check_violation';
  end if;
  insert into mymeal.assignment_overrides (assignment_id, day, cook_id, reason, created_by)
  values (a.id, p_day, p_cook, nullif(v_reason, ''), auth.uid())
  on conflict (assignment_id, day) do update set cook_id = excluded.cook_id, reason = excluded.reason, created_by = excluded.created_by;
  perform mymeal.audit_auth('change_cook_for_day', p_cook, jsonb_build_object('assignment', a.id, 'day', p_day, 'reason', nullif(v_reason, '')));
end;
$$;

-- turn a cook off or on: sign-in stops, logs stay (AC-ADM-20)
create function mymeal.set_cook_active(p_cook uuid, p_active boolean) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.can('manage_cooks') then
    raise exception 'not allowed to manage cooks' using errcode = 'insufficient_privilege';
  end if;
  update mymeal.users set active = p_active where id = p_cook and role = 'cook';
  if not found then raise exception 'that person is not a cook' using errcode = 'invalid_parameter_value'; end if;
  if not p_active then perform mymeal.end_sessions(p_cook); end if;
  perform mymeal.audit_auth(case when p_active then 'cook_turned_on' else 'cook_turned_off' end, p_cook, '{}'::jsonb);
end;
$$;

-- "Stop after today": running assignments end today and a new request from tomorrow goes to the queue (AC-ADM-21)
create function mymeal.stop_after_today(p_cook uuid) returns integer
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare a mymeal.assignments%rowtype; v_today date := mymeal.india_today(); v_count integer := 0;
begin
  if not mymeal.can('manage_cooks') then
    raise exception 'not allowed to manage cooks' using errcode = 'insufficient_privilege';
  end if;
  for a in select * from mymeal.assignments
           where cook_id = p_cook and status in ('requested', 'accepted', 'active') and coalesce(end_date, 'infinity') > v_today loop
    if a.start_date > v_today then
      update mymeal.assignments set cook_id = null, status = 'needs_assignment' where id = a.id;
    else
      update mymeal.assignments set end_date = v_today where id = a.id;
      insert into mymeal.assignments (household_id, plan_id, status, visit_times, start_date, end_date, meals, visit_start, visit_end)
      values (a.household_id, a.plan_id, 'needs_assignment', a.visit_times, v_today + 1, a.end_date, a.meals, a.visit_start, a.visit_end);
    end if;
    v_count := v_count + 1;
  end loop;
  perform mymeal.audit_auth('cook_stop_after_today', p_cook, jsonb_build_object('assignments', v_count));
  return v_count;
end;
$$;

-- delete a cook: every upcoming assignment needs a replacement first; then the cook is removed from the schedule (AC-ADM-20)
-- p_replacements maps assignment id to the new cook id, e.g. {"<assignment uuid>": "<cook uuid>"}
create function mymeal.delete_cook(p_cook uuid, p_replacements jsonb default '{}') returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare a mymeal.assignments%rowtype; v_today date := mymeal.india_today(); v_new uuid; v_missing text[] := '{}';
begin
  if not mymeal.can('manage_cooks') then
    raise exception 'not allowed to manage cooks' using errcode = 'insufficient_privilege';
  end if;
  for a in select * from mymeal.assignments
           where cook_id = p_cook and status in ('requested', 'accepted', 'active') and coalesce(end_date, 'infinity') >= v_today loop
    if coalesce(p_replacements ->> a.id::text, '') = '' then v_missing := v_missing || a.id::text; end if;
    if p_replacements ->> a.id::text = p_cook::text then
      raise exception 'the replacement must be a different cook' using errcode = 'invalid_parameter_value';
    end if;
  end loop;
  if cardinality(v_missing) > 0 then
    raise exception 'missing replacement for: %', array_to_string(v_missing, ',') using errcode = 'check_violation';
  end if;
  for a in select * from mymeal.assignments
           where cook_id = p_cook and status in ('requested', 'accepted', 'active') and coalesce(end_date, 'infinity') >= v_today loop
    v_new := (p_replacements ->> a.id::text)::uuid;
    if a.start_date > v_today then
      update mymeal.assignments set cook_id = v_new, status = 'requested' where id = a.id;
    else
      update mymeal.assignments set end_date = v_today where id = a.id;
      insert into mymeal.assignments (household_id, plan_id, cook_id, status, visit_times, start_date, end_date, meals, visit_start, visit_end)
      values (a.household_id, a.plan_id, v_new, 'requested', a.visit_times, v_today + 1, a.end_date, a.meals, a.visit_start, a.visit_end);
    end if;
    insert into mymeal.notifications (user_id, message) values (v_new, 'A new home is waiting for your answer.');
  end loop;
  update mymeal.cook_profiles set removed_at = now() where user_id = p_cook;
  update mymeal.users set active = false where id = p_cook and role = 'cook';
  perform mymeal.end_sessions(p_cook);
  perform mymeal.audit_auth('cook_deleted', p_cook, jsonb_build_object('replacements', p_replacements));
end;
$$;

-- ---------- row-level security and grants ----------
alter table mymeal.assignment_overrides enable row level security;
alter table mymeal.cook_reviews enable row level security;

create policy active_only on mymeal.assignment_overrides as restrictive for all to authenticated using ((select mymeal.is_active()));
create policy active_only on mymeal.cook_reviews as restrictive for all to authenticated using ((select mymeal.is_active()));

-- a cook sees their own days; admins see all; a customer never sees these (they see only their assigned cook)
create policy overrides_select on mymeal.assignment_overrides for select to authenticated
  using (cook_id = auth.uid() or mymeal.is_admin());
-- decisions on cook applications: operations and super admin only (AC-ADM-06)
create policy cook_reviews_select on mymeal.cook_reviews for select to authenticated
  using (mymeal.is_admin(array['super_admin', 'operations']) or cook_id = auth.uid());

revoke all on mymeal.assignment_overrides, mymeal.cook_reviews from public, anon, authenticated;
grant select on mymeal.assignment_overrides, mymeal.cook_reviews to authenticated;
grant all on mymeal.assignment_overrides, mymeal.cook_reviews to service_role;

-- cook documents: only reachable through cook_documents() above
revoke select on mymeal.cook_profiles from authenticated;
grant select (user_id, area, travel_areas, cuisines, skills, languages, experience_years, verification_status,
              created_at, background_recorded, suspended, removed_at, photo, special_dishes) on mymeal.cook_profiles to authenticated;

revoke execute on function
  mymeal.guard_cook_status(), mymeal.guard_assignment(), mymeal.india_today()
  from public, anon, authenticated;
revoke execute on function
  mymeal.review_cook(uuid, text, text, boolean), mymeal.cook_documents(uuid), mymeal.assign_cook(uuid, uuid, text),
  mymeal.respond_assignment(uuid, boolean, text), mymeal.move_assignment(uuid, text), mymeal.change_for_day(uuid, date, uuid, text),
  mymeal.set_cook_active(uuid, boolean), mymeal.stop_after_today(uuid), mymeal.delete_cook(uuid, jsonb)
  from public, anon;
grant execute on function
  mymeal.review_cook(uuid, text, text, boolean), mymeal.cook_documents(uuid), mymeal.assign_cook(uuid, uuid, text),
  mymeal.respond_assignment(uuid, boolean, text), mymeal.move_assignment(uuid, text), mymeal.change_for_day(uuid, date, uuid, text),
  mymeal.set_cook_active(uuid, boolean), mymeal.stop_after_today(uuid), mymeal.delete_cook(uuid, jsonb), mymeal.india_today()
  to authenticated, service_role;
