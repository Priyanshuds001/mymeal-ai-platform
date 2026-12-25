-- The daily billing job (spec 010, AC-SUB-06, 11, 19, 20). The rules were written in 0027 but nothing ran them. Tested by
-- db/tests/daily_billing.test.sql.

-- how many days were left when the family was last reminded, so a second run, or a run after a missed day, never repeats a reminder
alter table mymeal.subscriptions add column trial_reminded integer;
-- when a checkout was opened again; empty means only once, at created_at. The payment page closes 23 hours after this (lib/billing/gateway.ts).
alter table mymeal.subscriptions add column checkout_opened_at timestamptz;

-- A family can only choose a plan that has a price. Until one has, a trial is neither ended nor announced as ending.
create function mymeal.plans_on_sale() returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select exists (select 1 from mymeal.plan_prices where active and price_paise > 0)
$$;

-- Ends what is over: a checkout nobody paid for a day, a finished trial (paused or not), and a paid plan after its grace days.
-- One home that fails does not stop the others.
create function mymeal.end_finished_plans() returns integer
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare s mymeal.subscriptions; n integer := 0; v_today date := mymeal.india_today(); v_grace integer := (select grace_days from mymeal.billing_settings);
begin
  for s in select * from mymeal.subscriptions x
    where (x.status = 'pending_payment' and coalesce(x.checkout_opened_at, x.created_at) < now() - interval '24 hours'
           and not exists (select 1 from mymeal.payments p where p.subscription_id = x.id and p.status = 'captured'))   -- a paid checkout waits for review
       or (x.status in ('active', 'paused') and x.is_trial and x.trial_ends_on < v_today and mymeal.plans_on_sale())
       -- both dates: news of an earlier failed try can arrive after the payment that worked
       or (x.status = 'active' and not x.is_trial and x.grace_until is not null and greatest(x.grace_until, x.period_ends_on) < v_today)
       or (x.status = 'active' and not x.is_trial and x.grace_until is null and x.period_ends_on is not null and x.period_ends_on + v_grace < v_today)
    order by x.id for update skip locked
  loop
    begin
      update mymeal.subscriptions set status = 'expired', paused_from = null, grace_until = null where id = s.id;
      insert into mymeal.audit_log (actor_kind, actor_role, subject_household_id, action, reason)
        values ('system', 'service', s.household_id, 'subscription_expired', case when s.status = 'pending_payment' then 'checkout not paid' when s.is_trial then 'trial over' else 'not renewed' end);
      -- an unpaid checkout needs no notice, and an unused trial comes back (0070). But the trial this checkout put aside may have run out meanwhile.
      if s.status <> 'pending_payment' or (mymeal.plans_on_sale() and exists (
           select 1 from mymeal.subscriptions t where t.household_id = s.household_id and t.is_trial and t.status = 'cancelled' and t.set_aside_for_checkout
             and t.trial_ends_on < v_today and t.period_ends_on = (s.created_at at time zone 'Asia/Kolkata')::date)) then
        insert into mymeal.notifications (user_id, message, kind, target)
          select h.owner_id, case when s.is_trial or s.status = 'pending_payment' then 'Your free trial has ended. Choose a plan to keep your meals coming.'
                                  else 'Your plan has ended. Choose a plan to start again.' end, 'payment', 'subscription'
          from mymeal.households h where h.id = s.household_id and h.owner_id is not null;
      end if;
      n := n + 1;
    exception when others then raise warning 'plan % could not be ended: %', s.id, sqlerrm;
    end;
  end loop;
  return n;
end;
$$;

create or replace function mymeal.expire_subscriptions() returns integer
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.is_service() then raise exception 'not allowed' using errcode = 'insufficient_privilege'; end if;
  return mymeal.end_finished_plans();
end;
$$;

-- AC-SUB-06: told 3 days and 1 day before. A missed run is made up the next day, with the right number of days.
create function mymeal.remind_trials() returns integer
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare n integer;
begin
  if not mymeal.plans_on_sale() then return 0; end if;
  with due as (
    update mymeal.subscriptions s set trial_reminded = s.trial_ends_on - mymeal.india_today()
      where s.is_trial and s.status in ('active', 'paused') and s.trial_ends_on - mymeal.india_today() between 0 and 3
        and (s.trial_reminded is null or (s.trial_reminded > 1 and s.trial_ends_on - mymeal.india_today() <= 1))
      returning s.household_id, s.trial_reminded as days
  )
  insert into mymeal.notifications (user_id, message, kind, target)
    select h.owner_id, 'Your free trial ends ' || case d.days when 0 then 'today' when 1 then 'tomorrow' else 'in ' || d.days || ' days' end
      || '. Choose a plan to keep your meals coming.', 'payment', 'subscription'
    from due d join mymeal.households h on h.id = d.household_id where h.owner_id is not null;
  get diagnostics n = row_count;
  return n;
end;
$$;

create function mymeal.daily_billing() returns jsonb
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_ended integer := mymeal.end_finished_plans();   -- first, because an unpaid checkout can bring a trial back
begin
  return jsonb_build_object('ended', v_ended, 'reminded', mymeal.remind_trials());
end;
$$;
revoke all on function mymeal.plans_on_sale(), mymeal.end_finished_plans(), mymeal.remind_trials(), mymeal.daily_billing() from public, anon, authenticated;
grant execute on function mymeal.daily_billing() to service_role;

-- Trying again restarts the 24 hours, and a paid day counts even when a late failure left an earlier grace date.
do $$
declare d text; n text; r record;
begin
  for r in select * from (values
      ('mymeal.begin_checkout(uuid, text)', 'pending_amount_paise = v_price where id = v_open.id', 'pending_amount_paise = v_price, checkout_opened_at = now() where id = v_open.id'),
      ('mymeal.meals_paid(uuid, date)', 'coalesce(s.grace_until, s.period_ends_on + b.grace_days, p_day)',
       'coalesce(case when s.grace_until is not null then greatest(s.grace_until, s.period_ends_on) end, s.period_ends_on + b.grace_days, p_day)')) v(fn, was, becomes) loop
    d := pg_get_functiondef(r.fn::regprocedure); n := replace(d, r.was, r.becomes);
    if n = d then raise exception '% was not changed', r.fn; end if;
    execute n;
  end loop;
end $$;

-- A trial can now end while it is paused. It cannot be resumed after that, so its bookings end as they do when a paused family cancels (0105).
do $$
declare d text := pg_get_functiondef('mymeal.subscription_pause_meals()'::regprocedure);
        n text := replace(d, 'old.status = ''paused'' and new.status = ''cancelled''', 'old.status = ''paused'' and new.status in (''cancelled'', ''expired'')');
begin
  if n = d then raise exception 'subscription_pause_meals was not changed'; end if;
  execute n;
end $$;

-- Every day at 9:00 in India (3:30 UTC), run by the database itself. A throwaway test database has no scheduler, so there it is skipped.
do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'no scheduler here: mymeal.daily_billing() must be run some other way';
    return;
  end if;
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then execute 'create extension pg_cron with schema pg_catalog'; end if;
  execute $c$select cron.schedule('mymeal-daily-billing', '30 3 * * *', 'select mymeal.daily_billing()')$c$;
end $$;
