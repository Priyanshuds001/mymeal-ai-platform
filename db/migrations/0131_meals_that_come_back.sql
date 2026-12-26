-- MYAI-055. A meal that comes back from a pause, a resumed subscription or a cancelled deletion passes the same checks as one
-- the customer puts back by hand (0098): a current safety check, no fast it breaks, and an approval that covered it.

-- when a meal was stopped, whatever stopped it: an approval given later did not show the meal to the reviewer
create function mymeal.stamp_skipped() returns trigger
language plpgsql set search_path = mymeal, pg_temp as $$
begin
  if new.status = 'skipped' and new.skipped_at is null then new.skipped_at := clock_timestamp(); end if;
  if new.status = 'scheduled' then new.skipped_at := null; end if;
  return new;
end;
$$;
-- the name puts it after pause_new_meal, which may turn a new meal into a skipped one
create trigger zz_stamp_skipped before insert or update of status on mymeal.meals for each row execute function mymeal.stamp_skipped();

-- meals already in a date pause were stopped when it was made. For the rest the time is not known, so a medical one stays off.
update mymeal.meals m set skipped_at = s.created_at
from mymeal.meal_plans p join mymeal.service_pauses s on s.household_id = p.household_id and s.cancelled_at is null
where p.id = m.plan_id and m.status = 'skipped' and m.skip_reason = 'paused' and m.skipped_at is null and m.slot_date between s.start_date and s.end_date;

create function mymeal.meal_may_return(p_meal uuid) returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select not mymeal.meal_check_stale(m.id) and not mymeal.meal_breaks_a_fast(m.id)
     and not (p.medical_flag and exists (select 1 from mymeal.dietitian_reviews r where r.plan_id = p.id and r.decision = 'approved'
                                         and r.created_at >= coalesce(m.skipped_at, '-infinity')))
  from mymeal.meals m join mymeal.meal_plans p on p.id = m.plan_id where m.id = p_meal
$$;

-- Puts back what may come back. The rest stays off as a skipped meal, which the customer can put back once it fits, and they are told.
create function mymeal.return_meals(p_household uuid, p_reason text, p_from date, p_to date) returns integer
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare n integer; v_off integer; v_ids uuid[];
begin
  select coalesce(array_agg(m.id), '{}') into v_ids from mymeal.meals m join mymeal.meal_plans p on p.id = m.plan_id
    where p.household_id = p_household and p.status not in ('rejected', 'completed') and m.status = 'skipped' and m.skip_reason = p_reason
      and m.slot_date >= greatest(p_from, mymeal.india_today()) and m.slot_date <= coalesce(p_to, 'infinity') and mymeal.before_cutoff(m.slot_date);
  -- a pause still in force keeps its days
  update mymeal.meals m set skip_reason = 'paused' where m.id = any (v_ids) and (
    exists (select 1 from mymeal.service_pauses s where s.household_id = p_household and s.cancelled_at is null and m.slot_date between s.start_date and s.end_date)
    or exists (select 1 from mymeal.subscriptions s where s.household_id = p_household and s.status = 'paused'));
  select coalesce(array_agg(m.id), '{}') into v_ids from mymeal.meals m where m.id = any (v_ids) and not (
    exists (select 1 from mymeal.service_pauses s where s.household_id = p_household and s.cancelled_at is null and m.slot_date between s.start_date and s.end_date)
    or exists (select 1 from mymeal.subscriptions s where s.household_id = p_household and s.status = 'paused'));

  update mymeal.meals m set skip_reason = 'skipped' where m.id = any (v_ids) and not mymeal.meal_may_return(m.id);
  get diagnostics v_off = row_count;
  update mymeal.meals m
    set status = 'scheduled', skip_reason = null,
        changed_after_confirm = m.changed_after_confirm or exists (select 1 from mymeal.meal_plans q where q.id = m.plan_id and q.status in ('confirmed', 'in_progress'))
    where m.id = any (v_ids) and m.skip_reason = p_reason;
  get diagnostics n = row_count;
  if v_off > 0 then
    perform mymeal.tell_home(p_household, v_off || case when v_off = 1 then ' meal stays' else ' meals stay' end
      || ' off. Something changed meanwhile, such as an allergy or a fasting day. Open your week to see them.');
  end if;
  return n;
end;
$$;
revoke all on function mymeal.stamp_skipped(), mymeal.meal_may_return(uuid), mymeal.return_meals(uuid, text, date, date) from public, anon, authenticated;

create or replace function mymeal.end_pause(p_pause uuid, p_new_end date default null) returns integer
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare p mymeal.service_pauses; v_from date; n integer;
begin
  select * into p from mymeal.service_pauses where id = p_pause for update;
  if not found then raise exception 'pause not found' using errcode = 'no_data_found'; end if;
  if p.household_id not in (select mymeal.my_households()) then
    raise exception 'not your pause' using errcode = 'insufficient_privilege';
  end if;
  if p.cancelled_at is not null then raise exception 'this pause is already cancelled' using errcode = 'check_violation'; end if;
  if p_new_end is null then
    update mymeal.service_pauses set cancelled_at = now() where id = p_pause;
    v_from := p.start_date;
  else
    if p_new_end < p.start_date or p_new_end >= p.end_date then
      raise exception 'the new last day must be inside the pause' using errcode = 'invalid_parameter_value';
    end if;
    update mymeal.service_pauses set end_date = p_new_end where id = p_pause;
    v_from := p_new_end + 1;
  end if;
  n := mymeal.return_meals(p.household_id, 'paused', v_from, p.end_date);
  if n > 0 then perform mymeal.notify_cook(p.household_id, 'Service resumed for ' || n || ' meal(s)'); end if;
  return n;
end;
$$;

CREATE OR REPLACE FUNCTION mymeal.subscription_pause_meals()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'mymeal', 'pg_temp'
AS $function$
declare n integer; v_last date;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.household_id::text, 1));
  if old.status = 'active' and new.status = 'paused' then
    update mymeal.meals set status = 'skipped', skip_reason = 'paused'
      where status = 'scheduled' and slot_date >= mymeal.india_today() and mymeal.before_cutoff(slot_date)
        and plan_id in (select id from mymeal.meal_plans where household_id = new.household_id and status <> 'rejected');
    get diagnostics n = row_count;
    if n > 0 then perform mymeal.notify_cook(new.household_id, 'Service is paused from today''s cut-off until it is resumed'); end if;
  elsif old.status = 'paused' and new.status in ('cancelled', 'expired') then
    select max(m.slot_date) into v_last from mymeal.meals m join mymeal.meal_plans p on p.id = m.plan_id
      where p.household_id = new.household_id and p.status in ('confirmed', 'in_progress') and m.slot_date >= mymeal.india_today()
        and not mymeal.before_cutoff(m.slot_date) and m.status in ('scheduled', 'cook_accepted', 'preparing', 'prepared');
    update mymeal.assignments set end_date = least(end_date, v_last)
      where household_id = new.household_id and status in ('accepted', 'active') and start_date <= v_last;
    update mymeal.assignments set status = 'cancelled'
      where household_id = new.household_id and not (status in ('accepted', 'active') and coalesce(start_date <= v_last, false))
        and status in ('needs_assignment', 'requested', 'accepted', 'active', 'paused');
  elsif old.status = 'paused' and new.status = 'active' then
    perform mymeal.release_paused_cooks(new.household_id);
    update mymeal.assignments set status = 'active' where household_id = new.household_id and status = 'paused';
    n := mymeal.return_meals(new.household_id, 'paused', mymeal.india_today(), null);
    if n > 0 then perform mymeal.notify_cook(new.household_id, 'Service resumed for ' || n || ' meal(s)'); end if;
  end if;
  return new;
end;
$function$
;
CREATE OR REPLACE FUNCTION mymeal.delete_request_meals()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'mymeal', 'pg_temp'
AS $function$
declare n integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.household_id::text, 1));
  if tg_op = 'INSERT' then
    update mymeal.meals set status = 'skipped', skip_reason = 'deletion'
      where status = 'scheduled' and slot_date >= mymeal.india_today() and mymeal.before_cutoff(slot_date)
        and slot_date > mymeal.paid_until(new.household_id)
        and plan_id in (select id from mymeal.meal_plans where household_id = new.household_id and status <> 'rejected');
    get diagnostics n = row_count;
    if n > 0 then perform mymeal.notify_cook(new.household_id, n || ' upcoming meal(s) are cancelled'); end if;
  elsif new.status = 'cancelled' then
    n := mymeal.return_meals(new.household_id, 'deletion', mymeal.india_today(), null);
    if n > 0 then perform mymeal.notify_cook(new.household_id, n || ' meal(s) are back on'); end if;
  end if;
  return new;
end;
$function$
;
