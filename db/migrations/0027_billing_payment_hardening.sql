-- Spec 010: fixes from the security and database reviews of 0024 and 0025 (those are applied, so this replaces the functions).
--
-- 1. A late or out-of-state capture can no longer revive an ended plan, fail on the one-open-plan index (which made the gateway retry
--    forever with the money taken and nothing recorded), or skip the amount check. Only a pending checkout or an active paid plan is
--    switched on, and only when the amount equals the database price. Anything else keeps the payment on record, writes an audit row
--    for a person to look at, and answers 'late_capture_review' or 'amount_mismatch' so the gateway stops retrying.
-- 2. A replayed "payment failed" body (the event id header is not signed) cannot start a second grace period: failed payments are unique
--    by gateway reference, and a failure for a payment that was captured is ignored.
-- 3. A paid plan whose period ended, with no event at all (for example cancelled at the gateway), now expires after the grace days, and
--    the confirm gate checks the dates. A checkout that has a captured payment waiting for review is not expired.
-- 4. A plan in its grace period cannot be paused to dodge expiry.
-- 5. Free or negative captures are refused; one invoice per payment; an index for payment_events.subscription_id.

alter table mymeal.payments add constraint payments_captured_positive check (status <> 'captured' or amount_paise > 0);
create unique index payments_one_failed on mymeal.payments (gateway_ref) where status = 'failed' and gateway_ref is not null;
create unique index invoices_one_per_payment on mymeal.invoices (payment_id);
create index payment_events_subscription on mymeal.payment_events (subscription_id);

create or replace function mymeal.record_payment_event(p_event_id text, p_subscription uuid, p_status text, p_amount_paise bigint, p_gateway_ref text, p_label text default null)
returns text
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  s mymeal.subscriptions;
  st mymeal.billing_settings;
  v_payment uuid;
  v_today date := mymeal.india_today();
  v_end date;
  v_expected bigint;
  v_outcome text;
begin
  if not mymeal.is_service() then raise exception 'not allowed' using errcode = 'insufficient_privilege'; end if;
  if p_status not in ('captured', 'failed') then raise exception 'unknown payment status' using errcode = 'invalid_parameter_value'; end if;
  insert into mymeal.payment_events (event_id, subscription_id, outcome) values (p_event_id, p_subscription, 'received') on conflict (event_id) do nothing;
  if not found then return 'duplicate'; end if;                                              -- AC-SUB-10

  select * into s from mymeal.subscriptions where id = p_subscription for update;
  if not found then update mymeal.payment_events set outcome = 'unknown_subscription' where event_id = p_event_id; return 'unknown_subscription'; end if;
  select * into st from mymeal.billing_settings;

  if p_status = 'failed' then
    if exists (select 1 from mymeal.payments where gateway_ref = p_gateway_ref and status = 'captured') then
      v_outcome := 'ignored';                                                                -- a failure for a payment that went through
    else
      insert into mymeal.payments (subscription_id, amount_paise, status, gateway_ref) values (p_subscription, greatest(p_amount_paise, 0), 'failed', p_gateway_ref)
        on conflict do nothing;
      if not found then
        v_outcome := 'ignored';                                                              -- the same failure seen again
      else
        if s.status = 'active' and not s.is_trial then update mymeal.subscriptions set grace_until = coalesce(grace_until, v_today + st.grace_days) where id = s.id; end if;   -- AC-SUB-20
        v_outcome := 'failed';
      end if;
    end if;
    update mymeal.payment_events set outcome = v_outcome where event_id = p_event_id;
    return v_outcome;
  end if;

  if p_amount_paise is null or p_amount_paise <= 0 then
    update mymeal.payment_events set outcome = 'amount_mismatch' where event_id = p_event_id;
    return 'amount_mismatch';
  end if;
  begin
    insert into mymeal.payments (subscription_id, amount_paise, status, gateway_ref) values (p_subscription, p_amount_paise, 'captured', p_gateway_ref) returning id into v_payment;
  exception when unique_violation then
    update mymeal.payment_events set outcome = 'duplicate_capture' where event_id = p_event_id;   -- AC-SUB-12: no second period; left for refund review
    insert into mymeal.audit_log (actor_role, subject_household_id, action, reason) values ('service', s.household_id, 'payment_duplicate_review', p_gateway_ref);
    return 'duplicate_capture';
  end;

  -- only a checkout waiting for payment, or an active paid plan being renewed, may be switched on
  if not ((s.status = 'pending_payment') or (s.status = 'active' and not s.is_trial)) then
    update mymeal.payment_events set outcome = 'late_capture_review' where event_id = p_event_id;
    insert into mymeal.audit_log (actor_role, subject_household_id, action, reason) values ('service', s.household_id, 'payment_late_review', p_gateway_ref);
    return 'late_capture_review';
  end if;

  -- the amount is always compared with what the database expected, in every state (never a free or a wrong period)
  v_expected := case when s.status = 'pending_payment' then s.pending_amount_paise
                     else (select price_paise from mymeal.plan_prices where kind = coalesce(s.next_plan_kind, s.plan_kind)) end;
  if v_expected is null or p_amount_paise <> v_expected then
    update mymeal.payment_events set outcome = 'amount_mismatch' where event_id = p_event_id;
    insert into mymeal.audit_log (actor_role, subject_household_id, action, reason) values ('service', s.household_id, 'payment_amount_review', p_gateway_ref);
    return 'amount_mismatch';                                                                -- captured, but the plan is not switched on until someone looks
  end if;

  begin
    v_end := greatest(v_today, coalesce(s.period_ends_on, v_today)) + mymeal.period_days(coalesce(s.next_plan_kind, s.plan_kind, 'weekly'));
    update mymeal.subscriptions set status = 'active', period_ends_on = v_end, grace_until = null, pending_amount_paise = null,
      plan_kind = coalesce(next_plan_kind, plan_kind), next_plan_kind = null, payment_label = coalesce(left(p_label, 40), payment_label)
      where id = s.id;
    insert into mymeal.invoices (payment_id, invoice_number, gateway_ref) values (v_payment, mymeal.next_invoice_number(), p_gateway_ref);
  exception when unique_violation then
    -- the household started another plan meanwhile: keep the money on record and let a person decide
    update mymeal.payment_events set outcome = 'late_capture_review' where event_id = p_event_id;
    insert into mymeal.audit_log (actor_role, subject_household_id, action, reason) values ('service', s.household_id, 'payment_late_review', p_gateway_ref);
    return 'late_capture_review';
  end;
  insert into mymeal.audit_log (actor_role, subject_household_id, action, reason) values ('service', s.household_id, 'payment_captured', p_gateway_ref);
  update mymeal.payment_events set outcome = 'captured' where event_id = p_event_id;
  return 'captured';
end;
$$;

create or replace function mymeal.expire_subscriptions() returns integer
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare n integer; v_today date := mymeal.india_today(); v_grace integer := (select grace_days from mymeal.billing_settings);
begin
  if not mymeal.is_service() then raise exception 'not allowed' using errcode = 'insufficient_privilege'; end if;
  update mymeal.subscriptions s set status = 'expired'
    where (s.status = 'pending_payment' and s.created_at < now() - interval '24 hours'
           and not exists (select 1 from mymeal.payments p where p.subscription_id = s.id and p.status = 'captured'))   -- a paid checkout waits for review
       or (s.status = 'active' and s.is_trial and s.trial_ends_on < v_today)
       or (s.status = 'active' and not s.is_trial and s.grace_until is not null and s.grace_until < v_today)
       or (s.status = 'active' and not s.is_trial and s.grace_until is null and s.period_ends_on is not null and s.period_ends_on + v_grace < v_today);
  get diagnostics n = row_count;
  return n;
end;
$$;

create or replace function mymeal.require_service() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if new.status = 'confirmed' and old.status is distinct from 'confirmed'
     and auth.uid() is not null
     and (select enforce_access from mymeal.billing_settings)
     and not exists (
       select 1 from mymeal.subscriptions s
       where s.household_id = new.household_id
         and ((s.status = 'active' and (coalesce(s.period_ends_on, s.trial_ends_on) >= mymeal.india_today() or s.grace_until >= mymeal.india_today()))
              or (s.status = 'cancelled' and s.period_ends_on >= mymeal.india_today()
                  and exists (select 1 from mymeal.payments p where p.subscription_id = s.id and p.status = 'captured')))
     ) then
    raise exception 'choose a plan to confirm a new week' using errcode = 'check_violation', detail = 'plan_needed';
  end if;
  return new;
end;
$$;

create or replace function mymeal.pause_subscription(p_subscription uuid) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare s mymeal.subscriptions;
begin
  select * into s from mymeal.subscriptions where id = p_subscription for update;
  if not found or s.household_id not in (select mymeal.my_households()) then
    raise exception 'subscription not found' using errcode = 'insufficient_privilege';
  end if;
  if s.status <> 'active' then raise exception 'only an active plan can be paused' using errcode = 'check_violation'; end if;
  if s.grace_until is not null then raise exception 'pay the missed payment before pausing' using errcode = 'check_violation', detail = 'grace'; end if;
  update mymeal.subscriptions set status = 'paused', paused_from = mymeal.india_today() where id = p_subscription;
  perform mymeal.audit_billing('subscription_paused', s.household_id);
end;
$$;

revoke all on function mymeal.record_payment_event(text, uuid, text, bigint, text, text), mymeal.expire_subscriptions() from public, anon, authenticated;
grant execute on function mymeal.record_payment_event(text, uuid, text, bigint, text, text), mymeal.expire_subscriptions() to service_role;
revoke all on function mymeal.period_days(text), mymeal.require_service() from public, anon;
