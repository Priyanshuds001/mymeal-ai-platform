-- MYAI-062. Opening a checkout sets the free trial aside. Letting the checkout lapse gives it back (0070); cancelling it did not.
create function pg_temp.patch(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare v text := replace(pg_get_functiondef(p_fn), E'\r\n', E'\n');
begin
  if position(p_new in v) > 0 then return; end if;
  if position(p_old in v) = 0 then raise exception 'not found in %: %', p_fn, p_old; end if;
  execute replace(v, p_old, p_new);
end;
$$;
select pg_temp.patch('mymeal.cancel_subscription(uuid)', '  perform mymeal.audit_billing(''subscription_cancelled'', s.household_id);',
  '  if s.status = ''pending_payment'' then
    update mymeal.subscriptions set status = ''active'', period_ends_on = trial_ends_on, set_aside_for_checkout = false
      where household_id = s.household_id and set_aside_for_checkout and trial_ends_on >= mymeal.india_today();
  end if;
  perform mymeal.audit_billing(''subscription_cancelled'', s.household_id);');
drop function pg_temp.patch(regprocedure, text, text);
