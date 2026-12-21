-- AC-SUB-18, 19: a cancelled plan keeps cooking to its paid end date, but only if something was paid.
-- A cancelled trial ends at once, and a cancelled never-paid checkout gives no service, even though both carry an end date of today.
create or replace function mymeal.require_service() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if new.status = 'confirmed' and old.status is distinct from 'confirmed'
     and auth.uid() is not null
     and (select enforce_access from mymeal.billing_settings)
     and not exists (
       select 1 from mymeal.subscriptions s
       where s.household_id = new.household_id
         and (s.status = 'active'
              or (s.status = 'cancelled' and s.period_ends_on >= mymeal.india_today()
                  and exists (select 1 from mymeal.payments p where p.subscription_id = s.id and p.status = 'captured')))
     ) then
    raise exception 'choose a plan to confirm a new week' using errcode = 'check_violation', detail = 'plan_needed';
  end if;
  return new;
end;
$$;
