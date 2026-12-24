-- Hand-offs between the three apps that told nobody (cross-app check of 2026-12-22). Tested by db/tests/handoffs.test.sql.
-- No message carries a health detail.

-- the same unread message is not stacked up
create function mymeal.tell(p_user uuid, p_message text) returns void
language sql security definer set search_path = mymeal, pg_temp as $$
  insert into mymeal.notifications (user_id, message)
  select p_user, p_message where p_user is not null
    and not exists (select 1 from mymeal.notifications where user_id = p_user and message = p_message and read_at is null)
$$;

create function mymeal.tell_home(p_household uuid, p_message text) returns void
language sql security definer set search_path = mymeal, pg_temp as $$
  select mymeal.tell((select owner_id from mymeal.households where id = p_household), p_message)
$$;

-- every home a cook is due at, on one day or from today on
create function mymeal.tell_cook_homes(p_cook uuid, p_day date, p_message text) returns void
language sql security definer set search_path = mymeal, pg_temp as $$
  select mymeal.tell_home(a.household_id, p_message) from mymeal.assignments a
  where a.cook_id = p_cook and a.status in ('accepted', 'active') and coalesce(a.end_date, 'infinity') >= coalesce(p_day, mymeal.india_today())
    and (p_day is null or a.start_date <= p_day)
$$;

create function mymeal.cook_covers(p_household uuid) returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select exists (select 1 from mymeal.assignment_overrides o join mymeal.assignments a on a.id = o.assignment_id
                 where o.cook_id = auth.uid() and a.household_id = p_household and a.status in ('accepted', 'active')
                   and o.day between mymeal.india_today() - 7 and mymeal.india_today() + 1)
$$;

-- with payment enforced, no cooking is due for a home whose trial or paid time is over
create function mymeal.meals_paid(p_household uuid, p_day date) returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select not coalesce((select enforce_access from mymeal.billing_settings), false)
    or exists (select 1 from mymeal.subscriptions s, mymeal.billing_settings b
               where s.household_id = p_household and s.status in ('active', 'paused')
                 and case when s.is_trial then s.trial_ends_on >= p_day
                          else coalesce(s.grace_until, s.period_ends_on + b.grace_days, p_day) >= p_day end)
$$;

revoke all on function mymeal.tell(uuid, text), mymeal.tell_home(uuid, text), mymeal.tell_cook_homes(uuid, date, text),
  mymeal.cook_covers(uuid), mymeal.meals_paid(uuid, date) from public, anon, authenticated;

create or replace function mymeal.my_cook() returns table (cook_name text, visit_times text, status text)
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select u.full_name,
         coalesce(a.visit_times, to_char(a.visit_start, 'FMHH12:MI am') || ' to ' || to_char(a.visit_end, 'FMHH12:MI am')),
         a.status
  from mymeal.assignments a
  join mymeal.users u on u.id = a.cook_id
  where a.household_id in (select mymeal.my_households())
    and a.status in ('accepted', 'active') and mymeal.cook_on_duty(a.cook_id)
    and coalesce(a.end_date, 'infinity') >= mymeal.india_today()
  order by (a.start_date <= mymeal.india_today()) desc, a.created_at desc, a.id
  limit 1
$$;

create or replace function mymeal.notify_cook(p_household uuid, p_message text) returns void
language sql security definer set search_path = mymeal, pg_temp as $$
  select mymeal.tell(x.cook_id, p_message) from (
    select distinct a.cook_id from mymeal.assignments a
    where a.household_id = p_household and a.status in ('accepted', 'active')
      and coalesce(a.end_date, 'infinity') >= mymeal.india_today() and mymeal.cook_on_duty(a.cook_id)) x
$$;

-- ---------- a cover cook, a dish change, a hold, a review and a closed complaint are announced ----------
create function mymeal.announce_cover() returns trigger language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare a mymeal.assignments%rowtype;
begin
  select * into a from mymeal.assignments where id = new.assignment_id;
  if new.cook_id is distinct from a.cook_id and new.day >= mymeal.india_today() then
    perform mymeal.tell(new.cook_id, 'You are covering a visit on ' || to_char(new.day, 'DD Mon') || '. Open your schedule.');
    perform mymeal.tell_home(a.household_id, 'Another cook is coming on ' || to_char(new.day, 'DD Mon') || ': '
      || coalesce((select full_name from mymeal.users where id = new.cook_id), 'from our team') || '.');
  end if;
  return null;
end $$;
create trigger overrides_announce after insert or update of cook_id on mymeal.assignment_overrides
  for each row execute function mymeal.announce_cover();

create function mymeal.announce_dish() returns trigger language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare m mymeal.meals;
begin
  select * into m from mymeal.meals where id = case tg_table_name when 'meals' then (to_jsonb(new) ->> 'id')::uuid else (to_jsonb(new) ->> 'meal_id')::uuid end;
  if m.status = 'scheduled' and m.slot_date between mymeal.india_today() and mymeal.india_today() + 1 then
    perform mymeal.notify_cook((select household_id from mymeal.meal_plans where id = m.plan_id),
      'The ' || m.slot || ' on ' || to_char(m.slot_date, 'DD Mon') || ' has changed. Check the visit before cooking.');
  end if;
  return null;
end $$;
create trigger meals_announce after update of recipe_id on mymeal.meals
  for each row when (old.recipe_id is distinct from new.recipe_id) execute function mymeal.announce_dish();
create trigger meal_eaters_announce after update of portion on mymeal.meal_eaters
  for each row when (old.portion is distinct from new.portion) execute function mymeal.announce_dish();

create function mymeal.announce_hold() returns trigger language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  perform mymeal.notify_cook(new.household_id, 'Some meals are on hold. Check your visit before cooking.');
  perform mymeal.tell_home(new.household_id, 'Some meals are on hold until they are checked again.');
  return null;
end $$;
create trigger meal_plans_announce_hold after update of open_unsafe_flags on mymeal.meal_plans
  for each row when (old.open_unsafe_flags = 0 and new.open_unsafe_flags > 0) execute function mymeal.announce_hold();

create function mymeal.announce_withdrawal() returns trigger language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  perform mymeal.notify_cook(new.household_id, 'Some meals are on hold. Check your visit before cooking.');
  return null;
end $$;
create trigger consent_records_announce after insert on mymeal.consent_records
  for each row when (new.action <> 'given') execute function mymeal.announce_withdrawal();

create function mymeal.announce_review() returns trigger language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  perform mymeal.tell_home((select household_id from mymeal.meal_plans where id = new.plan_id),
    case when new.decision = 'approved' then 'Your plan has been checked. Open it to confirm.'
         else 'Your plan was not approved. Make a new plan or contact us.' end);
  return null;
end $$;
create trigger dietitian_reviews_announce after insert on mymeal.dietitian_reviews
  for each row execute function mymeal.announce_review();

create function mymeal.announce_closed() returns trigger language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  perform mymeal.tell(new.opened_by, 'Your complaint #' || new.ticket_no || ' is closed.');
  return null;
end $$;
create trigger complaints_announce after update of status on mymeal.complaints
  for each row when (old.status <> 'closed' and new.status = 'closed' and new.opened_by is distinct from new.cook_id)
  execute function mymeal.announce_closed();

-- ---------- suspend, replace, leave, cover reports, review queue, ended payment ----------
create function pg_temp.patch(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_fn); n text := replace(pg_get_functiondef(p_fn), p_old, p_new);
begin
  if n = d then raise exception '% was not changed', p_fn; end if;
  execute n;
end $$;

select pg_temp.patch('mymeal.suspend_cook(uuid, text, uuid)', 'update mymeal.assignments set needs_replacement = true',
  'perform mymeal.tell_cook_homes(p_cook, null, ''Your cook is not available any more. We are arranging another one.'');
  update mymeal.assignments set needs_replacement = true');
select pg_temp.patch('mymeal.replace_cook(uuid, uuid, date, text)', 'perform mymeal.assign_cook(v_id, p_cook, p_reason);',
  'perform mymeal.assign_cook(v_id, p_cook, p_reason);
  if a.status in (''accepted'', ''active'') then
    perform mymeal.tell_home(a.household_id, ''Your cook changes from '' || to_char(p_from, ''DD Mon'') || ''. We will tell you when the new cook accepts.'');
    perform mymeal.tell(a.cook_id, ''Your visits to home '' || mymeal.household_code(a.household_id) || '' end before '' || to_char(p_from, ''DD Mon'') || ''.'');
  end if;');
select pg_temp.patch('mymeal.decide_cook_leave(uuid, boolean)', 'perform mymeal.audit_auth(',
  'if p_approve then
    perform mymeal.tell_cook_homes(l.cook_id, l.day, ''Your cook is on leave on '' || to_char(l.day, ''DD Mon'') || ''. We are arranging another cook.'');
  end if;
  perform mymeal.audit_auth(');
select pg_temp.patch('mymeal.raise_cook_report(text, text, uuid)', 'if p_household is not null and not exists (',
  'if p_household is not null and not mymeal.cook_covers(p_household) and not exists (');
select pg_temp.patch('mymeal.cook_homes()', 'where a.cook_id = auth.uid() and a.status in (''accepted'', ''active'') and coalesce(a.end_date, ''infinity'') >= mymeal.india_today());',
  'where a.status in (''accepted'', ''active'') and ((a.cook_id = auth.uid() and coalesce(a.end_date, ''infinity'') >= mymeal.india_today()) or mymeal.cook_covers(a.household_id)));');
select pg_temp.patch('mymeal.admin_queue()', 'from mymeal.meal_plans p where p.status = ''pending_dietitian_review'')',
  'from mymeal.meal_plans p where p.status = ''pending_dietitian_review''
        and not exists (select 1 from mymeal.dietitian_reviews d where d.plan_id = p.id and d.decision = ''approved''
                        and (p.last_change_at is null or d.created_at >= p.last_change_at)))');
select pg_temp.patch('mymeal.cook_meals(uuid, date)', 'and a.start_date <= p_day', 'and mymeal.meals_paid(a.household_id, p_day)
    and a.start_date <= p_day');

-- the Supabase CLI applies every migration in one session, where the next file creates this again
drop function pg_temp.patch(regprocedure, text, text);
