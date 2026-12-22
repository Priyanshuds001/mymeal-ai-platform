-- Customer-side audit fixes. Never edit this file after it is applied; add a new migration instead.

-- ---------- AC-ONB-26: a health change flags a confirmed week for the admin; only known allergen tags are stored ----------
alter function mymeal.save_household_answers(uuid, integer, jsonb, jsonb, jsonb) rename to save_household_answers_write;
revoke all on function mymeal.save_household_answers_write(uuid, integer, jsonb, jsonb, jsonb) from public, anon, authenticated;

create function mymeal.health_picture(p_household uuid) returns table (profile_id uuid, picture text)
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select h.id, concat_ws('|', h.diet, h.pregnant, h.breastfeeding, h.conditions::text, h.unmapped_conditions::text, h.medicines::text,
    (select string_agg(a.allergen, ',' order by a.allergen) from mymeal.allergies a where a.profile_id = h.id))
  from mymeal.health_profiles h where h.household_id = p_household
$$;
revoke all on function mymeal.health_picture(uuid) from public, anon, authenticated;

create function mymeal.save_household_answers(p_household uuid, p_expected_version integer, p_answers jsonb, p_changes jsonb, p_consent jsonb)
returns integer
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  v_before jsonb;
  v_changed uuid[];
  v_version integer;
begin
  if exists (select 1 from jsonb_array_elements(coalesce(p_answers -> 'members', '[]'::jsonb)) m,
                           jsonb_array_elements(coalesce(m -> 'allergies', '[]'::jsonb)) a
             where not exists (select 1 from mymeal.allergen_tags t where t.tag = a ->> 'allergen')) then
    raise exception 'unknown allergen' using errcode = 'invalid_parameter_value';
  end if;
  select coalesce(jsonb_object_agg(profile_id, picture), '{}'::jsonb) into v_before from mymeal.health_picture(p_household);
  v_version := mymeal.save_household_answers_write(p_household, p_expected_version, p_answers, p_changes, p_consent);
  select coalesce(array_agg(profile_id), '{}') into v_changed
    from mymeal.health_picture(p_household) n where n.picture is distinct from v_before ->> n.profile_id::text;
  update mymeal.meal_plans p set open_unsafe_flags = greatest(p.open_unsafe_flags, 1)
    where p.household_id = p_household and p.status in ('confirmed', 'in_progress') and p.end_date >= mymeal.india_today()
      and exists (select 1 from mymeal.meals x join mymeal.meal_eaters e on e.meal_id = x.id
                  where x.plan_id = p.id and e.profile_id = any (v_changed));
  return v_version;
end;
$$;
revoke all on function mymeal.save_household_answers(uuid, integer, jsonb, jsonb, jsonb) from public, anon;
grant execute on function mymeal.save_household_answers(uuid, integer, jsonb, jsonb, jsonb) to authenticated, service_role;

-- ---------- a reaction written in a rating: the same word list as complaints ----------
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
    insert into mymeal.complaints (household_id, cook_id, type, priority, detail, in_safety_log, opened_by)
      values (v.household_id, k, 'allergy_safety', 'safety', c, true, auth.uid());
  end if;
  return report;
end;
$$;

-- ---------- direct writes that skipped every rule; the app uses raise_complaint and start_household ----------
revoke insert on mymeal.complaints from authenticated;
revoke insert on mymeal.households from authenticated;

-- ---------- a plan made during a pause keeps those days paused ----------
create function mymeal.pause_new_meal() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if exists (select 1 from mymeal.service_pauses s join mymeal.meal_plans p on p.household_id = s.household_id
             where p.id = new.plan_id and s.cancelled_at is null and new.slot_date between s.start_date and s.end_date) then
    new.status := 'skipped';
    new.skip_reason := 'paused';
  end if;
  return new;
end;
$$;
create trigger meals_respect_pause before insert on mymeal.meals for each row execute function mymeal.pause_new_meal();
