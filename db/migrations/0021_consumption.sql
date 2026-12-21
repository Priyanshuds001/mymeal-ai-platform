-- Spec 009 part A: confirming what was eaten and rating a meal.
-- 1. consumption_logs becomes append-only and is written only by confirm_meal(), which checks the meal is the caller's, was served, is eaten by
--    that person, and is inside the 48 hour change window (AC-EAT-01, 06, 07). The newest row per meal and person is the one that counts.
-- 2. meal_ratings: one rating per meal, written only by rate_meal(); the cook never reads it (AC-EAT-10, 11).
-- 3. An allergy or reaction word in a comment opens a safety complaint in the admin queue (AC-EAT-11).

-- ---------- confirmations ----------
drop policy consumption_owner on mymeal.consumption_logs;
create policy consumption_owner_select on mymeal.consumption_logs for select to authenticated
  using (profile_id in (select id from mymeal.health_profiles));
revoke insert, update, delete on mymeal.consumption_logs from authenticated;

create trigger consumption_logs_append_only before update or delete on mymeal.consumption_logs
  for each row execute function mymeal.forbid_change();

-- when the cook served the meal: the newest 'served' event
create function mymeal.served_at(p_meal uuid) returns timestamptz
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select max(created_at) from mymeal.meal_status_events where meal_id = p_meal and status = 'served'
$$;
revoke all on function mymeal.served_at(uuid) from public, anon;

create function mymeal.confirm_meal(
  p_meal uuid, p_profile uuid, p_outcome text,
  p_kcal numeric default null, p_protein numeric default null, p_carbs numeric default null, p_fat numeric default null
) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  m mymeal.meals;
  v mymeal.meal_plans;
  s timestamptz;
begin
  if p_outcome not in ('full', 'partial', 'skipped') then
    raise exception 'choose Ate it, Partly or Skipped' using errcode = 'invalid_parameter_value';
  end if;
  select * into m from mymeal.meals where id = p_meal;
  if not found then raise exception 'meal not found' using errcode = 'no_data_found'; end if;
  v := mymeal.plan_for_owner(m.plan_id);                       -- refuses a meal that is not the caller's household's
  if not exists (select 1 from mymeal.meal_eaters where meal_id = p_meal and profile_id = p_profile) then
    raise exception 'that person does not eat this meal' using errcode = 'invalid_parameter_value';
  end if;
  if m.status not in ('served', 'confirmed_eaten', 'partially_eaten', 'skipped', 'unconfirmed') then
    raise exception 'your cook has not served this meal yet' using errcode = 'check_violation';
  end if;
  s := mymeal.served_at(p_meal);
  if s is null then raise exception 'your cook has not served this meal yet' using errcode = 'check_violation'; end if;
  if now() - s > interval '48 hours' then
    raise exception 'this can no longer be changed here' using errcode = 'check_violation';
  end if;
  if p_outcome = 'skipped' then
    p_kcal := 0; p_protein := 0; p_carbs := 0; p_fat := 0;
  elsif p_kcal is null or p_protein is null or p_carbs is null or p_fat is null
        or least(p_kcal, p_protein, p_carbs, p_fat) < 0 or p_kcal > 3000 or p_protein > 300 or p_carbs > 600 or p_fat > 300 then
    raise exception 'the figures for this meal are not valid' using errcode = 'invalid_parameter_value';
  end if;
  insert into mymeal.consumption_logs (meal_id, profile_id, outcome, source, kcal, protein_g, carbs_g, fat_g, logged_at)
    values (p_meal, p_profile, p_outcome, 'verified', p_kcal, p_protein, p_carbs, p_fat, clock_timestamp());
end;
$$;
revoke all on function mymeal.confirm_meal(uuid, uuid, text, numeric, numeric, numeric, numeric) from public, anon;
grant execute on function mymeal.confirm_meal(uuid, uuid, text, numeric, numeric, numeric, numeric) to authenticated;

-- ---------- ratings ----------
create table mymeal.meal_ratings (
  meal_id uuid primary key references mymeal.meals (id) on delete cascade,
  household_id uuid not null references mymeal.households (id) on delete cascade,
  cook_id uuid references mymeal.users (id),
  taste smallint not null check (taste between 1 and 5),
  quantity text not null check (quantity in ('too_little', 'just_right', 'too_much')),
  tags text[] not null default '{}' check (tags <@ array['on_time', 'clean_kitchen', 'followed_recipe']),
  comment text check (char_length(comment) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on mymeal.meal_ratings (household_id);
alter table mymeal.meal_ratings enable row level security;
-- the household owner and admins read; a cook never does (what cooks see of ratings is P2)
create policy meal_ratings_select on mymeal.meal_ratings for select to authenticated
  using (household_id in (select mymeal.my_households()) or mymeal.is_admin());
revoke insert, update, delete on mymeal.meal_ratings from authenticated;

create function mymeal.rate_meal(p_meal uuid, p_taste integer, p_quantity text, p_tags text[], p_comment text default null)
returns boolean   -- true when the comment was treated as an allergy report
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
  if p_quantity not in ('too_little', 'just_right', 'too_much') then raise exception 'say whether the quantity was right' using errcode = 'invalid_parameter_value'; end if;
  if not (coalesce(p_tags, '{}') <@ array['on_time', 'clean_kitchen', 'followed_recipe']) then raise exception 'choose from the tags shown' using errcode = 'invalid_parameter_value'; end if;
  if c is not null and char_length(c) > 500 then raise exception 'keep your comment under 500 characters' using errcode = 'invalid_parameter_value'; end if;
  s := mymeal.served_at(p_meal);
  if s is null then raise exception 'your cook has not served this meal yet' using errcode = 'check_violation'; end if;
  if now() - s > interval '48 hours' then raise exception 'this can no longer be changed here' using errcode = 'check_violation'; end if;

  select a.cook_id into k from mymeal.assignments a
    where a.household_id = v.household_id and a.status in ('accepted', 'active') order by a.created_at desc, a.id limit 1;
  insert into mymeal.meal_ratings (meal_id, household_id, cook_id, taste, quantity, tags, comment)
    values (p_meal, v.household_id, k, p_taste, p_quantity, coalesce(p_tags, '{}'), c)
    on conflict (meal_id) do update set taste = excluded.taste, quantity = excluded.quantity, tags = excluded.tags,
      comment = excluded.comment, updated_at = now();

  report := c is not null and c ~* '\m(peanuts?|shellfish|dairy|gluten|soy|sesame|nuts|reaction|rash|vomit(ed|ing)?|ill|allerg(y|ic)|swelling|hives)\M';
  if report then
    insert into mymeal.complaints (household_id, cook_id, type, priority, detail, in_safety_log, opened_by)
      values (v.household_id, k, 'allergy_safety', 'safety', c, true, auth.uid());
  end if;
  return report;
end;
$$;
revoke all on function mymeal.rate_meal(uuid, integer, text, text[], text) from public, anon;
grant execute on function mymeal.rate_meal(uuid, integer, text, text[], text) to authenticated;
