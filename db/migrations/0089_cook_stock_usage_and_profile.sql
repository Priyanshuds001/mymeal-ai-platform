-- Cook app fixes from manual testing: what a visit used comes off the home's stock, the schedule names each home,
-- a job request shows sample dishes, and a cook can edit their own profile.

create table mymeal.stock_usage (
  meal_id uuid not null references mymeal.meals (id) on delete cascade,
  ingredient_id text not null references mymeal.ingredients (id),
  household_id uuid not null references mymeal.households (id) on delete cascade,
  grams numeric not null check (grams >= 0),
  cook_id uuid references mymeal.users (id) on delete set null,
  used_at timestamptz not null default clock_timestamp(),
  primary key (meal_id, ingredient_id)
);
create index on mymeal.stock_usage (household_id, ingredient_id, used_at);
create index on mymeal.stock_usage (ingredient_id);
create index on mymeal.stock_usage (cook_id);
alter table mymeal.stock_usage enable row level security; -- read and written only through the functions below
create policy active_only on mymeal.stock_usage as restrictive for all to authenticated using ((select mymeal.is_active()));

-- The ticked ingredients of today's visit are what was used. Confirming again replaces the earlier answer.
create function mymeal.cook_confirm_ingredients(p_meal uuid, p_items text[]) returns integer
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare m mymeal.meals; v_home uuid; v_total numeric; v_n integer;
begin
  perform mymeal.cook_guard();
  select household_id into v_home from mymeal.cook_meals(auth.uid(), mymeal.india_today()) x where x.meal_id = p_meal;
  if v_home is null then raise exception 'you can confirm the list on the day of the visit' using errcode = 'insufficient_privilege'; end if;
  select * into m from mymeal.meals where id = p_meal for update;
  if p_items is null or cardinality(p_items) > 100 or exists (
       select 1 from unnest(p_items) i where not exists (select 1 from mymeal.recipe_ingredients ri where ri.recipe_id = m.recipe_id and ri.ingredient_id = i)) then
    raise exception 'the list is not valid' using errcode = 'invalid_parameter_value';
  end if;
  select coalesce(sum(portion), 0) into v_total from mymeal.meal_eaters where meal_id = p_meal;
  delete from mymeal.stock_usage where meal_id = p_meal;
  insert into mymeal.stock_usage (meal_id, ingredient_id, household_id, grams, cook_id)
  select p_meal, ri.ingredient_id, v_home, round(ri.grams * v_total), auth.uid()
  from mymeal.recipe_ingredients ri where ri.recipe_id = m.recipe_id and ri.ingredient_id = any (p_items);
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- What the home bought (ticked on the list it sent), what was used today, and what is left of the bought amount.
create function mymeal.cook_home_stock(p_meal uuid) returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
declare v_today date := mymeal.india_today(); v_home uuid; v_list mymeal.grocery_lists;
begin
  perform mymeal.cook_guard();
  select x.household_id into v_home from mymeal.meals m, lateral mymeal.cook_meals(auth.uid(), m.slot_date) x
  where m.id = p_meal and x.meal_id = p_meal and m.slot_date between v_today - 1 and v_today + 1;
  if v_home is null then raise exception 'this visit is not yours' using errcode = 'insufficient_privilege'; end if;
  select * into v_list from mymeal.grocery_lists where household_id = v_home and sent_to_cook_at is not null order by sent_to_cook_at desc limit 1;
  return (with bought as (
      select ingredient_id, sum(grams) as grams from mymeal.grocery_items where list_id = v_list.id and state = 'ready' group by ingredient_id),
    used as (
      select ingredient_id,
             sum(grams) filter (where (used_at at time zone 'Asia/Kolkata')::date = v_today) as today,
             sum(grams) filter (where used_at >= v_list.created_at) as since
      from mymeal.stock_usage where household_id = v_home group by ingredient_id)
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', g.id, 'name', g.name, 'bought', b.grams, 'usedToday', coalesce(u.today, 0),
        'left', case when b.grams > 0 then greatest(b.grams - coalesce(u.since, 0), 0) end) order by g.name), '[]')
    from bought b full join used u using (ingredient_id) join mymeal.ingredients g on g.id = ingredient_id);
end;
$$;

create or replace function mymeal.cook_schedule(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
declare v_today date := mymeal.india_today(); v_days jsonb;
begin
  perform mymeal.cook_guard();
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 41 or p_from < v_today - 62 or p_to > v_today + 120 then
    raise exception 'those days are not available' using errcode = 'invalid_parameter_value';
  end if;
  select jsonb_agg(jsonb_build_object(
      'day', d.day,
      'leave', (select l.status from mymeal.cook_leave l where l.cook_id = auth.uid() and l.day = d.day and l.status <> 'declined'),
      'visits', (select coalesce(jsonb_agg(v.item order by v.start, v.slot), '[]') from (
          select c.visit_start as start, m.slot, jsonb_build_object('mealId', m.id, 'jobId', null, 'slot', m.slot, 'visitStart', c.visit_start,
              'householdId', c.household_id, 'code', mymeal.household_code(c.household_id), 'area', h.area, 'accepted', true, 'home', h.name, 'status', m.status,
              'people', (select count(*) from mymeal.meal_eaters e where e.meal_id = m.id),
              'upvas', mymeal.fasting_on(c.household_id, d.day) <> '[]'::jsonb) as item
          from mymeal.cook_meals(auth.uid(), d.day) c join mymeal.meals m on m.id = c.meal_id join mymeal.households h on h.id = c.household_id
          union all
          select a.visit_start, s.slot, jsonb_build_object('mealId', null, 'jobId', a.id, 'slot', s.slot, 'visitStart', a.visit_start,
              'householdId', null, 'code', mymeal.household_code(a.household_id), 'area', h.area, 'accepted', false, 'home', null, 'status', null,
              'people', (select count(*) from mymeal.health_profiles hp where hp.household_id = a.household_id), 'upvas', false)
          from mymeal.assignments a join mymeal.households h on h.id = a.household_id, unnest(a.meals) s(slot)
          where a.cook_id = auth.uid() and a.status = 'requested' and a.start_date <= d.day and coalesce(a.end_date, 'infinity') >= d.day
        ) v)
    ) order by d.day)
  into v_days
  from (select g::date as day from generate_series(p_from, p_to, interval '1 day') g) d;
  return v_days;
end;
$$;

create or replace function mymeal.cook_jobs() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  perform mymeal.cook_guard();
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', a.id, 'status', a.status, 'code', mymeal.household_code(a.household_id), 'area', h.area,
      'name', case when a.status in ('accepted', 'active') then h.name end,
      'people', (select count(*) from mymeal.health_profiles hp where hp.household_id = h.id),
      'meals', a.meals, 'start', a.start_date, 'end', a.end_date, 'visitStart', a.visit_start, 'visitEnd', a.visit_end,
      'diets', (select coalesce(jsonb_agg(distinct hp.diet), '[]') from mymeal.health_profiles hp where hp.household_id = h.id and hp.diet is not null),
      'avoid', mymeal.avoid_list(h.id),
      'dishes', (select coalesce(jsonb_agg(d.name), '[]') from (
          select distinct r.name from mymeal.meal_plans p join mymeal.meals m on m.plan_id = p.id join mymeal.recipes r on r.id = m.recipe_id
          where p.household_id = h.id and p.status in ('confirmed', 'in_progress') order by r.name limit 3) d),
      'fasting', exists (select 1 from mymeal.fasting_days f join mymeal.health_profiles hp on hp.id = f.profile_id where hp.household_id = h.id and f.status = 'active')
    ) order by a.start_date, a.id), '[]')
    from mymeal.assignments a join mymeal.households h on h.id = a.household_id
    where a.cook_id = auth.uid() and a.status in ('requested', 'accepted', 'active', 'paused', 'completed') and (a.status = 'completed' or coalesce(a.end_date, 'infinity') >= mymeal.india_today()));
end;
$$;

-- A cook's own details. Name and phone stay with the admin team: the name is what they sign in with.
create function mymeal.update_my_cook_profile(p_area text, p_years integer, p_languages text[], p_cuisines text[], p_skills text[]) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  perform mymeal.cook_guard();
  if char_length(btrim(coalesce(p_area, ''))) not between 1 and 60 or p_years is null or p_years not between 0 and 60
     or p_languages is null or cardinality(p_languages) not between 1 and 10
     or p_cuisines is null or cardinality(p_cuisines) not between 1 and 12
     or p_skills is null or cardinality(p_skills) > 12
     or exists (select 1 from unnest(p_languages || p_cuisines || p_skills) x where x is null or char_length(btrim(x)) not between 1 and 40) then
    raise exception 'check your area, experience, languages and cuisines' using errcode = 'invalid_parameter_value';
  end if;
  update mymeal.cook_profiles set area = btrim(p_area), experience_years = p_years, languages = p_languages, cuisines = p_cuisines, skills = p_skills
  where user_id = auth.uid();
  perform mymeal.audit_auth('cook_profile_edit', auth.uid(), '{}'::jsonb);
end;
$$;

revoke execute on function mymeal.cook_confirm_ingredients(uuid, text[]), mymeal.cook_home_stock(uuid),
  mymeal.update_my_cook_profile(text, integer, text[], text[], text[]) from public, anon;
grant execute on function mymeal.cook_confirm_ingredients(uuid, text[]), mymeal.cook_home_stock(uuid),
  mymeal.update_my_cook_profile(text, integer, text[], text[], text[]) to authenticated, service_role;
