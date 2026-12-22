-- Spec 017 part B: leave and replacement, weekly payouts, cook documents, change requests and accounts for approved applicants
-- (AC-ADS-04 to 09, AC-ADM-17). Never edit applied migrations; this one is new.

alter table mymeal.change_requests add column decision_reason text;
alter table mymeal.cook_payouts add column week_start date;
create unique index cook_payouts_one_a_week on mymeal.cook_payouts (cook_id, week_start) where week_start is not null;

-- ---------- leave ----------
create function mymeal.leave_uncovered(p_cook uuid, p_day date) returns integer
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select count(*)::integer from mymeal.assignments a
  where a.cook_id = p_cook and a.status in ('requested', 'accepted', 'active') and a.start_date <= p_day and coalesce(a.end_date, 'infinity') >= p_day
    and not exists (select 1 from mymeal.assignment_overrides o where o.assignment_id = a.id and o.day = p_day and o.cook_id <> p_cook)
$$;
revoke all on function mymeal.leave_uncovered(uuid, date) from public, anon, authenticated;

create function mymeal.admin_leave() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.can('assign_cooks') then raise exception 'not allowed to see leave' using errcode = 'insufficient_privilege'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'cookId', l.cook_id, 'cook', u.full_name, 'day', l.day, 'reason', l.reason, 'status', l.status,
      'visits', (select coalesce(jsonb_agg(jsonb_build_object('assignmentId', a.id, 'code', mymeal.household_code(a.household_id), 'area', h.area,
                    'meals', to_jsonb(a.meals), 'start', a.visit_start,
                    'coveredBy', (select c.full_name from mymeal.assignment_overrides o join mymeal.users c on c.id = o.cook_id
                                  where o.assignment_id = a.id and o.day = l.day and o.cook_id <> l.cook_id)) order by a.visit_start), '[]')
                 from mymeal.assignments a join mymeal.households h on h.id = a.household_id
                 where a.cook_id = l.cook_id and a.status in ('requested', 'accepted', 'active') and a.start_date <= l.day and coalesce(a.end_date, 'infinity') >= l.day),
      'spare', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.full_name) order by c.full_name), '[]')
                from mymeal.users c join mymeal.cook_profiles cp on cp.user_id = c.id
                where c.role = 'cook' and c.active and c.id <> l.cook_id and cp.verification_status = 'approved' and not cp.suspended and cp.removed_at is null
                  and not exists (select 1 from mymeal.cook_leave x where x.cook_id = c.id and x.day = l.day and x.status <> 'declined'))
    ) order by l.day, u.full_name), '[]')
    from mymeal.cook_leave l join mymeal.users u on u.id = l.cook_id
    where l.day >= mymeal.india_today());
end;
$$;

create function mymeal.decide_cook_leave(p_leave uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare l mymeal.cook_leave;
begin
  if not mymeal.can('assign_cooks') then raise exception 'not allowed to decide leave' using errcode = 'insufficient_privilege'; end if;
  if p_approve is null then raise exception 'choose approve or decline' using errcode = 'invalid_parameter_value'; end if;
  update mymeal.cook_leave set status = case when p_approve then 'approved' else 'declined' end
    where id = p_leave and status = 'requested' returning * into l;
  if not found then raise exception 'no leave request waiting with that id' using errcode = 'no_data_found'; end if;
  insert into mymeal.notifications (user_id, message)
  values (l.cook_id, 'Your leave on ' || to_char(l.day, 'DD Mon') || case when p_approve then ' was approved' else ' was declined' end);
  perform mymeal.audit_auth(case when p_approve then 'approve_leave' else 'decline_leave' end, l.cook_id, jsonb_build_object('day', l.day));
end;
$$;

create function mymeal.cover_cook_leave(p_leave uuid, p_assignment uuid, p_cook uuid) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare l mymeal.cook_leave;
begin
  if not mymeal.can('assign_cooks') then raise exception 'not allowed to assign cooks' using errcode = 'insufficient_privilege'; end if;
  select * into l from mymeal.cook_leave where id = p_leave and status in ('approved', 'replacement_found') for update;
  if not found then raise exception 'approve the leave first' using errcode = 'check_violation'; end if;
  if not exists (select 1 from mymeal.assignments where id = p_assignment and cook_id = l.cook_id) then
    raise exception 'that visit is not this cook''s' using errcode = 'invalid_parameter_value';
  end if;
  if p_cook = l.cook_id or exists (select 1 from mymeal.cook_leave where cook_id = p_cook and day = l.day and status <> 'declined') then
    raise exception 'that cook is on leave that day' using errcode = 'check_violation';
  end if;
  perform mymeal.change_for_day(p_assignment, l.day, p_cook, null);
  update mymeal.cook_leave set status = case when mymeal.leave_uncovered(l.cook_id, l.day) = 0 then 'replacement_found' else 'approved' end where id = l.id;
end;
$$;

-- ---------- pay ----------
-- AC-ADS-06, 07: pay is set and recorded by a super admin only (0043 let operations do it too)
create or replace function mymeal.set_cook_pay_rate(p_amount_paise integer, p_from date) returns text
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if not coalesce(mymeal.is_admin(array['super_admin']), false) then raise exception 'not allowed: super admin only' using errcode = 'insufficient_privilege'; end if;
  if p_amount_paise is null or p_amount_paise not between 1 and 10000000 or p_from is null then
    raise exception 'give an amount and a date' using errcode = 'invalid_parameter_value';
  end if;
  if p_from < mymeal.india_today() and exists (select 1 from mymeal.cook_pay_rates) then
    raise exception 'a new rate starts today or later' using errcode = 'invalid_parameter_value';
  end if;
  insert into mymeal.cook_pay_rates (effective_from, amount_paise, created_by) values (p_from, p_amount_paise, auth.uid())
    on conflict (effective_from) do update set amount_paise = excluded.amount_paise, created_by = excluded.created_by, created_at = now();
  perform mymeal.audit_auth('set_cook_pay_rate', null, jsonb_build_object('paise', p_amount_paise, 'from', p_from));
  return 'ok';
end;
$$;

revoke execute on function mymeal.record_cook_payout(uuid, integer, date, text) from authenticated;

create or replace function mymeal.mark_cook_payout_paid(p_payout uuid) returns text
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if not coalesce(mymeal.is_admin(array['super_admin']), false) then raise exception 'not allowed: super admin only' using errcode = 'insufficient_privilege'; end if;
  update mymeal.cook_payouts set status = 'paid', paid_on = mymeal.india_today() where id = p_payout and status = 'processing';
  if not found then raise exception 'no payment waiting with that id' using errcode = 'no_data_found'; end if;
  perform mymeal.audit_auth('mark_cook_payout_paid', null, jsonb_build_object('payout', p_payout));
  return 'ok';
end;
$$;

-- served visits of one week, priced at the rate of their day; the amount is null when any visit has no rate
create function mymeal.week_pay(p_week date) returns table (cook_id uuid, visits integer, paise bigint)
language sql stable security definer set search_path = mymeal, pg_temp as $$
  with served as (
    select distinct on (m.id) m.id, m.slot_date as day, e.actor_id as cook
    from mymeal.meal_status_events e join mymeal.meals m on m.id = e.meal_id and m.status = 'served'
    where e.status = 'served' and m.slot_date between p_week and p_week + 6
    order by m.id, e.created_at desc
  ), priced as (
    select s.cook, (select r.amount_paise from mymeal.cook_pay_rates r where r.effective_from <= s.day order by r.effective_from desc limit 1) as p from served s
  )
  select cook, count(*)::integer, case when count(*) = count(p) then sum(p) end from priced
  where exists (select 1 from mymeal.cook_profiles cp where cp.user_id = cook) group by cook
$$;
revoke all on function mymeal.week_pay(date) from public, anon, authenticated;

create function mymeal.admin_payouts(p_week date) returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.can('assign_cooks') then raise exception 'not allowed to see payouts' using errcode = 'insufficient_privilege'; end if;
  if p_week is null or extract(isodow from p_week) <> 1 then raise exception 'choose a week' using errcode = 'invalid_parameter_value'; end if;
  return jsonb_build_object(
    'rate', (select amount_paise from mymeal.cook_pay_rates where effective_from <= mymeal.india_today() order by effective_from desc limit 1),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('cookId', u.id, 'cook', u.full_name, 'visits', coalesce(w.visits, 0), 'paise', w.paise,
          'payoutId', p.id, 'paid', p.amount_paise, 'status', p.status, 'paidOn', p.paid_on) order by u.full_name), '[]')
      from mymeal.users u
      left join mymeal.week_pay(p_week) w on w.cook_id = u.id
      left join mymeal.cook_payouts p on p.cook_id = u.id and p.week_start = p_week
      where w.cook_id is not null or p.id is not null));
end;
$$;

-- the amount is worked out here, never taken from the browser, and a week is recorded once
create function mymeal.record_week_payout(p_cook uuid, p_week date) returns uuid
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_paise bigint; v_id uuid;
begin
  if not coalesce(mymeal.is_admin(array['super_admin']), false) then raise exception 'not allowed: super admin only' using errcode = 'insufficient_privilege'; end if;
  if p_week is null or extract(isodow from p_week) <> 1 or p_week + 6 >= mymeal.india_today() then
    raise exception 'record a week after it has ended' using errcode = 'invalid_parameter_value';
  end if;
  if exists (select 1 from mymeal.cook_payouts where cook_id = p_cook and week_start = p_week) then
    raise exception 'that week is already recorded' using errcode = 'unique_violation';
  end if;
  select paise into v_paise from mymeal.week_pay(p_week) where cook_id = p_cook;
  if v_paise is null or v_paise = 0 then raise exception 'no priced visits for that week' using errcode = 'check_violation'; end if;
  insert into mymeal.cook_payouts (cook_id, amount_paise, paid_on, status, created_by, week_start)
  values (p_cook, v_paise, mymeal.india_today(), 'processing', auth.uid(), p_week) returning id into v_id;
  perform mymeal.audit_auth('record_cook_payout', p_cook, jsonb_build_object('week', p_week, 'paise', v_paise));
  return v_id;
end;
$$;

-- ---------- applicants and documents ----------
create function mymeal.admin_applicants() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.can('manage_cooks') then raise exception 'not allowed to manage cooks' using errcode = 'insufficient_privilege'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('cookId', u.id, 'name', cp.application ->> 'name', 'phone', u.phone)), '[]')
    from mymeal.users u join mymeal.cook_profiles cp on cp.user_id = u.id where u.role = 'customer');
end;
$$;

-- AC-ADS-08: each opening is written to the audit log; the link itself is made by the server and lasts five minutes
create function mymeal.admin_open_cook_file(p_file uuid) returns text
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare f mymeal.cook_files;
begin
  if not mymeal.can('manage_cooks') then raise exception 'not allowed to open cook documents' using errcode = 'insufficient_privilege'; end if;
  select * into f from mymeal.cook_files where id = p_file and kind <> 'meal_photo';
  if not found then raise exception 'no document with that id' using errcode = 'no_data_found'; end if;
  perform mymeal.audit_auth('open_cook_document', f.cook_id, jsonb_build_object('file', f.id, 'kind', f.kind));
  return f.path;
end;
$$;

-- AC-ADS-09: a super admin turns an approved applicant into a cook with a name and PIN
create function mymeal.promote_cook_applicant(p_user uuid, p_name text, p_pin text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if not coalesce(mymeal.is_admin(array['super_admin']), false) then raise exception 'not allowed: super admin only' using errcode = 'insufficient_privilege'; end if;
  perform 1 from mymeal.cook_profiles cp join mymeal.users u on u.id = cp.user_id
    where cp.user_id = p_user and cp.verification_status = 'approved' and cp.removed_at is null and cp.application is not null and u.role in ('customer', 'cook');
  if not found then raise exception 'approve the application first' using errcode = 'check_violation'; end if;
  if exists (select 1 from mymeal.households where owner_id = p_user) then
    raise exception 'this account has a home; ask them to apply with another number' using errcode = 'check_violation';
  end if;
  update mymeal.users set role = 'cook', full_name = btrim(p_name) where id = p_user;
  perform mymeal.set_cook_pin(p_user, p_name, p_pin);
  perform mymeal.audit_auth('cook_account_from_application', p_user, null);
end;
$$;

-- ---------- change requests ----------
create function mymeal.admin_change_requests() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.can('assign_cooks') then raise exception 'not allowed' using errcode = 'insufficient_privilege'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'householdId', q.household_id, 'code', mymeal.household_code(q.household_id),
      'home', h.name, 'reason', q.reason, 'createdAt', q.created_at,
      'cook', (select u.full_name from mymeal.assignments a join mymeal.users u on u.id = a.cook_id
               where a.household_id = q.household_id and a.status in ('requested', 'accepted', 'active') order by a.created_at desc limit 1)
    ) order by q.created_at), '[]')
    from mymeal.change_requests q join mymeal.households h on h.id = q.household_id where q.status = 'open');
end;
$$;

create function mymeal.decide_change_request(p_request uuid, p_approve boolean, p_reason text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare q mymeal.change_requests; v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not mymeal.can('assign_cooks') then raise exception 'not allowed to decide change requests' using errcode = 'insufficient_privilege'; end if;
  if p_approve is null then raise exception 'choose approve or decline' using errcode = 'invalid_parameter_value'; end if;
  if v_reason = '' then raise exception 'give a reason' using errcode = 'invalid_parameter_value'; end if;
  update mymeal.change_requests set status = case when p_approve then 'approved' else 'declined' end,
      decided_by = auth.uid(), decided_at = now(), decision_reason = v_reason
    where id = p_request and status = 'open' returning * into q;
  if not found then raise exception 'no open request with that id' using errcode = 'no_data_found'; end if;
  insert into mymeal.notifications (user_id, message)
  values (q.requested_by, 'Your request for a different cook was ' || q.status || ': ' || v_reason);
  perform mymeal.audit_auth('decide_change_request', null, jsonb_build_object('request', q.id, 'status', q.status));
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['admin_leave()', 'decide_cook_leave(uuid,boolean)', 'cover_cook_leave(uuid,uuid,uuid)', 'admin_payouts(date)',
    'record_week_payout(uuid,date)', 'admin_applicants()', 'admin_open_cook_file(uuid)', 'promote_cook_applicant(uuid,text,text)',
    'admin_change_requests()', 'decide_change_request(uuid,boolean,text)'] loop
    execute format('revoke all on function mymeal.%s from public, anon', f);
    execute format('grant execute on function mymeal.%s to authenticated, service_role', f);
  end loop;
end $$;
