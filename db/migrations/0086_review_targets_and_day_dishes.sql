-- The plan review also returns each person's measurements and each serving's protein, so the screen can compare the plan with
-- their targets (same readers as before). Operations today may also read what is planned to be cooked on a day.
create or replace function mymeal.admin_review_plan(p_plan uuid) returns jsonb
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare p mymeal.meal_plans; v_role text;
begin
  if not mymeal.can('read_health') then raise exception 'not allowed to review plans' using errcode = 'insufficient_privilege'; end if;
  select * into p from mymeal.meal_plans where id = p_plan and status = 'pending_dietitian_review';
  if not found then raise exception 'no plan waiting for review with that id' using errcode = 'no_data_found'; end if;
  select coalesce(admin_role, role) into v_role from mymeal.users where id = auth.uid();
  insert into mymeal.audit_log (actor_id, actor_role, actor_kind, subject_household_id, action, reason)
  values (auth.uid(), v_role, 'admin', p.household_id, 'review_plan', 'Flagged plan review');
  return jsonb_build_object(
    'planId', p.id, 'code', mymeal.household_code(p.household_id), 'startDate', p.start_date, 'endDate', p.end_date,
    'changedAt', p.last_change_at, 'reasons', to_jsonb(p.reasons),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('name', hp.name, 'diet', hp.diet, 'born', hp.birth_date, 'ageYears', hp.age_years,
        'conditions', to_jsonb(hp.conditions || hp.unmapped_conditions), 'medicines', to_jsonb(hp.medicines),
        'pregnant', hp.pregnant, 'breastfeeding', hp.breastfeeding,
        'body', jsonb_build_object('sex', hp.sex, 'heightCm', hp.height_cm, 'weightKg', hp.weight_kg, 'activity', hp.activity, 'goal', hp.goal, 'pace', hp.pace_kg_per_week),
        'allergies', (select coalesce(jsonb_agg(a.allergen || ' (' || a.severity || ')'), '[]') from mymeal.allergies a where a.profile_id = hp.id))
        order by hp.created_at), '[]') from mymeal.health_profiles hp where hp.household_id = p.household_id),
    'meals', (select coalesce(jsonb_agg(jsonb_build_object('date', m.slot_date, 'meal', m.slot, 'dish', r.name,
        'lines', (select coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'grams', ri.grams) order by ri.grams desc, i.name), '[]')
                    from mymeal.recipe_ingredients ri join mymeal.ingredients i on i.id = ri.ingredient_id where ri.recipe_id = m.recipe_id),
        'eaters', (select coalesce(jsonb_agg(jsonb_build_object('name', hp.name, 'portion', e.portion,
                      'protein', (select round(coalesce(sum(ri.grams * i.protein_per_100g), 0) / 100 * e.portion)
                         from mymeal.recipe_ingredients ri join mymeal.ingredients i on i.id = ri.ingredient_id where ri.recipe_id = m.recipe_id),
                      'kcal',
                      (select round(coalesce(sum(ri.grams * i.kcal_per_100g), 0) / 100 * e.portion)
                         from mymeal.recipe_ingredients ri join mymeal.ingredients i on i.id = ri.ingredient_id where ri.recipe_id = m.recipe_id))
                      order by hp.created_at, hp.name), '[]')
                    from mymeal.meal_eaters e join mymeal.health_profiles hp on hp.id = e.profile_id where e.meal_id = m.id))
        order by m.slot_date, m.slot), '[]')
      from mymeal.meals m left join mymeal.recipes r on r.id = m.recipe_id where m.plan_id = p.id and m.status <> 'skipped'),
    'flags', (select coalesce(jsonb_agg(jsonb_build_object('rule', v.rule_id, 'outcome', v.outcome, 'ingredient', v.ingredient) order by v.created_at), '[]')
      from mymeal.validation_log v where v.plan_id = p.id and v.outcome in ('blocked', 'escalated')));
end;
$$;

create function mymeal.admin_day_dishes(p_date date) returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.can('assign_cooks') then raise exception 'not allowed to see the day' using errcode = 'insufficient_privilege'; end if;
  return (select coalesce(jsonb_agg(d), '[]') from (
    select p.household_id as "householdId", m.slot as meal, string_agg(distinct r.name, ', ') as dish
    from mymeal.meals m
    join mymeal.meal_plans p on p.id = m.plan_id and p.status in ('confirmed', 'in_progress')
    join mymeal.recipes r on r.id = m.recipe_id
    where m.slot_date = p_date and m.status <> 'skipped'
    group by p.household_id, m.slot) d);
end;
$$;
revoke all on function mymeal.admin_day_dishes(date) from public, anon;
grant execute on function mymeal.admin_day_dishes(date) to authenticated, service_role;
