-- Spec 029: meals held by a change to health answers are checked again by the server, and the safe ones go back to the cook.

-- the hold rule of mymeal.cook_meals (0059), consent aside
create function mymeal.meal_held(p_meal uuid) returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select exists (
    select 1 from mymeal.meals m join mymeal.meal_plans p on p.id = m.plan_id
    where m.id = p_meal and p.open_unsafe_flags > 0
      and m.slot_date >= mymeal.india_today()
      and m.status not in ('served', 'confirmed_eaten', 'partially_eaten', 'unconfirmed', 'skipped')
      and (m.checked_at is null or exists (
            select 1 from mymeal.meal_eaters e join mymeal.health_profiles h on h.id = e.profile_id
            where e.meal_id = m.id and h.health_changed_at > m.checked_at)))
$$;

-- AC-RCK-02, 05, 07: only the server marks a meal as checked, and only against the answers it read
create function mymeal.release_checked_meals(p_household uuid, p_stamp text, p_plan uuid, p_meals uuid[]) returns integer
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare m record; n integer := 0;
begin
  if not mymeal.is_service() then raise exception 'server only' using errcode = 'insufficient_privilege'; end if;
  -- every save of answers updates the household row, so a save in progress finishes first
  perform 1 from mymeal.households where id = p_household for update;
  if p_stamp is distinct from mymeal.household_health_stamp(p_household) then
    raise exception 'health information changed while meals were being checked' using errcode = 'check_violation';
  end if;
  perform 1 from mymeal.meal_plans where id = p_plan and household_id = p_household and status in ('confirmed', 'in_progress') for update;
  if not found then return 0; end if;

  for m in
    select x.id, x.slot, x.slot_date, coalesce(r.name, 'the meal') as dish
    from mymeal.meals x left join mymeal.recipes r on r.id = x.recipe_id
    where x.plan_id = p_plan and x.id = any (p_meals) and mymeal.meal_held(x.id) and not mymeal.meal_breaks_a_fast(x.id)
      and not exists (select 1 from mymeal.meal_eaters e where e.meal_id = x.id
            and coalesce((select c.action from mymeal.consent_records c where c.profile_id = e.profile_id order by c.seq desc limit 1), '') <> 'given')
    order by x.slot_date, x.slot
  loop
    update mymeal.meals set checked_at = clock_timestamp(), held_checked_at = null where id = m.id;
    -- AC-RCK-10: the dish and the day, never why
    perform mymeal.notify_cook(p_household, initcap(m.slot) || ' "' || m.dish || '" on ' || to_char(m.slot_date, 'FMDD FMMonth') || ' is ready to cook again.');
    n := n + 1;
  end loop;

  -- with nothing left held the flag is cleared, so that a later change is announced again
  if not exists (select 1 from mymeal.meals x where x.plan_id = p_plan and mymeal.meal_held(x.id)) then
    update mymeal.meal_plans set open_unsafe_flags = 0 where id = p_plan;
  end if;
  return n;
end;
$$;
revoke all on function mymeal.meal_held(uuid), mymeal.release_checked_meals(uuid, text, uuid, uuid[]) from public, anon, authenticated;
grant execute on function mymeal.release_checked_meals(uuid, text, uuid, uuid[]) to service_role;

-- AC-RCK-09: staff see today's and tomorrow's held meals by home, day and meal, and nothing about health
create or replace function mymeal.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.can('assign_cooks') then raise exception 'not allowed' using errcode = 'insufficient_privilege'; end if;
  return jsonb_build_object(
    'activeHomes', (select count(distinct household_id) from mymeal.subscriptions where status = 'active'),
    'rating', (select round(avg(taste), 1) from mymeal.meal_ratings where cook_id is not null),
    'ratings', (select count(*) from mymeal.meal_ratings where cook_id is not null),
    'held', (select coalesce(jsonb_agg(jsonb_build_object('code', mymeal.household_code(p.household_id), 'day', m.slot_date, 'slot', m.slot)
          order by m.slot_date, array_position(array['breakfast', 'lunch', 'snack', 'dinner'], m.slot)), '[]')
        from mymeal.meals m join mymeal.meal_plans p on p.id = m.plan_id
        where p.status in ('confirmed', 'in_progress') and m.slot_date <= mymeal.india_today() + 1 and mymeal.meal_held(m.id)));
end;
$$;
