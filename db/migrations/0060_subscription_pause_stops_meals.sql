-- AC-SUB-16: pausing a subscription stops cooking, and resuming restarts it. Before this, only the subscription's status changed.
-- The work hangs off the status change, so it covers the customer's pause and an admin's. The 6 pm cut-off applies (AC-PLN-14).

create function mymeal.subscription_pause_meals() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare n integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.household_id::text, 1));
  if old.status = 'active' and new.status = 'paused' then
    update mymeal.meals set status = 'skipped', skip_reason = 'paused'
      where status = 'scheduled' and slot_date >= mymeal.india_today() and mymeal.before_cutoff(slot_date)
        and plan_id in (select id from mymeal.meal_plans where household_id = new.household_id and status <> 'rejected');
    get diagnostics n = row_count;
    if n > 0 then perform mymeal.notify_cook(new.household_id, 'Service is paused from today''s cut-off until it is resumed'); end if;
  elsif old.status = 'paused' and new.status = 'active' then
    update mymeal.assignments set status = 'active' where household_id = new.household_id and status = 'paused';
    -- a date pause still in force keeps its days, and a meal whose check is out of date stays skipped
    update mymeal.meals m
      set status = 'scheduled', skip_reason = null,
          changed_after_confirm = m.changed_after_confirm or exists (select 1 from mymeal.meal_plans q where q.id = m.plan_id and q.status in ('confirmed', 'in_progress'))
      where m.skip_reason = 'paused' and m.status = 'skipped' and m.slot_date >= mymeal.india_today() and mymeal.before_cutoff(m.slot_date)
        and m.plan_id in (select id from mymeal.meal_plans where household_id = new.household_id and status not in ('rejected', 'completed'))
        and not exists (select 1 from mymeal.service_pauses s where s.household_id = new.household_id and s.cancelled_at is null
                        and m.slot_date between s.start_date and s.end_date)
        and not mymeal.meal_check_stale(m.id);
    get diagnostics n = row_count;
    if n > 0 then perform mymeal.notify_cook(new.household_id, 'Service resumed for ' || n || ' meal(s)'); end if;
  end if;
  return new;
end;
$$;
create trigger subscriptions_pause_meals after update of status on mymeal.subscriptions
  for each row when (old.status is distinct from new.status) execute function mymeal.subscription_pause_meals();

-- ending a date pause must not restart cooking while the subscription itself is paused
create function mymeal.keep_paused_meal() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if exists (select 1 from mymeal.subscriptions s join mymeal.meal_plans p on p.household_id = s.household_id
             where p.id = new.plan_id and s.status = 'paused') then
    return null;
  end if;
  return new;
end;
$$;
create trigger meals_stay_paused before update on mymeal.meals for each row
  when (old.status = 'skipped' and old.skip_reason = 'paused' and new.status = 'scheduled') execute function mymeal.keep_paused_meal();

-- a plan made during either kind of pause starts paused
create or replace function mymeal.pause_new_meal() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if exists (select 1 from mymeal.service_pauses s join mymeal.meal_plans p on p.household_id = s.household_id
             where p.id = new.plan_id and s.cancelled_at is null and new.slot_date between s.start_date and s.end_date)
     or (new.slot_date >= mymeal.india_today() and exists (
           select 1 from mymeal.subscriptions s join mymeal.meal_plans p on p.household_id = s.household_id
           where p.id = new.plan_id and s.status = 'paused')) then
    new.status := 'skipped';
    new.skip_reason := 'paused';
  end if;
  return new;
end;
$$;
