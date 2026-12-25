-- MYAI-014: two draft weeks sharing days could both be confirmed, so one day had two lunches. One home now has one dish for each meal of a day.

CREATE OR REPLACE FUNCTION mymeal.confirm_plan(p_plan uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'mymeal', 'pg_temp'
AS $function$
declare
  v mymeal.meal_plans;
begin
  v := mymeal.plan_for_owner(p_plan);
  if v.status in ('confirmed', 'in_progress', 'completed') then return false; end if;
  if v.status not in ('validated', 'pending_dietitian_review') then
    raise exception 'a plan that is % cannot be confirmed', v.status using errcode = 'check_violation';
  end if;
  if not exists (select 1 from mymeal.meals where plan_id = p_plan and status <> 'skipped') then
    raise exception 'there are no meals to confirm' using errcode = 'check_violation';
  end if;
  -- the household row makes two confirmations at once wait for each other
  perform 1 from mymeal.households where id = v.household_id for update;
  if exists (select 1 from mymeal.meal_plans o join mymeal.meals x on x.plan_id = o.id join mymeal.meals y on y.slot_date = x.slot_date and y.slot = x.slot
             where o.household_id = v.household_id and o.id <> v.id and o.status in ('confirmed', 'in_progress') and y.plan_id = v.id
               and x.status <> 'skipped' and y.status <> 'skipped') then
    raise exception 'another confirmed plan covers some of these days' using errcode = 'check_violation';
  end if;
  if v.open_unsafe_flags > 0 then
    raise exception 'the plan has an open safety flag' using errcode = 'check_violation';
  end if;
  if exists (select 1 from mymeal.meals m where m.plan_id = p_plan and m.status <> 'skipped' and m.checked_at is null) then
    raise exception 'a meal has not passed the safety checks' using errcode = 'check_violation';
  end if;
  if exists (select 1 from mymeal.meals m where m.plan_id = p_plan and m.status <> 'skipped'
             and not exists (select 1 from mymeal.meal_eaters e where e.meal_id = m.id)) then
    raise exception 'a meal has nobody assigned to eat it' using errcode = 'check_violation';
  end if;
  if exists (select 1 from mymeal.meal_eaters e join mymeal.meals m on m.id = e.meal_id
             where m.plan_id = p_plan and m.status <> 'skipped' and not mymeal.has_consent(e.profile_id)) then
    raise exception 'someone in this plan has not given consent to use health data' using errcode = 'check_violation';
  end if;
  if exists (select 1 from mymeal.meals m where m.plan_id = p_plan and m.status <> 'skipped' and mymeal.meal_check_stale(m.id)) then
    raise exception 'health information changed after a meal was checked' using errcode = 'check_violation';
  end if;
  update mymeal.meal_plans set status = 'confirmed', confirmed_at = now(), confirmed_by = auth.uid() where id = p_plan;   -- the dietitian gate runs here
  return true;
end;
$function$;
