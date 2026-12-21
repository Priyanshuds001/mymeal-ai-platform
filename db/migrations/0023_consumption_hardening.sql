-- Spec 009 review fixes (ECC database-reviewer).

-- 1. Only the cook assigned to a home may record a meal's status, and the time is the database's own.
--    Before this, a customer could insert their own 'served' event with any time, opening confirm_meal and rate_meal at will.
drop policy status_events_insert on mymeal.meal_status_events;
create policy status_events_insert on mymeal.meal_status_events for insert to authenticated
  with check (
    actor_id = auth.uid()
    and meal_id in (
      select m.id from mymeal.meals m join mymeal.meal_plans p on p.id = m.plan_id
      where p.household_id in (select mymeal.cook_households(array['accepted', 'active']))
    )
  );
create function mymeal.status_event_clock() returns trigger language plpgsql set search_path = mymeal, pg_temp as $$
begin
  if auth.uid() is not null then new.created_at := now(); end if;   -- an app user never chooses the time
  return new;
end;
$$;
create trigger meal_status_events_clock before insert on mymeal.meal_status_events
  for each row execute function mymeal.status_event_clock();

-- 2. The log stays append-only for people, but a cascade (removing a person or a home) must still work.
create function mymeal.forbid_direct_change() returns trigger language plpgsql set search_path = mymeal, pg_temp as $$
begin
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then return old; end if;
  raise exception 'this record cannot be changed' using errcode = 'insufficient_privilege';
end;
$$;
drop trigger consumption_logs_append_only on mymeal.consumption_logs;
create trigger consumption_logs_append_only before update or delete on mymeal.consumption_logs
  for each row execute function mymeal.forbid_direct_change();
create trigger consumption_logs_no_truncate before truncate on mymeal.consumption_logs
  for each statement execute function mymeal.forbid_direct_change();

-- 3. The serve-time helper is for the functions only.
revoke all on function mymeal.served_at(uuid) from public, anon, authenticated;

-- 4. Newest row per meal and person, with a tie-break.
create index consumption_logs_latest on mymeal.consumption_logs (meal_id, profile_id, logged_at desc, id desc);

-- 5. rate_meal: null-safe checks, the cook who served is credited, a wider reaction list, and one open safety complaint per comment.
create or replace function mymeal.rate_meal(p_meal uuid, p_taste integer, p_quantity text, p_tags text[], p_comment text default null)
returns boolean
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  m mymeal.meals;
  v mymeal.meal_plans;
  s timestamptz;
  c text := nullif(btrim(coalesce(p_comment, '')), '');
  k uuid;
  report boolean;
begin
  select * into m from mymeal.meals where id = p_meal;
  if not found then raise exception 'meal not found' using errcode = 'no_data_found'; end if;
  v := mymeal.plan_for_owner(m.plan_id);
  if p_taste is null or p_taste not between 1 and 5 then raise exception 'choose 1 to 5 stars' using errcode = 'invalid_parameter_value'; end if;
  if p_quantity is null or p_quantity not in ('too_little', 'just_right', 'too_much') then raise exception 'say whether the quantity was right' using errcode = 'invalid_parameter_value'; end if;
  if not (coalesce(p_tags, '{}') <@ array['on_time', 'clean_kitchen', 'followed_recipe']) then raise exception 'choose from the tags shown' using errcode = 'invalid_parameter_value'; end if;
  if c is not null and char_length(c) > 500 then raise exception 'keep your comment under 500 characters' using errcode = 'invalid_parameter_value'; end if;
  s := mymeal.served_at(p_meal);
  if s is null then raise exception 'your cook has not served this meal yet' using errcode = 'check_violation'; end if;
  if now() - s > interval '48 hours' then raise exception 'this can no longer be changed here' using errcode = 'check_violation'; end if;

  -- the cook who served it; if that is not recorded, the cook assigned now
  select e.actor_id into k from mymeal.meal_status_events e where e.meal_id = p_meal and e.status = 'served' order by e.created_at desc limit 1;
  if k is null then
    select a.cook_id into k from mymeal.assignments a
      where a.household_id = v.household_id and a.status in ('accepted', 'active') order by a.created_at desc, a.id limit 1;
  end if;
  insert into mymeal.meal_ratings (meal_id, household_id, cook_id, taste, quantity, tags, comment)
    values (p_meal, v.household_id, k, p_taste, p_quantity, coalesce(p_tags, '{}'), c)
    on conflict (meal_id) do update set taste = excluded.taste, quantity = excluded.quantity, tags = excluded.tags,
      comment = excluded.comment, updated_at = now();

  report := c is not null and c ~* '\m(peanuts?|nuts?|almonds?|cashews?|shellfish|prawns?|shrimp|fish|eggs?|milk|dairy|lactose|wheat|gluten|soy|sesame|reaction|rash|itch(y|ing)?|vomit(ed|ing)?|threw up|sick|nausea|nauseous|diarrh?oea|ill|allerg(y|ic|ies)|swelling|swollen|hives|breathing|anaphyla\w*)\M';
  if report and not exists (
    select 1 from mymeal.complaints x
    where x.household_id = v.household_id and x.type = 'allergy_safety' and x.status = 'open' and x.detail = c
  ) then
    insert into mymeal.complaints (household_id, cook_id, type, priority, detail, in_safety_log, opened_by)
      values (v.household_id, k, 'allergy_safety', 'safety', c, true, auth.uid());
  end if;
  return report;
end;
$$;
revoke all on function mymeal.rate_meal(uuid, integer, text, text[], text) from public, anon;
grant execute on function mymeal.rate_meal(uuid, integer, text, text[], text) to authenticated;
