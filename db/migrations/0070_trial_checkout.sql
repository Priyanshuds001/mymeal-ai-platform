-- Spec 010: starting a checkout cancelled the trial before any money arrived. The remaining trial days now still count
-- while the payment is pending, and the trial comes back if the checkout expires. One open subscription per home still holds
-- (AC-SUB-05). Tested by db/tests/trial_checkout.test.sql.

alter table mymeal.subscriptions add column set_aside_for_checkout boolean not null default false;

create function mymeal.trial_set_aside(p_household uuid, p_day date) returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select exists (select 1 from mymeal.subscriptions t where t.household_id = p_household and t.set_aside_for_checkout and t.trial_ends_on >= p_day)
     and exists (select 1 from mymeal.subscriptions p where p.household_id = p_household and p.status = 'pending_payment')
$$;
revoke all on function mymeal.trial_set_aside(uuid, date) from public, anon, authenticated;

create function mymeal.restore_trial() returns trigger language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  update mymeal.subscriptions set status = 'active', period_ends_on = trial_ends_on, set_aside_for_checkout = false
    where household_id = new.household_id and set_aside_for_checkout and trial_ends_on >= mymeal.india_today();
  return null;
end $$;
create trigger subscriptions_restore_trial after update of status on mymeal.subscriptions
  for each row when (old.status = 'pending_payment' and new.status = 'expired') execute function mymeal.restore_trial();

create function pg_temp.patch(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_fn); n text := replace(pg_get_functiondef(p_fn), p_old, p_new);
begin
  if n = d then raise exception '% was not changed', p_fn; end if;
  execute n;
end $$;
select pg_temp.patch('mymeal.begin_checkout(uuid, text)', 'set status = ''cancelled'', period_ends_on = mymeal.india_today() where id = v_open.id;',
  'set status = ''cancelled'', period_ends_on = mymeal.india_today(), set_aside_for_checkout = true where id = v_open.id;');
select pg_temp.patch('mymeal.meals_paid(uuid, date)', 'select not coalesce(', 'select mymeal.trial_set_aside(p_household, p_day) or not coalesce(');
select pg_temp.patch('mymeal.require_service()', 'and not exists (', 'and not mymeal.trial_set_aside(new.household_id, mymeal.india_today())
     and not exists (');

-- the Supabase CLI applies every migration in one session, where the next file creates this again
drop function pg_temp.patch(regprocedure, text, text);
