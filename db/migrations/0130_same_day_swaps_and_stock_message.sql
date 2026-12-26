-- Two things live already did, from an update of 24 December that was never in this repository. 0112 and 0125 replace the functions it
-- changed, so they are put back here, and every database now has them:
-- 1. A dish can be swapped until the cook's visit starts (AC-PLN-51). Skipping, pausing and portions still close at 6 pm the evening before.
-- 2. The family is told what the cook marked as finished or low, from the visit log and from the stock check (AC-COOK-41).
-- Safe on live, where some of this exists, and on a database that never had it.

create function pg_temp.patch(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare v text := replace(pg_get_functiondef(p_fn), E'\r\n', E'\n');
begin
  if position(p_new in v) > 0 then return; end if;   -- already there, as on live
  if position(p_old in v) = 0 then raise exception 'not found in %: %', p_fn, p_old; end if;
  execute replace(v, p_old, p_new);
end;
$$;

-- When the cook comes for this meal: the booked visit, else the usual time for the meal
create or replace function mymeal.visit_starts_at(p_meal uuid) returns timestamptz
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select (m.slot_date + coalesce(
      (select a.visit_start from mymeal.assignments a
        where a.household_id = p.household_id and m.slot = any (a.meals) and a.status in ('accepted', 'active')
          and coalesce(a.end_date, 'infinity') >= m.slot_date and a.visit_start is not null
        order by (a.start_date <= m.slot_date) desc, a.created_at desc limit 1),
      case m.slot when 'breakfast' then time '08:00' when 'lunch' then time '13:00' when 'snack' then time '16:30' else time '19:30' end
    )) at time zone 'Asia/Kolkata'
  from mymeal.meals m join mymeal.meal_plans p on p.id = m.plan_id
  where m.id = p_meal
$$;
create or replace function mymeal.before_visit(p_meal uuid) returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$ select now() < mymeal.visit_starts_at(p_meal) $$;

-- The customer's app asks for these, so its buttons and choose_swap agree. No time means cooking has begun or the meal is skipped.
create function mymeal.plan_swap_times(p_plan uuid) returns table (meal_id uuid, closes_at timestamptz)
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select m.id, case when m.status = 'scheduled' then mymeal.visit_starts_at(m.id) end
  from mymeal.meals m join mymeal.meal_plans p on p.id = m.plan_id
  where m.plan_id = p_plan and p.household_id in (select mymeal.my_households())
$$;

create or replace function mymeal.tell_stock(p_home uuid, p_levels jsonb) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_gone text; v_almost text; v_low text;
begin
  select string_agg(distinct i.name, ', ' order by i.name) filter (where r->>'level' in ('Finished', 'Out')),
         string_agg(distinct i.name, ', ' order by i.name) filter (where r->>'level' = 'Almost gone'),
         string_agg(distinct i.name, ', ' order by i.name) filter (where r->>'level' = 'Low')
    into v_gone, v_almost, v_low
  from jsonb_array_elements(p_levels) r
  -- the same match as cook_save_log (0125): "Rice" is "Rice, white"
  cross join lateral (select name from mymeal.ingredients x
      where x.id = r->>'item' or lower(x.name) = lower(btrim(r->>'item'))
         or (lower(btrim(r->>'item')) not in ('', 'white', 'fresh') and lower(btrim(r->>'item')) = any (regexp_split_to_array(lower(x.name), '\s*[(),]\s*')))
      order by (x.id = r->>'item') desc, (lower(x.name) = lower(btrim(r->>'item'))) desc, x.id limit 1) i;
  if coalesce(v_gone, v_almost, v_low) is null then return; end if;
  perform mymeal.tell_home(p_home, left(concat_ws(' ',
    'Your cook checked the stock at ' || to_char(now() at time zone 'Asia/Kolkata', 'FMHH12:MI am') || '.',
    'Finished: ' || v_gone || '.', 'Almost gone: ' || v_almost || '.', 'Low: ' || v_low || '.'), 500));
end;
$$;

revoke all on function mymeal.visit_starts_at(uuid), mymeal.before_visit(uuid), mymeal.tell_stock(uuid, jsonb), mymeal.plan_swap_times(uuid)
  from public, anon, authenticated;
grant execute on function mymeal.plan_swap_times(uuid) to authenticated;

select pg_temp.patch('mymeal.choose_swap(uuid)', 'if not mymeal.before_cutoff(m.slot_date) then', 'if not mymeal.before_visit(m.id) then');
-- a cook may tick off the ingredients before the visit starts; those were for the old dish
select pg_temp.patch('mymeal.choose_swap(uuid)', 'update mymeal.swap_offers set used_at = now() where id = o.id;',
  'delete from mymeal.stock_usage where meal_id = m.id;
  update mymeal.swap_offers set used_at = now() where id = o.id;');
select pg_temp.patch('mymeal.cook_save_log(uuid,uuid,jsonb)', 'v_note := btrim(coalesce(p_log->>''note'', ''''));',
  'perform mymeal.tell_stock(c.household_id, coalesce(p_log->''stock'', ''[]''));
  v_note := btrim(coalesce(p_log->>''note'', ''''));');
select pg_temp.patch('mymeal.cook_stock_check(uuid,jsonb)', 'return v_n;', 'perform mymeal.tell_stock(v_home, p_levels);
  return v_n;');
