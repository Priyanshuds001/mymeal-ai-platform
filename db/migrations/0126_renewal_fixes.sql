-- Renewing, cancelling and pausing fit together (AC-SUB-16, 18, 19, 20, 25, 26). Tested by db/tests/renewal_fixes.test.sql.

-- A plan that ended no longer waits for a renewal payment. Otherwise the family is told for ever that their payment is on its way.
create function mymeal.forget_renewal() returns trigger
language plpgsql set search_path = mymeal, pg_temp as $$
begin
  new.renewal_amount_paise := null; new.renewal_kind := null;
  return new;
end;
$$;
create trigger subscriptions_forget_renewal before update of status on mymeal.subscriptions
  for each row when (new.status in ('cancelled', 'expired')) execute function mymeal.forget_renewal();
revoke all on function mymeal.forget_renewal() from public, anon, authenticated;

do $$
declare d text; n text; r record;
begin
  for r in select * from (values
    ('mymeal.last_payment_page(uuid)', 's.renewal_amount_paise is not null', '(s.status in (''active'', ''paused'') and s.renewal_amount_paise is not null)'),
    -- a failed try counts only when the plan is due, and stops a pause only once the paid days are over
    ('mymeal.record_payment_event(text, uuid, text, bigint, text, text)', 'if s.status = ''active'' and not s.is_trial then update',
     'if s.status = ''active'' and not s.is_trial and coalesce(s.period_ends_on, v_today) <= v_today + 3 then update'),
    ('mymeal.pause_subscription(uuid)', 'if s.grace_until is not null then', 'if s.grace_until is not null and coalesce(s.period_ends_on, ''-infinity'') < mymeal.india_today() then'),
    -- a paid plan whose last day to pay went by during the pause (a daily plan gets no days back) can be renewed on the day it resumes
    ('mymeal.resume_subscription(uuid)', 'update mymeal.subscriptions set status = ''active''', 's.period_ends_on := s.period_ends_on + v_days;
  update mymeal.subscriptions set status = ''active'''),
    ('mymeal.resume_subscription(uuid)', 'period_ends_on = case when period_ends_on is null then null else period_ends_on + v_days end',
     'period_ends_on = case when period_ends_on is null then null else period_ends_on + v_days end,
    grace_until = case when not is_trial and mymeal.pay_by(s) < mymeal.india_today() then mymeal.india_today() else grace_until end'),
    -- a new week can be confirmed until the last day to pay, as meals are cooked until then (meals_paid)
    ('mymeal.require_service()', 's.grace_until >= mymeal.india_today()', '(not s.is_trial and mymeal.pay_by(s) >= mymeal.india_today())')
  ) v(fn, was, becomes) loop
    d := pg_get_functiondef(r.fn::regprocedure); n := replace(d, r.was, r.becomes);
    if n = d then raise exception '% was not changed: %', r.fn, r.was; end if;
    execute n;
  end loop;
end $$;
