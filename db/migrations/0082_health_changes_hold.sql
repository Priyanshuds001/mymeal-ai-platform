-- Spec 027 AC-SF2-03, 04 and 06.

-- ---------- AC-SF2-03: a plan made from answers that have since changed is not saved ----------
-- The server reads this before it reads the answers and sends it back with the plan. Before this, the meals of such a plan were
-- stamped as checked at the time of saving, after the change.
create function mymeal.household_health_stamp(p_household uuid) returns text
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.is_service() then raise exception 'server only' using errcode = 'insufficient_privilege'; end if;
  return md5(coalesce((select jsonb_agg(jsonb_build_array(
      to_jsonb(h),
      (select jsonb_agg(to_jsonb(a) order by a.allergen, a.typed) from mymeal.allergies a where a.profile_id = h.id),
      (select jsonb_agg(jsonb_build_array(f.kind, f.on_date, f.weekday, f.festival, f.fasting_type, f.status) order by f.kind, f.on_date, f.weekday, f.festival)
         from mymeal.fasting_days f where f.profile_id = h.id),
      (select max(c.seq) from mymeal.consent_records c where c.profile_id = h.id)) order by h.id)
    from mymeal.health_profiles h where h.household_id = p_household)::text, ''));
end;
$$;
revoke all on function mymeal.household_health_stamp(uuid) from public, anon, authenticated;
grant execute on function mymeal.household_health_stamp(uuid) to service_role;

alter function mymeal.save_generated_plan(jsonb) rename to save_generated_plan_write;
revoke all on function mymeal.save_generated_plan_write(jsonb) from public, anon, authenticated;

create function mymeal.save_generated_plan(p jsonb) returns uuid
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.is_service() then raise exception 'only the server saves a generated plan' using errcode = 'insufficient_privilege'; end if;
  -- the household row is updated by every save of answers, so a save in progress finishes first
  perform 1 from mymeal.households where id = (p ->> 'household_id')::uuid for update;
  if p ->> 'health_stamp' is not null and p ->> 'health_stamp' <> mymeal.household_health_stamp((p ->> 'household_id')::uuid) then
    raise exception 'health information changed while the plan was being made' using errcode = 'check_violation';
  end if;
  return mymeal.save_generated_plan_write(p);
end;
$$;
revoke all on function mymeal.save_generated_plan(jsonb) from public, anon, authenticated;
grant execute on function mymeal.save_generated_plan(jsonb) to service_role;

-- ---------- AC-SF2-04: a fast added after planning takes back the meals that break it ----------
-- what the meal's check time was before a fast took it away, so that cancelling the fast can give it back
alter table mymeal.meals add column held_checked_at timestamptz;

-- the fasting rules of validateMeal in lib/domain/safety.ts
create function mymeal.meal_breaks_a_fast(p_meal uuid) returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select exists (
    select 1 from mymeal.meals m
    join mymeal.meal_eaters e on e.meal_id = m.id
    join mymeal.fasting_days f on f.profile_id = e.profile_id and f.status = 'active'
      and (f.on_date = m.slot_date or (f.kind = 'weekday' and f.weekday = extract(isodow from m.slot_date)::int - 1))
    join mymeal.recipe_ingredients ri on ri.recipe_id = m.recipe_id
    join mymeal.ingredients i on i.id = ri.ingredient_id
    where m.id = p_meal and case f.fasting_type
      when 'upvas_food' then not i.upvas_allowed
      else not (i.fruit or coalesce('milk' = any (i.allergens), false)) end)
$$;

create function mymeal.apply_fasts(p_profile uuid) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare p mymeal.meal_plans; m mymeal.meals;
begin
  for p in select * from mymeal.meal_plans pl
    where pl.status not in ('rejected', 'completed') and pl.end_date >= mymeal.india_today()
      and exists (select 1 from mymeal.meals x join mymeal.meal_eaters e on e.meal_id = x.id where x.plan_id = pl.id and e.profile_id = p_profile)
  loop
    -- swaps read the plan's own list of fasting days, so later fasts are added to it (and marked, to be taken out again)
    update mymeal.meal_plans set fasting =
      coalesce((select jsonb_agg(x) from jsonb_array_elements(p.fasting) x where not (x ->> 'memberId' = p_profile::text and x ? 'added')), '[]')
      || coalesce((select jsonb_agg(distinct jsonb_build_object('memberId', p_profile, 'day', days.d - p.start_date, 'type', f.fasting_type, 'added', true))
                   from mymeal.fasting_days f
                   cross join (select p.start_date + g as d from generate_series(0, p.end_date - p.start_date) g) days
                   where f.profile_id = p_profile and f.status = 'active'
                     and (f.on_date = days.d or (f.kind = 'weekday' and f.weekday = extract(isodow from days.d)::int - 1))
                     and not p.fasting @> jsonb_build_array(jsonb_build_object('memberId', p_profile, 'day', days.d - p.start_date, 'type', f.fasting_type))), '[]')
      where id = p.id;

    for m in select x.* from mymeal.meals x join mymeal.meal_eaters e on e.meal_id = x.id
      where x.plan_id = p.id and e.profile_id = p_profile and x.slot_date >= mymeal.india_today()
        and x.status not in ('served', 'confirmed_eaten', 'partially_eaten', 'skipped')
    loop
      if mymeal.meal_breaks_a_fast(m.id) then
        if m.checked_at is not null then
          update mymeal.meals set held_checked_at = m.checked_at, checked_at = null where id = m.id;
          update mymeal.meal_plans set open_unsafe_flags = greatest(open_unsafe_flags, 1) where id = p.id;
        end if;
      elsif m.checked_at is null and m.held_checked_at is not null then
        update mymeal.meals set checked_at = m.held_checked_at, held_checked_at = null where id = m.id;
      end if;
    end loop;
  end loop;
end;
$$;

create function mymeal.fasts_changed() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  perform mymeal.apply_fasts(case when tg_op = 'DELETE' then old.profile_id else new.profile_id end);
  return null;
end;
$$;
create trigger fasting_days_hold after insert or update or delete on mymeal.fasting_days
  for each row execute function mymeal.fasts_changed();

revoke all on function mymeal.meal_breaks_a_fast(uuid), mymeal.apply_fasts(uuid), mymeal.fasts_changed() from public, anon, authenticated;

-- ---------- AC-SF2-06: a staff edit to health answers is on record ----------
-- The entry names who, whom, when and the reason, never the answers.
create or replace function mymeal.admin_save_member(p_profile uuid, p_reason text, p_basics jsonb, p_conditions text[], p_typed_conditions text[],
  p_allergies text[], p_typed_allergies text[], p_weekdays smallint[], p_dates date[], p_fasting_type text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_household uuid; v_old jsonb; v_new jsonb; v_before text; v_after text;
begin
  select household_id into v_household from mymeal.health_profiles where id = p_profile;
  v_old := mymeal.health_facts(v_household);
  select jsonb_build_array(
      (select picture from mymeal.health_picture(v_household) where profile_id = p_profile),
      (select jsonb_agg(jsonb_build_array(kind, on_date, weekday, fasting_type) order by kind, on_date, weekday) from mymeal.fasting_days where profile_id = p_profile))::text
    into v_before;
  -- the permission check is in the edit itself
  perform mymeal.admin_save_member_write(p_profile, p_reason, p_basics, p_conditions, p_typed_conditions, p_allergies,
    p_typed_allergies, p_weekdays, p_dates, p_fasting_type);
  v_new := mymeal.health_facts(v_household);
  perform set_config('mymeal.keep_health_stamp', 'on', true);
  update mymeal.health_profiles h set health_changed_at = (v_old -> h.id::text ->> 'at')::timestamptz
    where h.household_id = v_household and v_new -> h.id::text -> 'facts' = v_old -> h.id::text -> 'facts';
  perform set_config('mymeal.keep_health_stamp', '', true);
  select jsonb_build_array(
      (select picture from mymeal.health_picture(v_household) where profile_id = p_profile),
      (select jsonb_agg(jsonb_build_array(kind, on_date, weekday, fasting_type) order by kind, on_date, weekday) from mymeal.fasting_days where profile_id = p_profile))::text
    into v_after;
  if v_before is distinct from v_after then
    perform mymeal._admin_audit('edit_member_health', v_household, p_profile, p_reason);
  end if;
end;
$$;

-- fasts added before this trigger existed
select mymeal.apply_fasts(f.profile_id) from (select distinct profile_id from mymeal.fasting_days where status = 'active') f;
