-- The customer says when cooking should start (and, if they like, stop), and whether a fast ends in the evening.

-- ---------- service dates ----------
alter table mymeal.households add column service_from date, add column service_until date;

create function mymeal.set_service_dates(p_from date, p_until date default null) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if p_from is null or p_from < mymeal.india_today() or p_from > mymeal.india_today() + 30 then
    raise exception 'choose a start date in the next 30 days' using errcode = 'invalid_parameter_value';
  end if;
  if p_until is not null and p_until < p_from then
    raise exception 'the last date is before the start date' using errcode = 'invalid_parameter_value';
  end if;
  update mymeal.households set service_from = p_from, service_until = p_until where owner_id = auth.uid();
  if not found then raise exception 'no such home' using errcode = 'no_data_found'; end if;
end;
$$;
revoke all on function mymeal.set_service_dates(date, date) from public, anon;
grant execute on function mymeal.set_service_dates(date, date) to authenticated;

-- ---------- a fast that ends in the evening ----------
alter table mymeal.fasting_days add column ends_at_night boolean not null default false;

create function pg_temp.patch(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare v text := replace(pg_get_functiondef(p_fn), E'\r\n', E'\n');
begin
  if position(p_old in v) = 0 then raise exception 'not found in %: %', p_fn, p_old; end if;
  execute replace(v, p_old, p_new);
end;
$$;

-- the admin's Assign screen starts from the dates the customer chose
select pg_temp.patch('mymeal.admin_homes()',
  '''startDate'', (select max(p.start_date) from mymeal.meal_plans p where p.household_id = h.id),',
  '''startDate'', coalesce(h.service_from, (select max(p.start_date) from mymeal.meal_plans p where p.household_id = h.id)),
      ''endDate'', h.service_until,');

select pg_temp.patch('mymeal.save_household_answers_write(uuid, integer, jsonb, jsonb, jsonb)', 'fasting_type, rock_salt)', 'fasting_type, rock_salt, ends_at_night)');
select pg_temp.patch('mymeal.save_household_answers_write(uuid, integer, jsonb, jsonb, jsonb)', 'coalesce((f ->> ''rockSalt'')::boolean, true));',
  'coalesce((f ->> ''rockSalt'')::boolean, true), coalesce((f ->> ''atNight'')::boolean, false));');

-- dinner is not held to the fasting food when the fast ends in the evening
select pg_temp.patch('mymeal.meal_breaks_a_fast(uuid)', 'where m.id = p_meal and case', 'where m.id = p_meal and not (f.ends_at_night and m.slot = ''dinner'') and case');
select pg_temp.patch('mymeal.new_fast(uuid, timestamp with time zone)', 'where m.id = p_meal and f.status', 'where m.id = p_meal and not (f.ends_at_night and m.slot = ''dinner'') and f.status');
select pg_temp.patch('mymeal.apply_fasts(uuid)', '''type'', f.fasting_type, ''added'', true)', '''type'', f.fasting_type, ''atNight'', f.ends_at_night, ''added'', true)');
select pg_temp.patch('mymeal.household_health_stamp(uuid)', 'f.fasting_type, f.status)', 'f.fasting_type, f.status, f.ends_at_night)');

-- the Supabase CLI applies every migration in one session, where the next file creates this again
drop function pg_temp.patch(regprocedure, text, text);
