-- MYAI-005: a payment for an active plan already adds a period (record_payment_event), but begin_checkout refused every home with an
-- active plan, so no renewal could ever be paid. From 3 days before the last paid day, or after a failed payment, it now returns the
-- same subscription. Another length chosen then applies from the new period. The daily job of 0106 ends the plans nobody
-- renewed; this keeps its rule that trying again restarts the 24 hours.

CREATE OR REPLACE FUNCTION mymeal.begin_checkout(p_household uuid, p_kind text)
 RETURNS TABLE(subscription_id uuid, amount_paise bigint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'mymeal', 'pg_temp'
AS $function$
declare
  v_price bigint;
  v_open mymeal.subscriptions;
  v_id uuid;
begin
  if p_household is null or p_household not in (select mymeal.my_households()) then
    raise exception 'household not found' using errcode = 'insufficient_privilege';
  end if;
  if p_kind is null or p_kind not in ('daily', 'weekly', 'monthly') then
    raise exception 'choose daily, weekly or monthly' using errcode = 'invalid_parameter_value';
  end if;
  select price_paise into v_price from mymeal.plan_prices where kind = p_kind and active;
  if v_price is null then raise exception 'this plan is not available yet' using errcode = 'check_violation', detail = 'not_available'; end if;

  select * into v_open from mymeal.subscriptions where household_id = p_household and status in ('pending_payment', 'active', 'paused') for update;
  if found then
    if v_open.status = 'pending_payment' then
      update mymeal.subscriptions set plan_kind = p_kind, pending_amount_paise = v_price, checkout_opened_at = now() where id = v_open.id;   -- trying again, or another plan
      return query select v_open.id, v_price;
      return;
    elsif v_open.is_trial and v_open.status = 'active' then
      update mymeal.subscriptions set status = 'cancelled', period_ends_on = mymeal.india_today(), set_aside_for_checkout = true where id = v_open.id;   -- paying replaces the trial
    elsif v_open.status = 'active' and (v_open.grace_until is not null or v_open.period_ends_on <= mymeal.india_today() + 3) then
      update mymeal.subscriptions set next_plan_kind = nullif(p_kind, plan_kind) where id = v_open.id;
      perform mymeal.audit_billing('renewal_started', p_household, p_kind);
      return query select v_open.id, v_price;
      return;
    else
      raise exception 'you already have a plan' using errcode = 'unique_violation', detail = 'plan_open';
    end if;
  end if;
  insert into mymeal.subscriptions (household_id, status, plan_kind, pending_amount_paise)
    values (p_household, 'pending_payment', p_kind, v_price) returning id into v_id;
  perform mymeal.audit_billing('checkout_started', p_household, p_kind);
  return query select v_id, v_price;
end;
$function$;
