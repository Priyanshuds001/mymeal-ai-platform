-- Spec 019 part A (AC-MED-06, 08, 09, 10): a plan for someone taking a medicine or supplement waits for a dietitian, and the
-- database holds it, whichever path wrote the medicine or the plan. No interaction data here; nothing is blocked by this file.

-- the same rule as listedMedicines in lib/domain/medicines.ts, on normalised entries so re-typing one in another case is no change
create function mymeal.listed_medicines(p text[]) returns text[]
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce(array_agg(distinct k), '{}')
  from (select regexp_replace(lower(x), '[[:punct:][:space:]]', '', 'g') as k from unnest(p) x) t
  where k not in ('', 'none', 'nil', 'no', 'na')
$$;

-- what a held plan was, so an approval can give the cook back a week that was already confirmed
alter table mymeal.meal_plans add column held_from text check (held_from in ('confirmed', 'in_progress'));

create function mymeal.hold_plan_for_medicine(p_plan uuid) returns void
language sql security definer set search_path = mymeal, pg_temp as $$
  update mymeal.meal_plans set
    medical_flag = true,
    held_from = coalesce(held_from, case when status in ('confirmed', 'in_progress') then status end),
    status = 'pending_dietitian_review',
    last_change_at = clock_timestamp(),   -- an earlier approval, or a review opened before this, no longer counts
    reasons = case when 'medicine or supplement' = any (reasons) then reasons else reasons || 'medicine or supplement'::text end
  where id = p_plan and status not in ('rejected', 'completed')
$$;

-- every open plan with meals still to come for this person, or for everyone who lists a medicine
create function mymeal.hold_medicine_plans(p_profile uuid default null) returns void
language sql security definer set search_path = mymeal, pg_temp as $$
  select mymeal.hold_plan_for_medicine(p.id) from mymeal.meal_plans p
  where p.status not in ('rejected', 'completed') and p.end_date >= mymeal.india_today()
    and exists (select 1 from mymeal.meals m join mymeal.meal_eaters e on e.meal_id = m.id
                join mymeal.health_profiles h on h.id = e.profile_id
                where m.plan_id = p.id and m.slot_date >= mymeal.india_today()
                  and (p_profile is null or h.id = p_profile) and cardinality(mymeal.listed_medicines(h.medicines)) > 0)
$$;

-- AC-MED-08: a medicine added later
create function mymeal.hold_on_new_medicine() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.listed_medicines(new.medicines) <@ mymeal.listed_medicines(old.medicines) then
    perform mymeal.hold_medicine_plans(new.id);
  end if;
  return null;
end;
$$;
create trigger health_profiles_medicine_hold after update of medicines on mymeal.health_profiles
  for each row execute function mymeal.hold_on_new_medicine();

-- AC-MED-06: a plan saved without the flag (an older server, or a medicine saved while it was being made) is held too
create function mymeal.hold_new_eater() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  perform mymeal.hold_plan_for_medicine(p.id) from mymeal.meals m join mymeal.meal_plans p on p.id = m.plan_id
    where m.id = new.meal_id and not 'medicine or supplement' = any (p.reasons)
      and exists (select 1 from mymeal.health_profiles h where h.id = new.profile_id and cardinality(mymeal.listed_medicines(h.medicines)) > 0);
  return null;
end;
$$;
create trigger meal_eaters_medicine_hold after insert on mymeal.meal_eaters
  for each row execute function mymeal.hold_new_eater();

-- A household save rewrites every person and re-adds their allergies, which marked everyone's meals as needing a new check, so
-- an approval could never release a held week. A person is stamped only when something other than their medicines differs.
-- No food rule reads a medicine yet: Part B (the `MED` rule) has to count medicines here again.
create or replace function mymeal.stamp_health_change() returns trigger
language plpgsql set search_path = mymeal, pg_temp as $$
begin
  -- on only inside save_household_answers, while it puts an untouched person's time back
  if coalesce(current_setting('mymeal.keep_health_stamp', true), '') <> 'on' then
    new.health_changed_at := clock_timestamp();   -- never taken from the caller
  end if;
  return new;
end;
$$;

create function mymeal.health_facts(p_household uuid) returns jsonb
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select coalesce(jsonb_object_agg(h.id, jsonb_build_object('at', h.health_changed_at, 'facts', jsonb_build_array(
    to_jsonb(h) - '{medicines,health_changed_at}'::text[],
    (select coalesce(jsonb_agg(jsonb_build_array(a.allergen, a.severity, a.typed, a.confirmed) order by a.allergen, a.typed), '[]')
       from mymeal.allergies a where a.profile_id = h.id)))), '{}')
  from mymeal.health_profiles h where h.household_id = p_household
$$;

create or replace function mymeal.save_household_answers(p_household uuid, p_expected_version integer, p_answers jsonb, p_changes jsonb, p_consent jsonb)
returns integer
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  v_before jsonb;
  v_old jsonb;
  v_new jsonb;
  v_changed uuid[];
  v_version integer;
begin
  if exists (select 1 from jsonb_array_elements(coalesce(p_answers -> 'members', '[]'::jsonb)) m,
                           jsonb_array_elements(coalesce(m -> 'allergies', '[]'::jsonb)) a
             where not exists (select 1 from mymeal.allergen_tags t where t.tag = a ->> 'allergen')) then
    raise exception 'unknown allergen' using errcode = 'invalid_parameter_value';
  end if;
  select coalesce(jsonb_object_agg(profile_id, picture), '{}'::jsonb) into v_before from mymeal.health_picture(p_household);
  v_old := mymeal.health_facts(p_household);
  v_version := mymeal.save_household_answers_write(p_household, p_expected_version, p_answers, p_changes, p_consent);

  v_new := mymeal.health_facts(p_household);
  perform set_config('mymeal.keep_health_stamp', 'on', true);
  update mymeal.health_profiles h set health_changed_at = (v_old -> h.id::text ->> 'at')::timestamptz
    where h.household_id = p_household and v_new -> h.id::text -> 'facts' = v_old -> h.id::text -> 'facts';
  perform set_config('mymeal.keep_health_stamp', '', true);

  select coalesce(array_agg(profile_id), '{}') into v_changed
    from mymeal.health_picture(p_household) n where n.picture is distinct from v_before ->> n.profile_id::text;
  update mymeal.meal_plans p set open_unsafe_flags = greatest(p.open_unsafe_flags, 1)
    where p.household_id = p_household and p.status in ('confirmed', 'in_progress') and p.end_date >= mymeal.india_today()
      and exists (select 1 from mymeal.meals x join mymeal.meal_eaters e on e.meal_id = x.id
                  where x.plan_id = p.id and e.profile_id = any (v_changed));
  return v_version;
end;
$$;

-- an approval releases a held week, unless something else about these people changed or a safety flag is open
create function mymeal.release_held_plan() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if new.decision = 'approved' then
    update mymeal.meal_plans p set status = p.held_from, held_from = null
      where p.id = new.plan_id and p.status = 'pending_dietitian_review' and p.held_from is not null and p.open_unsafe_flags = 0
        and not exists (select 1 from mymeal.meals m where m.plan_id = p.id and m.status <> 'skipped'
                        and m.slot_date >= mymeal.india_today() and mymeal.meal_check_stale(m.id));
  end if;
  return null;
end;
$$;
create trigger dietitian_reviews_release after insert on mymeal.dietitian_reviews
  for each row execute function mymeal.release_held_plan();

revoke all on function mymeal.listed_medicines(text[]), mymeal.hold_plan_for_medicine(uuid), mymeal.hold_medicine_plans(uuid),
  mymeal.hold_on_new_medicine(), mymeal.hold_new_eater(), mymeal.release_held_plan(), mymeal.health_facts(uuid) from public, anon, authenticated;
grant execute on function mymeal.listed_medicines(text[]), mymeal.hold_plan_for_medicine(uuid), mymeal.hold_medicine_plans(uuid) to service_role;

-- AC-MED-10: plans that already exist
select mymeal.hold_medicine_plans();
