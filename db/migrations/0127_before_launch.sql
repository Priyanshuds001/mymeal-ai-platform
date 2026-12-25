-- The gaps found in the last check before launch. Tested by db/tests/before_launch.test.sql.

-- 1. Staff, cooks and customers change these only through the functions, which check the role and write the audit log (MYAI-011, 020).
-- A family's own details stay open to that family: a change there already puts the meals it touches on hold (0079, 0082, 0115).
do $$
declare t text;
begin
  foreach t in array array['assignments', 'meals', 'meal_status_events', 'dietitian_reviews', 'nutrition_targets', 'cook_profiles', 'availability'] loop
    execute format('revoke insert, update, delete on mymeal.%I from authenticated', t);
  end loop;
end $$;
revoke update, delete on mymeal.change_requests from authenticated;
revoke delete on mymeal.household_addresses from authenticated;
revoke insert, delete on mymeal.notifications from authenticated;
revoke delete on mymeal.households from authenticated;
grant update (special_dishes, area, travel_areas) on mymeal.cook_profiles to authenticated;   -- the cook page's Save, for staff only by policy

-- 2. A cook who was only asked does not read the home's meals yet: the job card says what they need to answer.
create or replace function mymeal.cook_plan_ids() returns setof uuid
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select p.id from mymeal.meal_plans p
  where p.household_id in (select mymeal.cook_households(array['accepted', 'active']))
    and p.status in ('confirmed', 'in_progress', 'completed')
$$;

-- 3. Diet answers are health details. Staff see them only through the functions that log it; nothing of theirs reads this table.
drop policy diet_answers_select on mymeal.diet_answers;
create policy diet_answers_select on mymeal.diet_answers for select to authenticated using (household_id in (select mymeal.my_households()));

-- 4. A day a cook covers for another home counts when they are booked, as their own homes do.
create function mymeal.covers_clash(p_cook uuid, p_except uuid, p_from date, p_until date, p_start time, p_end time) returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select exists (select 1 from mymeal.assignment_overrides x join mymeal.assignments o on o.id = x.assignment_id
                 where x.cook_id = p_cook and o.id is distinct from p_except and o.status in ('requested', 'accepted', 'active', 'paused')
                   and x.day between greatest(p_from, mymeal.india_today()) and coalesce(p_until, 'infinity')
                   and o.visit_start < p_end and p_start < o.visit_end)
$$;
revoke all on function mymeal.covers_clash(uuid, uuid, date, date, time, time) from public, anon, authenticated;

do $$
declare d text; n text; r record;
begin
  for r in select * from (values
    ('mymeal.assign_cook(uuid, uuid, text)', 'and o.visit_start < a.visit_end and a.visit_start < o.visit_end) then
    v_clashes', 'and o.visit_start < a.visit_end and a.visit_start < o.visit_end)
     or mymeal.covers_clash(p_cook, a.id, a.start_date, a.end_date, a.visit_start, a.visit_end) then
    v_clashes'),
    ('mymeal.delete_cook(uuid, jsonb)', 'v_new uuid;', 'v_new uuid; v_next uuid;'),
    -- the cook taking over must be free: they could not say yes otherwise
    ('mymeal.delete_cook(uuid, jsonb)', 'v_new := (p_replacements ->> a.id::text)::uuid;', 'v_new := (p_replacements ->> a.id::text)::uuid;
    perform mymeal.lock_cook_bookings(v_new);
    if exists (select 1 from mymeal.assignments o where o.cook_id = v_new and o.id <> a.id and o.status in (''requested'', ''accepted'', ''active'', ''paused'')
                 and o.start_date <= coalesce(a.end_date, ''infinity'') and greatest(a.start_date, v_today + 1) <= coalesce(o.end_date, ''infinity'')
                 and o.visit_start < a.visit_end and a.visit_start < o.visit_end)
       or mymeal.covers_clash(v_new, a.id, greatest(a.start_date, v_today + 1), a.end_date, a.visit_start, a.visit_end) then
      raise exception ''that cook already has a home at that time, so choose another replacement'' using errcode = ''check_violation'';
    end if;'),
    -- days someone else already covers go with the home to its new cook
    ('mymeal.delete_cook(uuid, jsonb)', 'a.meals, a.visit_start, a.visit_end);', 'a.meals, a.visit_start, a.visit_end) returning id into v_next;
      update mymeal.assignment_overrides set assignment_id = v_next where assignment_id = a.id and day > v_today;'),
    -- the days this cook covered for others go back to those homes' own cooks
    ('mymeal.delete_cook(uuid, jsonb)', 'update mymeal.cook_profiles set removed_at', 'delete from mymeal.assignment_overrides where cook_id = p_cook and day >= v_today;
  update mymeal.cook_profiles set removed_at'),
    -- 5. A swap that is used is told to the cook
    ('mymeal._apply_swap(uuid, uuid)', 'update mymeal.grocery_swaps set status = ''used'', used_at = now() where id = s.id;', 'update mymeal.grocery_swaps set status = ''used'', used_at = now() where id = s.id;
  perform mymeal.notify_cook(p_household, ''Home '' || mymeal.household_code(p_household) || '' will use '' || (select lower(name) from mymeal.ingredients where id = s.to_ingredient)
    || '' in place of '' || (select lower(name) from mymeal.ingredients where id = v.ingredient_id) || '' this week.'');'),
    -- 6. The list follows the week: what no dish needs any more leaves it, and a used swap keeps its amount
    ('mymeal.save_grocery_list(uuid, uuid, jsonb)', 'for r in select * from jsonb_array_elements(p_items) loop', 'delete from mymeal.grocery_items i
    where i.list_id = v_list and i.state = ''to_buy'' and not i.from_pantry
      and not exists (select 1 from jsonb_array_elements(p_items) x where x->>''ingredient_id'' = i.ingredient_id)
      and not exists (select 1 from mymeal.grocery_swaps s join mymeal.grocery_items f on f.id = s.item_id
                      where f.list_id = v_list and f.state = ''swapped'' and s.status = ''used'' and s.to_ingredient = i.ingredient_id);
  for r in select * from jsonb_array_elements(p_items) loop'),
    ('mymeal.save_grocery_list(uuid, uuid, jsonb)', 'do update set grams = excluded.grams,', 'do update set grams = excluded.grams + coalesce((select sum(s.grams) from mymeal.grocery_swaps s
          join mymeal.grocery_items f on f.id = s.item_id
          where f.list_id = v_list and f.state = ''swapped'' and s.status = ''used'' and s.to_ingredient = excluded.ingredient_id), 0),'),
    -- 7. A plan the daily job could not end is written down, not only warned about
    ('mymeal.end_finished_plans()', 'exception when others then raise warning ''plan % could not be ended: %'', s.id, sqlerrm;', 'exception when others then
      raise warning ''plan % could not be ended: %'', s.id, sqlerrm;
      insert into mymeal.audit_log (actor_kind, actor_role, subject_household_id, action, reason)
        values (''system'', ''service'', s.household_id, ''subscription_end_failed'', left(sqlerrm, 300));'),
    -- 8. The profile photo is erased with the sign-in. It is in its own bucket, so its path carries the bucket's name
    ('mymeal.admin_erase_home(uuid)', 'if v_account then', 'if v_account then
    v_files := v_files || array(select ''avatars:'' || o.name from storage.objects o where o.bucket_id = ''avatars'' and o.name like h.owner_id::text || ''/%'');'),
    -- 9. Staff see the ticket number the customer was given
    ('mymeal.admin_queue()', '''id'', c.id, ''type'', c.type,', '''id'', c.id, ''ticketNo'', c.ticket_no, ''type'', c.type,')
  ) v(fn, was, becomes) loop
    d := pg_get_functiondef(r.fn::regprocedure); n := replace(d, r.was, r.becomes);
    if n = d then raise exception '% was not changed: %', r.fn, r.was; end if;
    execute n;
  end loop;
end $$;

-- a cook's own answer: a cover saved with a reason was knowingly doubled by the team, as was a booking they made past the warning
do $$
declare d text := pg_get_functiondef('mymeal.respond_assignment(uuid, boolean, text)'::regprocedure); n text;
begin
  n := replace(d, 'and l.details -> ''clashes'' ? ''cook_busy'' and l.details ->> ''override_reason'' is not null)) then',
    'and l.details -> ''clashes'' ? ''cook_busy'' and l.details ->> ''override_reason'' is not null))
       or exists (select 1 from mymeal.assignment_overrides x join mymeal.assignments o on o.id = x.assignment_id
                  where x.cook_id = a.cook_id and o.id <> a.id and x.reason is null and o.status in (''accepted'', ''active'', ''paused'')
                    and x.day between greatest(a.start_date, mymeal.india_today()) and coalesce(a.end_date, ''infinity'')
                    and o.visit_start < a.visit_end and a.visit_start < o.visit_end
                    and not exists (select 1 from mymeal.audit_log l where l.action = ''assign_cook'' and l.subject_user_id = a.cook_id
                                    and l.details ->> ''assignment'' = a.id::text and l.details ->> ''override_reason'' is not null)) then');
  if n = d then raise exception 'respond_assignment was not changed'; end if;
  execute n;
end $$;

-- 10. An index for every link between tables that had none, so deleting and joining do not read whole tables
do $$
declare r record;
begin
  for r in select c.conrelid::regclass as tbl, t.relname, string_agg(quote_ident(a.attname), ', ' order by k.n) as cols, string_agg(a.attname, '_' order by k.n) as names
           from pg_constraint c join pg_class t on t.oid = c.conrelid
           cross join lateral unnest(c.conkey) with ordinality k(att, n)
           join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.att
           where c.contype = 'f' and c.connamespace = 'mymeal'::regnamespace
             and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indpred is null
                             and (i.indkey::int2[])[0:cardinality(c.conkey) - 1] @> c.conkey)
           group by c.oid, c.conrelid, t.relname loop
    execute format('create index if not exists %I on %s (%s)', left(r.relname || '_' || r.names || '_idx', 63), r.tbl, r.cols);
  end loop;
end $$;

-- 11. A confirmed week that is running out: nothing makes the next one by itself, so the family is told the day before the last day and on it
create function mymeal.remind_next_week() returns integer
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare n integer; v_today date := mymeal.india_today();
begin
  with weeks as (
    select p.household_id, max(p.end_date) filter (where p.status in ('confirmed', 'in_progress', 'completed')) as last_day
      from mymeal.meal_plans p group by 1
  ), due as (
    select h.owner_id, w.last_day,
        (select case when bool_or(p.status = 'pending_dietitian_review') then 'checking' when count(*) > 0 then 'confirm' else 'make' end
           from mymeal.meal_plans p where p.household_id = h.id and p.status in ('validated', 'pending_dietitian_review') and p.end_date > w.last_day) as todo
      from weeks w join mymeal.households h on h.id = w.household_id
      where w.last_day between v_today and v_today + 1 and h.owner_id is not null
        and (h.service_until is null or h.service_until > w.last_day)
        and not mymeal.home_stays_deleted(h.id)
        and not exists (select 1 from mymeal.data_requests d where d.household_id = h.id and d.kind = 'delete' and d.status = 'requested')
        -- a home that stopped its subscription is not asked to go on
        and coalesce((select s.status in ('pending_payment', 'active', 'paused') from mymeal.subscriptions s where s.household_id = h.id order by s.created_at desc limit 1), true)
  )
  insert into mymeal.notifications (user_id, message, kind, target)
    select d.owner_id, 'Your week ends ' || case when d.last_day = v_today then 'today' else 'tomorrow' end || '. '
        || case d.todo when 'confirm' then 'Your next week is ready: confirm it' else 'Make your next week' end || ' so your cook can keep coming.', 'plan', 'plan'
      from due d
      where d.todo <> 'checking'
        and not exists (select 1 from mymeal.notifications x where x.user_id = d.owner_id and x.message like 'Your week ends %' and (x.created_at at time zone 'Asia/Kolkata')::date = v_today);
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function mymeal.remind_next_week() from public, anon, authenticated;

create or replace function mymeal.daily_billing() returns jsonb
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_ended integer := mymeal.end_finished_plans();   -- first, because an unpaid checkout can bring a trial back
begin
  return jsonb_build_object('ended', v_ended, 'reminded', mymeal.remind_trials(), 'renewals', mymeal.remind_renewals(), 'weeks', mymeal.remind_next_week());
end;
$$;
