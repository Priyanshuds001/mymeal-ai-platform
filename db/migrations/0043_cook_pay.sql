-- Spec 016 part B: earnings and payouts (AC-CKR-07, 08). Tested by db/tests/cook_pay.test.sql.
-- A visit is one served meal, as in the rest of the cook app. The app records payments; it moves no money and keeps no bank or UPI details.

create table mymeal.cook_pay_rates (
  effective_from date primary key,
  amount_paise integer not null check (amount_paise between 1 and 10000000),
  created_by uuid references mymeal.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create table mymeal.cook_payouts (
  id uuid primary key default gen_random_uuid(),
  cook_id uuid not null references mymeal.users (id) on delete cascade,
  amount_paise integer not null check (amount_paise between 1 and 100000000),
  paid_on date not null,
  status text not null check (status in ('processing', 'paid')),
  created_by uuid references mymeal.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index on mymeal.cook_payouts (cook_id, paid_on desc);

alter table mymeal.cook_pay_rates enable row level security;
alter table mymeal.cook_payouts enable row level security;
create policy cook_pay_rates_select on mymeal.cook_pay_rates for select to authenticated
  using ((select mymeal.is_admin(array['super_admin', 'operations'])));
create policy cook_payouts_select on mymeal.cook_payouts for select to authenticated
  using ((select mymeal.is_active()) and (cook_id = auth.uid() or mymeal.is_admin(array['super_admin', 'operations'])));
revoke all on mymeal.cook_pay_rates, mymeal.cook_payouts from public, anon, authenticated;
grant select on mymeal.cook_pay_rates, mymeal.cook_payouts to authenticated;
grant all on mymeal.cook_pay_rates, mymeal.cook_payouts to service_role;

create function mymeal.set_cook_pay_rate(p_amount_paise integer, p_from date) returns text
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if not coalesce(mymeal.is_admin(array['super_admin', 'operations']), false) then raise exception 'admins only' using errcode = 'insufficient_privilege'; end if;
  if p_amount_paise is null or p_amount_paise not between 1 and 10000000 or p_from is null then
    raise exception 'give an amount and a date' using errcode = 'invalid_parameter_value';
  end if;
  -- only the first rate may start in the past; after that, served visits keep their rate
  if p_from < mymeal.india_today() and exists (select 1 from mymeal.cook_pay_rates) then
    raise exception 'a new rate starts today or later' using errcode = 'invalid_parameter_value';
  end if;
  insert into mymeal.cook_pay_rates (effective_from, amount_paise, created_by) values (p_from, p_amount_paise, auth.uid())
    on conflict (effective_from) do update set amount_paise = excluded.amount_paise, created_by = excluded.created_by, created_at = now();
  return 'ok';
end;
$$;

create function mymeal.record_cook_payout(p_cook uuid, p_amount_paise integer, p_on date, p_status text) returns uuid
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_id uuid;
begin
  if not coalesce(mymeal.is_admin(array['super_admin', 'operations']), false) then raise exception 'admins only' using errcode = 'insufficient_privilege'; end if;
  if p_amount_paise is null or p_amount_paise not between 1 and 100000000 or p_on is null or p_status is null or p_status not in ('processing', 'paid')
     or not exists (select 1 from mymeal.cook_profiles where user_id = p_cook) then
    raise exception 'the payment is not valid' using errcode = 'invalid_parameter_value';
  end if;
  insert into mymeal.cook_payouts (cook_id, amount_paise, paid_on, status, created_by) values (p_cook, p_amount_paise, p_on, p_status, auth.uid()) returning id into v_id;
  return v_id;
end;
$$;

create function mymeal.mark_cook_payout_paid(p_payout uuid) returns text
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if not coalesce(mymeal.is_admin(array['super_admin', 'operations']), false) then raise exception 'admins only' using errcode = 'insufficient_privilege'; end if;
  update mymeal.cook_payouts set status = 'paid' where id = p_payout;
  if not found then raise exception 'payment not found' using errcode = 'no_data_found'; end if;
  return 'ok';
end;
$$;

create function mymeal.cook_earnings() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
declare v_today date := mymeal.india_today(); v_first date := date_trunc('month', mymeal.india_today())::date; v_out jsonb;
begin
  perform mymeal.cook_guard();
  with served as (
    select distinct on (m.id) m.id, m.slot_date as day, p.household_id, h.area
    from mymeal.meal_status_events e
    join mymeal.meals m on m.id = e.meal_id and m.status = 'served'
    join mymeal.meal_plans p on p.id = m.plan_id
    join mymeal.households h on h.id = p.household_id
    where e.status = 'served' and e.actor_id = auth.uid() and m.slot_date >= v_first - 62
    order by m.id, e.created_at desc
  ), priced as (
    select s.*, (select r.amount_paise from mymeal.cook_pay_rates r where r.effective_from <= s.day order by r.effective_from desc limit 1) as paise from served s
  ), this_month as (
    select * from priced where day >= v_first and day < (v_first + interval '1 month')::date
  )
  select jsonb_build_object(
    'month', v_first,
    'visits', (select count(*) from this_month),
    'homes', (select count(distinct household_id) from this_month),
    -- a total with a visit that has no rate would be too low, so none is shown
    'amountPaise', (select case
        when count(*) = 0 then case when exists (select 1 from mymeal.cook_pay_rates where effective_from <= v_today) then 0 end
        when count(*) = count(paise) then sum(paise) end from this_month),
    'weeks', (select jsonb_agg((select count(*) from this_month where (extract(day from day)::int - 1) / 7 = w) order by w) from generate_series(0, 4) w),
    'days', (select coalesce(jsonb_agg(d.item order by d.day desc), '[]') from (
        select day, jsonb_build_object('day', day, 'areas', coalesce(string_agg(distinct area, ', '), ''), 'visits', count(*),
                 'amountPaise', case when count(*) = count(paise) then sum(paise) end) as item
        from priced group by day order by day desc limit 7) d),
    'nextPayoutOn', (select min(paid_on) from mymeal.cook_payouts where cook_id = auth.uid() and status = 'processing')
  ) into v_out;
  return v_out;
end;
$$;

create function mymeal.cook_payouts() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  perform mymeal.cook_guard();
  return jsonb_build_object(
    'next', (select jsonb_build_object('amountPaise', amount_paise, 'on', paid_on) from mymeal.cook_payouts
             where cook_id = auth.uid() and status = 'processing' order by paid_on, created_at limit 1),
    'history', (select coalesce(jsonb_agg(x.item order by x.paid_on desc, x.created_at desc), '[]') from (
        select paid_on, created_at, jsonb_build_object('id', id, 'amountPaise', amount_paise, 'on', paid_on, 'status', status) as item
        from mymeal.cook_payouts where cook_id = auth.uid() order by paid_on desc, created_at desc limit 24) x));
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['set_cook_pay_rate(integer,date)', 'record_cook_payout(uuid,integer,date,text)', 'mark_cook_payout_paid(uuid)', 'cook_earnings()', 'cook_payouts()'] loop
    execute format('revoke all on function mymeal.%s from public, anon', f);
    execute format('grant execute on function mymeal.%s to authenticated, service_role', f);
  end loop;
end $$;
