-- Spec 024 AC-OFF-04, 05: "Start" pressed with no connection arrives later with the time it was pressed. The time counts
-- for up to 48 hours; every other rule is checked when it arrives. Tested by db/tests/cook_offline.test.sql.

drop function mymeal.cook_start_meal(uuid);

create function mymeal.cook_start_meal(p_meal uuid, p_at timestamptz default null) returns text
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare m mymeal.meals; c record; v_at timestamptz := coalesce(p_at, now()); v_day date;
begin
  perform mymeal.cook_guard();
  if v_at > now() + interval '5 minutes' or v_at < now() - interval '48 hours' then
    raise exception 'this was saved too long ago to send' using errcode = 'check_violation';
  end if;
  v_day := (v_at at time zone 'Asia/Kolkata')::date;
  select * into m from mymeal.meals where id = p_meal for update;
  select * into c from mymeal.cook_meals(auth.uid(), v_day) x where x.meal_id = p_meal;
  if c.meal_id is null then raise exception 'this visit is not yours today' using errcode = 'insufficient_privilege'; end if;
  if m.status in ('preparing', 'prepared', 'served') then return m.status; end if;
  if m.status not in ('scheduled', 'cook_accepted') then raise exception 'this meal cannot be started' using errcode = 'check_violation'; end if;
  -- cook_meals hides a held meal only from today on, so a late arrival is checked here
  if v_day < mymeal.india_today() and exists (select 1 from mymeal.meal_plans where id = m.plan_id and open_unsafe_flags > 0) then
    raise exception 'this meal is on hold' using errcode = 'check_violation';
  end if;
  if (v_at at time zone 'Asia/Kolkata') > (m.slot_date + c.visit_end) + interval '60 minutes' then
    raise exception 'the time for this meal is over' using errcode = 'check_violation';
  end if;
  update mymeal.meals set status = 'preparing' where id = m.id;
  insert into mymeal.meal_status_events (meal_id, status, actor_id) values (m.id, 'preparing', auth.uid());
  return 'preparing';
end $$;
revoke execute on function mymeal.cook_start_meal(uuid, timestamptz) from public, anon;
grant execute on function mymeal.cook_start_meal(uuid, timestamptz) to authenticated, service_role;
