-- AC-PLN-15: a meal the customer skipped can be put back until its cut-off. Tested by db/tests/undo_skip.test.sql.

-- when the customer skipped it, to know whether a dietitian's check since then left the meal out
alter table mymeal.meals add column skipped_at timestamptz;

create or replace function mymeal.skip_meal(p_meal uuid) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  m mymeal.meals;
  v mymeal.meal_plans;
begin
  select * into m from mymeal.meals where id = p_meal for update;
  if not found then raise exception 'meal not found' using errcode = 'no_data_found'; end if;
  v := mymeal.plan_for_owner(m.plan_id);
  if v.status = 'rejected' then raise exception 'this plan is closed' using errcode = 'check_violation'; end if;
  if m.status = 'skipped' then raise exception 'already skipped' using errcode = 'check_violation'; end if;
  if m.status <> 'scheduled' then raise exception 'this meal is already under way' using errcode = 'check_violation'; end if;
  if not mymeal.before_cutoff(m.slot_date) then raise exception 'after the cut-off for this meal' using errcode = 'check_violation'; end if;
  update mymeal.meals set status = 'skipped', skip_reason = 'skipped', skipped_at = clock_timestamp() where id = p_meal;
  perform mymeal.notify_cook(v.household_id, 'A meal on ' || m.slot_date || ' was skipped');
end;
$$;

create function mymeal.unskip_meal(p_meal uuid) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  m mymeal.meals;
  v mymeal.meal_plans;
begin
  select * into m from mymeal.meals where id = p_meal for update;
  if not found then raise exception 'meal not found' using errcode = 'no_data_found'; end if;
  v := mymeal.plan_for_owner(m.plan_id);
  if v.status in ('rejected', 'completed') then raise exception 'this plan is closed' using errcode = 'check_violation'; end if;
  -- a meal skipped by a pause or a deletion comes back with those, not here
  if m.status <> 'skipped' or m.skip_reason is distinct from 'skipped' then
    raise exception 'this meal was not skipped by you' using errcode = 'check_violation';
  end if;
  if not mymeal.before_cutoff(m.slot_date) then raise exception 'after the cut-off for this meal' using errcode = 'check_violation'; end if;
  if exists (select 1 from mymeal.service_pauses s where s.household_id = v.household_id and s.cancelled_at is null
             and m.slot_date between s.start_date and s.end_date)
     or exists (select 1 from mymeal.subscriptions s where s.household_id = v.household_id and s.status = 'paused')
     or (m.slot_date > mymeal.paid_until(v.household_id)
         and exists (select 1 from mymeal.data_requests d where d.household_id = v.household_id and d.kind = 'delete' and d.status = 'requested')) then
    raise exception 'service is paused on that day' using errcode = 'check_violation';
  end if;
  -- a skipped meal is left out of the checks that run after a change, so what changed meanwhile is looked at here
  if mymeal.meal_check_stale(m.id) then raise exception 'this meal needs a new safety check' using errcode = 'check_violation'; end if;
  if mymeal.meal_breaks_a_fast(m.id) then raise exception 'this dish does not fit a fast on that day' using errcode = 'check_violation'; end if;
  -- the dietitian's page does not show skipped meals, so an approval given since the skip did not cover this one
  if v.medical_flag and exists (select 1 from mymeal.dietitian_reviews r where r.plan_id = v.id and r.decision = 'approved'
                                and r.created_at >= coalesce(m.skipped_at, '-infinity')) then
    raise exception 'this meal needs a new safety check' using errcode = 'check_violation';
  end if;
  update mymeal.meals set status = 'scheduled', skip_reason = null, skipped_at = null where id = p_meal;
  -- a reviewer may have the plan open without this meal: they have to open it again, unless it is already approved with the meal in it
  if v.status = 'pending_dietitian_review'
     and not exists (select 1 from mymeal.dietitian_reviews r where r.plan_id = v.id and r.decision = 'approved'
                     and r.created_at >= coalesce(v.last_change_at, '-infinity')) then
    update mymeal.meal_plans set last_change_at = clock_timestamp() where id = v.id;
  end if;
  perform mymeal.notify_cook(v.household_id, 'A meal on ' || m.slot_date || ' is back on');
end;
$$;

revoke execute on function mymeal.unskip_meal(uuid) from public, anon;
grant execute on function mymeal.unskip_meal(uuid) to authenticated, service_role;
