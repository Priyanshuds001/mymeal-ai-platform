-- A reaction written in a rating must reach the safety log. The complaints insert trigger sets in_safety_log to false, so 0035's
-- insert with true was lost. Tested by db/tests/consumption.test.sql (AC-EAT-11).
create or replace function mymeal.rate_meal(p_meal uuid, p_taste integer, p_quantity text, p_tags text[], p_comment text default null, p_cook_stars integer default null)
returns boolean
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  m mymeal.meals;
  v mymeal.meal_plans;
  s timestamptz;
  c text := nullif(btrim(coalesce(p_comment, '')), '');
  k uuid;
  report boolean;
  v_complaint uuid;
begin
  select * into m from mymeal.meals where id = p_meal;
  if not found then raise exception 'meal not found' using errcode = 'no_data_found'; end if;
  v := mymeal.plan_for_owner(m.plan_id);
  if p_taste is null or p_taste not between 1 and 5 then raise exception 'choose 1 to 5 stars' using errcode = 'invalid_parameter_value'; end if;
  if p_quantity is null or p_quantity not in ('too_little', 'just_right', 'too_much') then raise exception 'say whether the quantity was right' using errcode = 'invalid_parameter_value'; end if;
  if not (coalesce(p_tags, '{}') <@ array['on_time', 'clean_kitchen', 'followed_recipe']) then raise exception 'choose from the tags shown' using errcode = 'invalid_parameter_value'; end if;
  if c is not null and char_length(c) > 500 then raise exception 'keep your comment under 500 characters' using errcode = 'invalid_parameter_value'; end if;
  if p_cook_stars is not null and p_cook_stars not between 1 and 5 then raise exception 'choose 1 to 5 stars for your cook' using errcode = 'invalid_parameter_value'; end if;
  s := mymeal.served_at(p_meal);
  if s is null then raise exception 'your cook has not served this meal yet' using errcode = 'check_violation'; end if;
  if now() - s > interval '48 hours' then raise exception 'this can no longer be changed here' using errcode = 'check_violation'; end if;

  -- the cook who served it; if that is not recorded, the cook assigned now
  select e.actor_id into k from mymeal.meal_status_events e where e.meal_id = p_meal and e.status = 'served' order by e.created_at desc limit 1;
  if k is null then
    select a.cook_id into k from mymeal.assignments a
      where a.household_id = v.household_id and a.status in ('accepted', 'active') order by a.created_at desc, a.id limit 1;
  end if;
  insert into mymeal.meal_ratings (meal_id, household_id, cook_id, taste, quantity, tags, comment, cook_stars)
    values (p_meal, v.household_id, k, p_taste, p_quantity, coalesce(p_tags, '{}'), c, p_cook_stars)
    on conflict (meal_id) do update set taste = excluded.taste, quantity = excluded.quantity, tags = excluded.tags,
      comment = excluded.comment, cook_stars = excluded.cook_stars, updated_at = now();

  report := mymeal.looks_like_reaction(c);
  if report and not exists (
    select 1 from mymeal.complaints x
    where x.household_id = v.household_id and x.type = 'allergy_safety' and x.status = 'open' and x.detail = c
  ) then
    insert into mymeal.complaints (household_id, cook_id, type, detail, opened_by)
      values (v.household_id, k, 'allergy_safety', c, auth.uid())
      returning id into v_complaint;
    -- the insert trigger clears in_safety_log, so it is set afterwards
    update mymeal.complaints set in_safety_log = true where id = v_complaint;
  end if;
  return report;
end;
$$;
