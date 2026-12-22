-- Spec 026 AC-SF-06: a condition, pregnancy or breastfeeding added after planning, or an age that becomes under 18, holds the
-- plan for a dietitian as a new medicine does (0056). Before this, a meal swap could take such a change to the cook unreviewed.

-- the same reasons as requiresDietitianReview in lib/domain/safety.ts
create function mymeal.profile_review_reasons(h mymeal.health_profiles) returns text[]
language sql stable set search_path = mymeal, pg_temp as $$
  select array_remove(array[
    case when cardinality(h.conditions) > 0 or cardinality(h.unmapped_conditions) > 0 then 'medical condition' end,
    case when h.pregnant then 'pregnancy' end,
    case when h.breastfeeding then 'breastfeeding' end,
    case when coalesce(extract(year from age(mymeal.india_today()::timestamp, h.birth_date::timestamp))::int, h.age_years) < 18 then 'child' end
  ], null)
$$;

create function mymeal.hold_plan_for_health(p_plan uuid, p_reasons text[]) returns void
language sql security definer set search_path = mymeal, pg_temp as $$
  update mymeal.meal_plans set
    medical_flag = true,
    held_from = coalesce(held_from, case when status in ('confirmed', 'in_progress') then status end),
    status = 'pending_dietitian_review',
    last_change_at = clock_timestamp(),
    reasons = reasons || array(select r from unnest(p_reasons) r where not r = any (reasons))
  where id = p_plan and status not in ('rejected', 'completed')
$$;

create function mymeal.hold_on_health_change() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  v_new text[] := mymeal.profile_review_reasons(new);
  v_old text[] := mymeal.profile_review_reasons(old);
  v_add text[];
begin
  v_add := array(select r from unnest(v_new) r where not r = any (v_old));
  -- another condition for someone who already had one; re-typing the same words is no change
  if not array(select lower(btrim(c)) from unnest(new.conditions || new.unmapped_conditions) c)
         <@ array(select lower(btrim(c)) from unnest(old.conditions || old.unmapped_conditions) c)
     and not 'medical condition' = any (v_add) then
    v_add := v_add || 'medical condition'::text;
  end if;
  if cardinality(v_add) > 0 then
    perform mymeal.hold_plan_for_health(p.id, v_add) from mymeal.meal_plans p
      where p.status not in ('rejected', 'completed') and p.end_date >= mymeal.india_today()
        and exists (select 1 from mymeal.meals m join mymeal.meal_eaters e on e.meal_id = m.id
                    where m.plan_id = p.id and m.slot_date >= mymeal.india_today() and e.profile_id = new.id);
  end if;
  return null;
end;
$$;
create trigger health_profiles_health_hold after update of conditions, unmapped_conditions, pregnant, breastfeeding, birth_date, age_years
  on mymeal.health_profiles for each row execute function mymeal.hold_on_health_change();

-- a plan saved without the reason (a change saved while it was being made) is held too
create function mymeal.hold_new_eater_health() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  perform mymeal.hold_plan_for_health(p.id, mymeal.profile_review_reasons(h))
    from mymeal.meals m
    join mymeal.meal_plans p on p.id = m.plan_id
    join mymeal.health_profiles h on h.id = new.profile_id
    where m.id = new.meal_id and not mymeal.profile_review_reasons(h) <@ p.reasons;
  return null;
end;
$$;
create trigger meal_eaters_health_hold after insert on mymeal.meal_eaters
  for each row execute function mymeal.hold_new_eater_health();

-- A change that only the dietitian has to weigh must not mark the meals unchecked, or their approval could never release the
-- week. Conditions, pregnancy and breastfeeding change no food rule; a written allergy does (AC-SF-03), so it still counts.
create or replace function mymeal.health_facts(p_household uuid) returns jsonb
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select coalesce(jsonb_object_agg(h.id, jsonb_build_object('at', h.health_changed_at, 'facts', jsonb_build_array(
    to_jsonb(h) - '{medicines,health_changed_at,conditions,unmapped_conditions,pregnant,breastfeeding}'::text[],
    array(select c from unnest(h.unmapped_conditions) c where c ~* '(allerg|intoleran|c?oeliac|celiac|anaphyla|gluten[ -]sensitiv)' order by c),
    (select coalesce(jsonb_agg(jsonb_build_array(a.allergen, a.severity, a.typed, a.confirmed) order by a.allergen, a.typed), '[]')
       from mymeal.allergies a where a.profile_id = h.id)))), '{}')
  from mymeal.health_profiles h where h.household_id = p_household
$$;

revoke all on function mymeal.profile_review_reasons(mymeal.health_profiles), mymeal.hold_plan_for_health(uuid, text[]),
  mymeal.hold_on_health_change(), mymeal.hold_new_eater_health() from public, anon, authenticated;
