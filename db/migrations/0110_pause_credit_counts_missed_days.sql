-- MYAI-006: credit was counted from the calendar day of the tap, but a change after 6 pm cannot stop the next day's cooking. A pause late
-- at night and a resume after midnight gave a free day, and a pause in the morning with a resume that evening lost one.
-- paused_from is now the first day that is not cooked, and the credit runs to the first day that is cooked again.
-- A home already paused when this runs keeps its old date and gets at most two extra days.

create function mymeal.first_open_day(p_at timestamptz default now()) returns date
language sql stable set search_path to 'pg_catalog', 'pg_temp' as $$
  -- the first day whose meals can still be changed: tomorrow until 6 pm in India, then the day after (as before_cutoff)
  select (p_at at time zone 'Asia/Kolkata')::date + case when (p_at at time zone 'Asia/Kolkata')::time < time '18:00' then 1 else 2 end
$$;
revoke all on function mymeal.first_open_day(timestamptz) from public, anon;
grant execute on function mymeal.first_open_day(timestamptz) to authenticated, service_role;

CREATE OR REPLACE FUNCTION mymeal.pause_subscription(p_subscription uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'mymeal', 'pg_temp'
AS $function$
declare s mymeal.subscriptions;
begin
  select * into s from mymeal.subscriptions where id = p_subscription for update;
  if not found or s.household_id not in (select mymeal.my_households()) then
    raise exception 'subscription not found' using errcode = 'insufficient_privilege';
  end if;
  if s.status <> 'active' then raise exception 'only an active plan can be paused' using errcode = 'check_violation'; end if;
  if s.grace_until is not null then raise exception 'pay the missed payment before pausing' using errcode = 'check_violation', detail = 'grace'; end if;
  update mymeal.subscriptions set status = 'paused', paused_from = mymeal.first_open_day() where id = p_subscription;
  perform mymeal.audit_billing('subscription_paused', s.household_id);
end;
$function$;

CREATE OR REPLACE FUNCTION mymeal.resume_subscription(p_subscription uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'mymeal', 'pg_temp'
AS $function$
declare s mymeal.subscriptions; v_days integer;
begin
  select * into s from mymeal.subscriptions where id = p_subscription for update;
  if not found or s.household_id not in (select mymeal.my_households()) then
    raise exception 'subscription not found' using errcode = 'insufficient_privilege';
  end if;
  if s.status <> 'paused' then raise exception 'this plan is not paused' using errcode = 'check_violation'; end if;
  v_days := case when s.plan_kind in ('weekly', 'monthly') then greatest(0, mymeal.first_open_day() - s.paused_from) else 0 end;   -- the days not cooked
  update mymeal.subscriptions set status = 'active', paused_from = null, credit_days = credit_days + v_days,
    period_ends_on = case when period_ends_on is null then null else period_ends_on + v_days end
    where id = p_subscription;
  perform mymeal.audit_billing('subscription_resumed', s.household_id);
end;
$function$;
