-- Closes what the cross-app check of 2026-12-22 reproduced (specs 008, 013, 023). Tested by db/tests/access_rules.test.sql.

create function mymeal.cook_on_duty(p_cook uuid) returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select exists (select 1 from mymeal.users u join mymeal.cook_profiles cp on cp.user_id = u.id
                 where u.id = p_cook and u.active and not cp.suspended and cp.removed_at is null)
$$;

-- an ended or suspended job gives no access (the address policy reads through this)
create or replace function mymeal.cook_households(statuses text[]) returns setof uuid
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select household_id from mymeal.assignments
  where cook_id = auth.uid() and status = any (statuses) and (select mymeal.is_active())
    and coalesce(end_date, 'infinity') >= mymeal.india_today() and mymeal.cook_on_duty(auth.uid())
$$;

-- AC-RLS-02 keeps meals, recipes and special prep readable; the plan row (medical flag, reasons) no longer is
create function mymeal.cook_plan_ids() returns setof uuid
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select p.id from mymeal.meal_plans p
  where p.household_id in (select mymeal.cook_households(array['requested', 'accepted', 'active']))
    and p.status in ('confirmed', 'in_progress', 'completed')
$$;
revoke all on function mymeal.cook_plan_ids() from public, anon;
grant execute on function mymeal.cook_plan_ids() to authenticated;
alter policy meals_select on mymeal.meals
  using (plan_id in (select id from mymeal.meal_plans) or plan_id in (select mymeal.cook_plan_ids()));

-- ---------- a cook writes and reads through the cook functions only ----------
drop policy meals_cook_update on mymeal.meals;
drop policy status_events_insert on mymeal.meal_status_events;
drop policy fasting_cook_read on mymeal.fasting_days;
drop policy member_meals_cook_read on mymeal.member_meals;
alter policy households_select on mymeal.households using (owner_id = auth.uid() or mymeal.is_admin());
alter policy household_prefs_select on mymeal.household_preferences
  using (household_id in (select mymeal.my_households()) or mymeal.is_admin(array['super_admin', 'operations']));
alter policy plans_select on mymeal.meal_plans
  using (household_id in (select mymeal.my_households()) or mymeal.is_admin(array['super_admin', 'operations', 'ai_quality']) or mymeal.my_role() = 'dietitian');

-- ---------- a suspended, removed or replaced cook is no longer the home's cook ----------
create or replace function mymeal.my_cook() returns table (cook_name text, visit_times text, status text)
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select u.full_name, a.visit_times, a.status
  from mymeal.assignments a
  join mymeal.users u on u.id = a.cook_id
  where a.household_id in (select mymeal.my_households())
    and a.status in ('accepted', 'active') and mymeal.cook_on_duty(a.cook_id)
    and coalesce(a.end_date, 'infinity') >= mymeal.india_today()
  order by (a.start_date <= mymeal.india_today()) desc, a.created_at desc, a.id
  limit 1
$$;

create or replace function mymeal.has_cook(p_household uuid) returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select p_household in (select mymeal.my_households())
    and exists (select 1 from mymeal.assignments a where a.household_id = p_household and a.status in ('accepted', 'active')
                and coalesce(a.end_date, 'infinity') >= mymeal.india_today() and mymeal.cook_on_duty(a.cook_id))
$$;

create or replace function mymeal.notify_cook(p_household uuid, p_message text) returns void
language sql security definer set search_path = mymeal, pg_temp as $$
  insert into mymeal.notifications (user_id, message)
  select distinct a.cook_id, p_message from mymeal.assignments a
  where a.household_id = p_household and a.status in ('accepted', 'active')
    and coalesce(a.end_date, 'infinity') >= mymeal.india_today() and mymeal.cook_on_duty(a.cook_id)
$$;

-- ---------- a fast marked after the plan was made closes a family dish choice ----------
create function mymeal.new_fast(p_meal uuid, p_since timestamptz) returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select exists (select 1 from mymeal.meals m join mymeal.meal_eaters e on e.meal_id = m.id
                 join mymeal.fasting_days f on f.profile_id = e.profile_id
                 where m.id = p_meal and f.status = 'active' and f.created_at > p_since
                   and (f.on_date = m.slot_date or (f.kind = 'weekday' and f.weekday = extract(isodow from m.slot_date)::int - 1)))
$$;

revoke all on function mymeal.cook_on_duty(uuid), mymeal.new_fast(uuid, timestamptz) from public, anon, authenticated;

-- ---------- small changes inside existing functions; each must be found or nothing is applied ----------
create function pg_temp.patch(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_fn); n text := replace(pg_get_functiondef(p_fn), p_old, p_new);
begin
  if n = d then raise exception '% was not changed', p_fn; end if;
  execute n;
end $$;

select pg_temp.patch('mymeal.respond_assignment(uuid, boolean, text)', 'or not mymeal.is_active() then', 'or not mymeal.cook_on_duty(auth.uid()) then');
select pg_temp.patch('mymeal.cook_jobs()', 'a.status in (''requested'', ''accepted'', ''active'', ''paused'', ''completed''));',
  'a.status in (''requested'', ''accepted'', ''active'', ''paused'', ''completed'') and (a.status = ''completed'' or coalesce(a.end_date, ''infinity'') >= mymeal.india_today()));');
-- the home sees its own tickets and the family's, never what a cook reported about it
select pg_temp.patch('mymeal.my_complaints(uuid)', 'where c.household_id = p_household and',
  'where c.household_id = p_household and (c.opened_by is null or c.opened_by is distinct from c.cook_id) and');
select pg_temp.patch('mymeal.raise_complaint(uuid, text, text, text)', 'and status = ''open'' and type <> ''allergy_safety'') >= 5',
  'and status = ''open'' and type <> ''allergy_safety'' and (opened_by is null or opened_by is distinct from cook_id)) >= 5');
select pg_temp.patch('mymeal.family_choose(text, uuid, text)', 'or cardinality(v_eaters) = 0', 'or cardinality(v_eaters) = 0 or mymeal.new_fast(p_meal, p.created_at)');
select pg_temp.patch('mymeal.admin_choice_meals(uuid)', 'where m.status = ''scheduled'' and', 'where m.status = ''scheduled'' and not mymeal.new_fast(m.id, p.created_at) and');
select pg_temp.patch('mymeal.admin_send_dish_choices(uuid, uuid[])', 'or p.medical_flag or', 'or p.medical_flag or mymeal.new_fast(p_meal, p.created_at) or');

-- the Supabase CLI applies every migration in one session, where the next file creates this again
drop function pg_temp.patch(regprocedure, text, text);
