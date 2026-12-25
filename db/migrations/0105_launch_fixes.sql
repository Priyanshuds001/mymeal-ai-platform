-- Four fixes from the launch audit. Tested by db/tests/launch_fixes.test.sql.

-- 1. AC-PLN-44: opening a plan went through every dish of every home and asked "is this person staff?" for each one. Now the question is
-- asked once for the whole read, and dishes are looked up from the meals this person may see. Who sees what does not change.
alter policy recipes_select on mymeal.recipes
  using (id in (select m.recipe_id from mymeal.meals m) or (select mymeal.is_admin()) or (select mymeal.my_role()) = 'dietitian');
alter policy recipes_write on mymeal.recipes
  using ((select mymeal.is_admin(array['super_admin', 'ai_quality'])))
  with check ((select mymeal.is_admin(array['super_admin', 'ai_quality'])));
alter policy recipe_ingredients_write on mymeal.recipe_ingredients
  using ((select mymeal.is_admin(array['super_admin', 'ai_quality'])))
  with check ((select mymeal.is_admin(array['super_admin', 'ai_quality'])));

-- every read of a meal looks through the plans, so these had the same cost for each plan and each consent record
alter policy plans_select on mymeal.meal_plans
  using (household_id in (select mymeal.my_households()) or (select mymeal.is_admin(array['super_admin', 'operations', 'ai_quality'])) or (select mymeal.my_role()) = 'dietitian');
alter policy consent_select on mymeal.consent_records
  using (household_id in (select mymeal.my_households()) or (select mymeal.is_admin(array['super_admin'])));

create function pg_temp.patch(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_fn); n text := replace(pg_get_functiondef(p_fn), p_old, p_new);
begin
  if n = d then raise exception '% was not changed', p_fn; end if;
  execute n;
end $$;

-- 2. AC-ADM-39: when no safe plan is possible no plan row exists, so the home is only in the log entry's details.
select pg_temp.patch('mymeal.admin_safety()', 'case when p.household_id is null then null else mymeal.household_code(p.household_id) end',
  'mymeal.household_code(coalesce(p.household_id, case when v.detail ->> ''householdId'' ~ ''^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'' then (v.detail ->> ''householdId'')::uuid end))');
-- listed until the home has a newer plan; a home that was deleted or erased has nobody waiting
select pg_temp.patch('mymeal.admin_queue()', '''plansWaiting''', '''noPlan'', case when v_ops then (select coalesce(jsonb_agg(jsonb_build_object(
        ''householdId'', h.id, ''code'', mymeal.household_code(h.id), ''at'', x.at) order by x.at), ''[]'')
      from (select v.detail ->> ''householdId'' as home, max(v.created_at) as at from mymeal.validation_log v
            where v.rule_id = ''GENERATION_REJECTED'' and v.plan_id is null and v.created_at > now() - interval ''30 days'' group by 1) x
      join mymeal.households h on h.id::text = x.home
      where not exists (select 1 from mymeal.meal_plans p where p.household_id = h.id and p.created_at > x.at)
        and exists (select 1 from mymeal.health_profiles hp where hp.household_id = h.id)
        and not mymeal.home_stays_deleted(h.id)) else ''[]''::jsonb end,
    ''plansWaiting''');

-- 3. AC-ADM-14: two staff members booking one cook at the same moment both passed the clash check, because neither could see the other's
-- unsaved booking. Bookings of the same cook now wait for each other, until the end of the transaction.
create function mymeal.lock_cook_bookings(p_cook uuid) returns void
language sql volatile security definer set search_path = mymeal, pg_temp as $$
  select pg_advisory_xact_lock(hashtextextended('cook_bookings:' || p_cook::text, 0))
$$;
revoke all on function mymeal.lock_cook_bookings(uuid) from public, anon, authenticated;

select pg_temp.patch('mymeal.assign_cook(uuid, uuid, text)', 'if exists (select 1 from mymeal.assignments o
             where o.cook_id = p_cook', 'perform mymeal.lock_cook_bookings(p_cook);
  if exists (select 1 from mymeal.assignments o
             where o.cook_id = p_cook');
select pg_temp.patch('mymeal.change_for_day(uuid, date, uuid, text)', 'if v_reason = '''' and exists (select 1 from mymeal.assignments o',
  'perform mymeal.lock_cook_bookings(p_cook);
  -- already covering another home at that time on that day
  if v_reason = '''' and exists (select 1 from mymeal.assignment_overrides x join mymeal.assignments o on o.id = x.assignment_id
                               where x.cook_id = p_cook and x.day = p_day and o.id <> a.id and o.status in (''requested'', ''accepted'', ''active'', ''paused'')
                                 and o.visit_start < a.visit_end and a.visit_start < o.visit_end) then
    raise exception ''clash: cook_busy'' using errcode = ''check_violation'';
  end if;
  if v_reason = '''' and exists (select 1 from mymeal.assignments o');
-- checked again when the cook accepts, for double bookings made before this update. A clash staff allowed with a reason is in the audit log.
select pg_temp.patch('mymeal.respond_assignment(uuid, boolean, text)', 'if p_accept then', 'if p_accept then
    perform mymeal.lock_cook_bookings(a.cook_id);
    if exists (select 1 from mymeal.assignments o
               where o.cook_id = a.cook_id and o.id <> a.id and o.status in (''accepted'', ''active'', ''paused'')
                 and o.start_date <= coalesce(a.end_date, ''infinity'') and a.start_date <= coalesce(o.end_date, ''infinity'')
                 and o.visit_start < a.visit_end and a.visit_start < o.visit_end
                 and not exists (select 1 from mymeal.audit_log l
                                 where l.action = ''assign_cook'' and l.subject_user_id = a.cook_id and l.details ->> ''assignment'' in (a.id::text, o.id::text)
                                   and l.details -> ''clashes'' ? ''cook_busy'' and l.details ->> ''override_reason'' is not null)) then
      raise exception ''you already cook for another home at that time, so decline this one or ask our team'' using errcode = ''check_violation'';
    end if;');

-- a paused home keeps its cook and the hour, because resuming makes the booking active again without asking (0060). Staff can still give the
-- hour away with a reason. This changes both checks in assign_cook: the cook is busy, and the home already has a cook.
select pg_temp.patch(f, 'o.status in (''requested'', ''accepted'', ''active'')', 'o.status in (''requested'', ''accepted'', ''active'', ''paused'')')
  from unnest(array['mymeal.assign_cook(uuid, uuid, text)', 'mymeal.change_for_day(uuid, date, uuid, text)']::regprocedure[]) f;

-- a leave replacement had no way to give that reason. The old three inputs still work.
select pg_temp.patch('mymeal.cover_cook_leave(uuid, uuid, uuid)', 'p_cook uuid)', 'p_cook uuid, p_reason text default null)');
drop function mymeal.cover_cook_leave(uuid, uuid, uuid);
select pg_temp.patch('mymeal.cover_cook_leave(uuid, uuid, uuid, text)', 'l.day, p_cook, null)', 'l.day, p_cook, p_reason)');
revoke all on function mymeal.cover_cook_leave(uuid, uuid, uuid, text) from public, anon;
grant execute on function mymeal.cover_cook_leave(uuid, uuid, uuid, text) to authenticated, service_role;

-- 4. AC-SUB-19: a trial is over when its own end date has passed, the same date that decides if a cook is due (meals_paid, 0068).
select pg_temp.patch('mymeal.require_service()', 'coalesce(s.period_ends_on, s.trial_ends_on) >=',
  'case when s.is_trial then s.trial_ends_on else coalesce(s.period_ends_on, s.trial_ends_on) end >=');

-- 5. AC-SUB-16: a cook who left while the home was paused cannot be made active again (0013), and that error stopped the family from resuming.
-- That booking now ends. Each meal and day that no other booking covers goes to the "needs a cook" list: from tomorrow, when service restarts,
-- or from today for a meal the pause came too late to stop and whose visit is not over. An approved cook keeps the home as before.
create function mymeal.release_paused_cooks(p_household uuid) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare a mymeal.assignments%rowtype; n integer; v_told boolean := false;
begin
  for a in select * from mymeal.assignments x where x.household_id = p_household and x.status = 'paused'
           and not exists (select 1 from mymeal.cook_profiles cp join mymeal.users u on u.id = cp.user_id
                           where cp.user_id = x.cook_id and cp.verification_status = 'approved' and u.active and u.role = 'cook'
                             and not cp.suspended and cp.removed_at is null) order by x.start_date, x.id for update loop
    update mymeal.assignments set status = 'cancelled' where id = a.id;
    insert into mymeal.assignments (household_id, status, visit_times, start_date, end_date, meals, visit_start, visit_end)
    select p_household, 'needs_assignment', a.visit_times, lower(g.days), upper(g.days) - 1, array_agg(t.m order by t.ord), a.visit_start, a.visit_end
    from (select u.m, u.ord, greatest(a.start_date, mymeal.india_today() + case when a.visit_end > (now() at time zone 'Asia/Kolkata')::time and exists (
              select 1 from mymeal.meals x join mymeal.meal_plans p on p.id = x.plan_id
              where p.household_id = p_household and p.status in ('confirmed', 'in_progress') and x.slot = u.m
                and x.slot_date = mymeal.india_today() and x.status in ('scheduled', 'cook_accepted')) then 0 else 1 end) as starts
          from unnest(a.meals) with ordinality u(m, ord)) t
    cross join lateral unnest(case when a.end_date < t.starts then '{}' else datemultirange(daterange(t.starts, a.end_date, '[]')) end - coalesce(
      (select range_agg(daterange(o.start_date, o.end_date, '[]')) from mymeal.assignments o
       where o.household_id = p_household and o.id <> a.id and t.m = any (o.meals) and (o.end_date is null or o.end_date >= o.start_date)
         and o.status in ('needs_assignment', 'requested', 'accepted', 'active', 'paused')), '{}')) g(days)
    group by g.days;
    get diagnostics n = row_count;
    v_told := v_told or n > 0;
  end loop;
  if v_told then perform mymeal.tell_home(p_household, 'Your cook is not available any more. We are arranging another one.'); end if;
end;
$$;
revoke all on function mymeal.release_paused_cooks(uuid) from public, anon, authenticated;
select pg_temp.patch('mymeal.subscription_pause_meals()', 'update mymeal.assignments set status = ''active'' where',
  'perform mymeal.release_paused_cooks(new.household_id);
    update mymeal.assignments set status = ''active'' where');

-- AC-SUB-18: a family that cancels while paused cannot resume, so the cook's hour must not stay kept. Same bookings as when staff cancel (0015).
-- A meal past its cut-off is still cooked, as when the family only pauses, so a booking that is running ends after the last such meal.
select pg_temp.patch('mymeal.subscription_pause_meals()', 'declare n integer;', 'declare n integer; v_last date;');
select pg_temp.patch('mymeal.subscription_pause_meals()', 'elsif old.status = ''paused'' and new.status = ''active'' then',
  'elsif old.status = ''paused'' and new.status = ''cancelled'' then
    select max(m.slot_date) into v_last from mymeal.meals m join mymeal.meal_plans p on p.id = m.plan_id
      where p.household_id = new.household_id and p.status in (''confirmed'', ''in_progress'') and m.slot_date >= mymeal.india_today()
        and not mymeal.before_cutoff(m.slot_date) and m.status in (''scheduled'', ''cook_accepted'', ''preparing'', ''prepared'');
    update mymeal.assignments set end_date = least(end_date, v_last)
      where household_id = new.household_id and status in (''accepted'', ''active'') and start_date <= v_last;
    update mymeal.assignments set status = ''cancelled''
      where household_id = new.household_id and not (status in (''accepted'', ''active'') and coalesce(start_date <= v_last, false))
        and status in (''needs_assignment'', ''requested'', ''accepted'', ''active'', ''paused'');
  elsif old.status = ''paused'' and new.status = ''active'' then');
-- homes that did this before this update
update mymeal.assignments a set status = 'cancelled'
  where a.status = 'paused' and exists (select 1 from mymeal.subscriptions s where s.household_id = a.household_id)
    and not exists (select 1 from mymeal.subscriptions s where s.household_id = a.household_id and s.status in ('active', 'paused'));

-- AC-SUB-18: a cancelled plan keeps its cook to the end of the days already paid for. The rule is the one that lets the family confirm a week
-- (require_service): a payment went through and the period is not over. A cancelled trial, or a plan never paid for, still ends at once.
select pg_temp.patch('mymeal.meals_paid(uuid, date)', 'coalesce(s.grace_until, s.period_ends_on + b.grace_days, p_day) >= p_day end)',
  'coalesce(s.grace_until, s.period_ends_on + b.grace_days, p_day) >= p_day end)
    or exists (select 1 from mymeal.subscriptions s where s.household_id = p_household and s.status = ''cancelled'' and s.period_ends_on >= p_day
                 and exists (select 1 from mymeal.payments p where p.subscription_id = s.id and p.status = ''captured''))');

-- AC-ADM-13: the same meal can now wait twice, before and after another cook's dates. Assigning a cook closed every waiting entry for that meal,
-- whatever its dates. Now only the days being assigned are closed, and the other days keep waiting.
select pg_temp.patch('mymeal.assign_home(uuid, jsonb, date, date, uuid, text)', 'update mymeal.assignments set meals = array_remove(meals, v_meal)',
  'insert into mymeal.assignments (household_id, plan_id, status, visit_times, start_date, end_date, meals, visit_start, visit_end)
      select w.household_id, w.plan_id, w.status, w.visit_times, lower(g.days), upper(g.days) - 1, array[v_meal], w.visit_start, w.visit_end
      from mymeal.assignments w
      cross join lateral unnest(case when w.end_date < mymeal.india_today() or p_until < p_from then ''{}''
        else datemultirange(daterange(greatest(w.start_date, mymeal.india_today()), w.end_date, ''[]'')) - datemultirange(daterange(p_from, p_until, ''[]'')) end) g(days)
      where w.household_id = p_household and w.status = ''needs_assignment'' and v_meal = any (w.meals)
        and coalesce(w.start_date, p_from) <= coalesce(p_until, ''infinity'') and coalesce(w.end_date, ''infinity'') >= p_from;
    update mymeal.assignments set meals = array_remove(meals, v_meal)');
select pg_temp.patch('mymeal.assign_home(uuid, jsonb, date, date, uuid, text)', 'where household_id = p_household and status = ''needs_assignment''',
  'where household_id = p_household and status = ''needs_assignment''
        and (end_date < mymeal.india_today() or (coalesce(start_date, p_from) <= coalesce(p_until, ''infinity'') and coalesce(end_date, ''infinity'') >= p_from))');

-- the Supabase CLI applies every migration in one session, where the next file creates this again
drop function pg_temp.patch(regprocedure, text, text);
