-- An allergy written in the household's dislikes, and the meals a home wants cooked.

-- ---------- AC-SF-03: what counts as speaking of an allergy (SPEAKS_OF_ALLERGY in lib/onboarding/allergens.ts) ----------
create function mymeal.allergy_words(p text[]) returns text[]
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce(array_agg(distinct lower(btrim(x)) order by lower(btrim(x))), '{}')
  from unnest(p) x where x ~* '(allerg|intoleran|c?oeliac|celiac|anaphyla|gluten[ -]sensitiv)'
$$;

-- a plan made before such a line changed is not saved (0082, 0090)
create or replace function mymeal.household_health_stamp(p_household uuid) returns text
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.is_service() then raise exception 'server only' using errcode = 'insufficient_privilege'; end if;
  return md5(coalesce((select jsonb_agg(jsonb_build_array(
      to_jsonb(h),
      (select jsonb_agg(to_jsonb(a) order by a.allergen, a.typed) from mymeal.allergies a where a.profile_id = h.id),
      (select jsonb_agg(jsonb_build_array(f.kind, f.on_date, f.weekday, f.festival, f.fasting_type, f.status, f.ends_at_night) order by f.kind, f.on_date, f.weekday, f.festival)
         from mymeal.fasting_days f where f.profile_id = h.id),
      (select max(c.seq) from mymeal.consent_records c where c.profile_id = h.id),
      (select to_jsonb(mymeal.allergy_words(fp.dislikes)) from mymeal.food_preferences fp where fp.profile_id = h.id)) order by h.id)
    from mymeal.health_profiles h where h.household_id = p_household)::text, ''));
end;
$$;

-- what makes a person's meals need a new check (0079)
create or replace function mymeal.health_facts(p_household uuid) returns jsonb
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select coalesce(jsonb_object_agg(h.id, jsonb_build_object('at', h.health_changed_at, 'facts', jsonb_build_array(
    to_jsonb(h) - '{medicines,health_changed_at,conditions,unmapped_conditions,pregnant,breastfeeding}'::text[],
    mymeal.allergy_words(h.unmapped_conditions),
    (select coalesce(jsonb_agg(jsonb_build_array(a.allergen, a.severity, a.typed, a.confirmed) order by a.allergen, a.typed), '[]')
       from mymeal.allergies a where a.profile_id = h.id),
    (select to_jsonb(mymeal.allergy_words(fp.dislikes)) from mymeal.food_preferences fp where fp.profile_id = h.id)))), '{}')
  from mymeal.health_profiles h where h.household_id = p_household
$$;

-- ---------- a new allergy line in either list of dislikes holds that person's confirmed meals ----------
create function mymeal.flag_eater_plans(p_profile uuid) returns void
language sql security definer set search_path = mymeal, pg_temp as $$
  update mymeal.meal_plans p set open_unsafe_flags = greatest(p.open_unsafe_flags, 1)
  where p.status in ('confirmed', 'in_progress') and p.end_date >= mymeal.india_today()
    and exists (select 1 from mymeal.meals m join mymeal.meal_eaters e on e.meal_id = m.id
                where m.plan_id = p.id and m.slot_date >= mymeal.india_today() and e.profile_id = p_profile)
$$;

create function mymeal.hold_on_home_dislikes() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_old text[] := '{}';
begin
  if tg_op = 'UPDATE' then v_old := mymeal.allergy_words(old.dislikes); end if;
  if not mymeal.allergy_words(new.dislikes) <@ v_old then
    -- the dislikes live in another table, so the person is stamped here
    update mymeal.health_profiles set health_changed_at = clock_timestamp() where id = new.profile_id;
    perform mymeal.flag_eater_plans(new.profile_id);
  end if;
  return null;
end;
$$;
create trigger food_preferences_allergy_hold after insert or update of dislikes on mymeal.food_preferences
  for each row execute function mymeal.hold_on_home_dislikes();

create function mymeal.hold_on_member_dislikes() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.allergy_words(new.dislikes) <@ mymeal.allergy_words(old.dislikes) then
    perform mymeal.flag_eater_plans(new.id);
  end if;
  return null;
end;
$$;
create trigger health_profiles_dislike_hold after update of dislikes on mymeal.health_profiles
  for each row execute function mymeal.hold_on_member_dislikes();

revoke all on function mymeal.allergy_words(text[]), mymeal.flag_eater_plans(uuid), mymeal.hold_on_home_dislikes(),
  mymeal.hold_on_member_dislikes() from public, anon, authenticated;

-- weeks already saved while the household's list was ignored
update mymeal.health_profiles h set health_changed_at = clock_timestamp()
  from mymeal.food_preferences fp where fp.profile_id = h.id and cardinality(mymeal.allergy_words(fp.dislikes)) > 0;
select mymeal.flag_eater_plans(fp.profile_id) from mymeal.food_preferences fp where cardinality(mymeal.allergy_words(fp.dislikes)) > 0;

-- ---------- a home's meals come from what the customer asked for ----------
-- Onboarding saves them in food_preferences.meal_times. admin_homes read only member_meals, which nothing writes, so a new home
-- had no meals to assign and was missing from the schedule. 0090's service dates are kept.
create or replace function mymeal.admin_homes() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.can('assign_cooks') then
    raise exception 'not allowed to see homes for assignment' using errcode = 'insufficient_privilege';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', h.id, 'code', mymeal.household_code(h.id), 'name', h.name, 'area', h.area,
      'people', (select count(*) from mymeal.health_profiles hp where hp.household_id = h.id),
      'meals', (select coalesce(jsonb_agg(distinct s.slot), '[]') from (
                  select mm.meal_slot as slot from mymeal.member_meals mm
                    join mymeal.health_profiles hp on hp.id = mm.profile_id where hp.household_id = h.id and mm.eats_at_home
                  union
                  select t.slot from mymeal.food_preferences fp
                    join mymeal.health_profiles hp on hp.id = fp.profile_id
                    cross join lateral jsonb_array_elements_text(
                      case when jsonb_typeof(fp.meal_times) = 'array' then fp.meal_times else '[]'::jsonb end) t(slot)
                    where hp.household_id = h.id and hp.is_account_holder) s
                where s.slot in ('breakfast', 'lunch', 'snack', 'dinner')),
      'diets', (select coalesce(jsonb_agg(distinct hp.diet), '[]') from mymeal.health_profiles hp where hp.household_id = h.id and hp.diet is not null),
      'avoid', mymeal.avoid_list(h.id),
      'startDate', coalesce(h.service_from, (select max(p.start_date) from mymeal.meal_plans p where p.household_id = h.id)),
      'endDate', h.service_until,
      'planKind', (select s.plan_kind from mymeal.subscriptions s where s.household_id = h.id order by s.created_at desc limit 1)
    ) order by h.name, h.id), '[]')
    from mymeal.households h
    -- a home whose service has ended and has no live assignment is not waiting for a cook
    where exists (select 1 from mymeal.assignments a where a.household_id = h.id and a.status in ('needs_assignment', 'requested', 'accepted', 'active', 'paused'))
       or not exists (select 1 from mymeal.subscriptions s where s.household_id = h.id)
       or exists (select 1 from mymeal.subscriptions s where s.household_id = h.id and s.status in ('pending_payment', 'active', 'paused')));
end;
$$;
