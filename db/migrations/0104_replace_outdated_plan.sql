-- AC-PLN-43: a plan waits to be confirmed and someone's health details change (a new allergy, say). confirm_plan rightly refuses it, a new
-- approval cannot help, and "Make my plan" for the same start date only found the same plan again. Now the family's new plan closes it.

-- Can this plan never be used any more? Confirming looks at every meal. A confirmed week paused for the dietitian (held_from) is restarted by
-- the approval, which looks at the meals from today on (release_held_plan, 0056). Never true of a running week, whose meals are checked
-- again one by one (0091), nor of a week that was confirmed and has begun: that is the family's history.
create function mymeal.plan_outdated(p_plan uuid) returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select exists (
    select 1 from mymeal.meal_plans p
    where p.id = p_plan and p.status in ('validated', 'pending_dietitian_review')
      and (p.confirmed_at is null or p.start_date >= mymeal.india_today())
      and exists (select 1 from mymeal.meals m where m.plan_id = p.id and m.status <> 'skipped' and mymeal.meal_check_stale(m.id)
                  and (p.held_from is null or m.slot_date >= mymeal.india_today()))
      and not exists (select 1 from mymeal.meals m where m.plan_id = p.id and m.status not in ('scheduled', 'skipped')))
$$;
revoke all on function mymeal.plan_outdated(uuid) from public, anon, authenticated;
grant execute on function mymeal.plan_outdated(uuid) to service_role;

-- as in 0082, and every such plan that shares a day with the new one is closed in the same step, so staff do not approve a plan the family
-- cannot use. If the new one cannot be saved, nothing changes.
create or replace function mymeal.save_generated_plan(p jsonb) returns uuid
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.is_service() then raise exception 'only the server saves a generated plan' using errcode = 'insufficient_privilege'; end if;
  -- the household row is updated by every save of answers, so a save in progress finishes first
  perform 1 from mymeal.households where id = (p ->> 'household_id')::uuid for update;
  if p ->> 'health_stamp' is not null and p ->> 'health_stamp' <> mymeal.household_health_stamp((p ->> 'household_id')::uuid) then
    raise exception 'health information changed while the plan was being made' using errcode = 'check_violation';
  end if;
  update mymeal.meal_plans o set status = 'rejected'
    where o.household_id = (p ->> 'household_id')::uuid and o.start_date <= (p ->> 'end_date')::date and o.end_date >= (p ->> 'start_date')::date
      and mymeal.plan_outdated(o.id);
  return mymeal.save_generated_plan_write(p);
end;
$$;
