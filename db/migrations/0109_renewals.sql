-- Renewing a paid plan before it ends (spec 010 AC-SUB-25 to 28). record_payment_event could already extend a running plan, but nothing let
-- a family pay for one. Tested by db/tests/renewals.test.sql.

-- what the family agreed to when the renewal page opened, so a later price or plan change does not make their payment a wrong amount;
-- and how many paid days were left when they were last reminded (below 0: in the grace days)
alter table mymeal.subscriptions add column renewal_amount_paise bigint, add column renewal_kind text, add column renewal_reminded integer;

-- The last day a paid plan can still be paid for: its last paid day and the grace days. A failed payment never makes it earlier.
create function mymeal.pay_by(s mymeal.subscriptions) returns date
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select greatest(s.grace_until, s.period_ends_on + (select grace_days from mymeal.billing_settings))
$$;

-- Starts a renewal for the customer's own plan, from 3 days before it ends until its grace days run out. The price comes from plan_prices.
-- The page must close before the daily job (9:00) can end the plan; the gateway needs a page to stay open for at least 15 minutes.
create function mymeal.begin_renewal(p_household uuid) returns table (subscription_id uuid, amount_paise bigint, closes_at timestamptz)
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare s mymeal.subscriptions; v_kind text; v_price bigint; v_today date := mymeal.india_today();
begin
  if p_household is null or p_household not in (select mymeal.my_households()) then
    raise exception 'household not found' using errcode = 'insufficient_privilege';
  end if;
  select * into s from mymeal.subscriptions where household_id = p_household and status in ('active', 'paused') and not is_trial for update;
  if not found or s.period_ends_on is null then raise exception 'there is no paid plan to renew' using errcode = 'no_data_found'; end if;
  if s.status = 'paused' then raise exception 'resume your service first' using errcode = 'object_not_in_prerequisite_state', detail = 'paused'; end if;
  if v_today < s.period_ends_on - 3 or v_today > mymeal.pay_by(s) then
    raise exception 'this plan cannot be renewed today' using errcode = 'object_not_in_prerequisite_state', detail = 'not_due';
  end if;
  v_kind := coalesce(s.next_plan_kind, s.plan_kind);
  select price_paise into v_price from mymeal.plan_prices where kind = v_kind and active and price_paise > 0;
  if v_price is null then raise exception 'this plan is not available yet' using errcode = 'check_violation', detail = 'not_available'; end if;

  update mymeal.subscriptions set renewal_amount_paise = v_price, renewal_kind = v_kind where id = s.id;
  perform mymeal.audit_billing('renewal_started', p_household, v_kind);
  return query select s.id, v_price,
    greatest(now() + interval '20 minutes', least(now() + interval '23 hours', (mymeal.pay_by(s) + 1)::timestamp at time zone 'Asia/Kolkata'));
end;
$$;

-- Told 3 days and 1 day before the last paid day, then every day of the grace days. A daily plan is told once a day. A missed run is made up.
create function mymeal.remind_renewals() returns integer
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare n integer; v_today date := mymeal.india_today();
begin
  -- a pause or a payment moved the end further away: the reminders start again
  update mymeal.subscriptions set renewal_reminded = null where renewal_reminded is not null and period_ends_on - v_today > 3;
  with due as (
    update mymeal.subscriptions s set renewal_reminded = s.period_ends_on - v_today
      where s.status = 'active' and not s.is_trial and s.period_ends_on - v_today <= case when s.plan_kind = 'daily' then 1 else 3 end
        and v_today <= mymeal.pay_by(s)
        and exists (select 1 from mymeal.plan_prices p where p.kind = coalesce(s.next_plan_kind, s.plan_kind) and p.active and p.price_paise > 0)
        and (s.renewal_reminded is null or (s.renewal_reminded > 1 and s.period_ends_on - v_today <= 1)
             or (s.period_ends_on - v_today < s.renewal_reminded and (s.period_ends_on < v_today or s.plan_kind = 'daily')))
      returning s.household_id, s.renewal_reminded as days, mymeal.pay_by(s) as pay_by
  )
  insert into mymeal.notifications (user_id, message, kind, target)
    select h.owner_id, case when d.days < 0 then 'Your paid days have ended. Renew by ' || to_char(d.pay_by, 'FMDD Mon') || ' to keep your meals coming.'
        else 'Your paid days end ' || case d.days when 0 then 'today' when 1 then 'tomorrow' else 'in ' || d.days || ' days' end || '. Renew to keep your meals coming.' end,
      'payment', 'subscription'
    from due d join mymeal.households h on h.id = d.household_id where h.owner_id is not null;
  get diagnostics n = row_count;
  return n;
end;
$$;

create or replace function mymeal.daily_billing() returns jsonb
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_ended integer := mymeal.end_finished_plans();   -- first, because an unpaid checkout can bring a trial back
begin
  return jsonb_build_object('ended', v_ended, 'reminded', mymeal.remind_trials(), 'renewals', mymeal.remind_renewals());
end;
$$;

do $$
declare d text; n text; r record;
begin
  for r in select * from (values
    -- one rule for when a paid plan is over
    ('mymeal.end_finished_plans()', '(x.status = ''active'' and not x.is_trial and x.grace_until is not null and greatest(x.grace_until, x.period_ends_on) < v_today)',
     '(x.status = ''active'' and not x.is_trial and mymeal.pay_by(x) < v_today)'),
    ('mymeal.end_finished_plans()', E'\n       or (x.status = ''active'' and not x.is_trial and x.grace_until is null and x.period_ends_on is not null and x.period_ends_on + v_grace < v_today)', ''),
    ('mymeal.end_finished_plans()', '; v_grace integer := (select grace_days from mymeal.billing_settings)', ''),
    ('mymeal.end_finished_plans()', E'\n       -- both dates: news of an earlier failed try can arrive after the payment that worked', ''),
    ('mymeal.meals_paid(uuid, date)', 'coalesce(case when s.grace_until is not null then greatest(s.grace_until, s.period_ends_on) end, s.period_ends_on + b.grace_days, p_day)', 'coalesce(mymeal.pay_by(s), p_day)'),
    -- the payment page of a renewal is remembered like that of a first checkout (0108)
    ('mymeal.last_payment_page(uuid)', 's.status = ''pending_payment''', '(s.status = ''pending_payment'' or s.renewal_amount_paise is not null)'),
    ('mymeal.save_payment_page(uuid, text, bigint)', 'status = ''pending_payment'' and pending_amount_paise = p_amount_paise',
     '((status = ''pending_payment'' and pending_amount_paise = p_amount_paise) or (status = ''active'' and renewal_amount_paise = p_amount_paise))'),
    -- a family that pauses with the page open and then pays keeps its days, and stays paused
    ('mymeal.record_payment_event(text, uuid, text, bigint, text, text)', '(s.status = ''active'' and not s.is_trial)) then',
     '(s.status = ''active'' and not s.is_trial) or (s.status = ''paused'' and s.renewal_amount_paise is not null)) then'),
    ('mymeal.record_payment_event(text, uuid, text, bigint, text, text)', 'else (select price_paise from mymeal.plan_prices where kind = coalesce(s.next_plan_kind, s.plan_kind)) end',
     'else coalesce(s.renewal_amount_paise, (select price_paise from mymeal.plan_prices where kind = coalesce(s.next_plan_kind, s.plan_kind))) end'),
    -- new days follow the last paid day, also in the grace days. Only when they would all be over already do they start today (a late daily plan).
    ('mymeal.record_payment_event(text, uuid, text, bigint, text, text)', 'v_end := greatest(v_today, coalesce(s.period_ends_on, v_today)) + mymeal.period_days(coalesce(s.next_plan_kind, s.plan_kind, ''weekly''));',
     'v_end := coalesce(s.period_ends_on, v_today) + mymeal.period_days(coalesce(s.renewal_kind, s.next_plan_kind, s.plan_kind, ''weekly''));
    if v_end < v_today then v_end := v_today + mymeal.period_days(coalesce(s.renewal_kind, s.next_plan_kind, s.plan_kind, ''weekly'')); end if;'),
    ('mymeal.record_payment_event(text, uuid, text, bigint, text, text)', 'set status = ''active'', period_ends_on = v_end,', 'set status = case when status = ''paused'' then ''paused'' else ''active'' end, period_ends_on = v_end,'),
    ('mymeal.record_payment_event(text, uuid, text, bigint, text, text)', 'plan_kind = coalesce(next_plan_kind, plan_kind), next_plan_kind = null,',
     'plan_kind = coalesce(renewal_kind, next_plan_kind, plan_kind),
      next_plan_kind = case when renewal_kind is not null and next_plan_kind <> renewal_kind then next_plan_kind end,   -- asked for after the page opened: next time
      renewal_amount_paise = null, renewal_kind = null, renewal_reminded = null,')
  ) v(fn, was, becomes) loop
    d := pg_get_functiondef(r.fn::regprocedure); n := replace(d, r.was, r.becomes);
    if n = d then raise exception '% was not changed: %', r.fn, r.was; end if;
    execute n;
  end loop;
end $$;

revoke all on function mymeal.pay_by(mymeal.subscriptions), mymeal.begin_renewal(uuid), mymeal.remind_renewals() from public, anon, authenticated;
grant execute on function mymeal.begin_renewal(uuid) to authenticated;
