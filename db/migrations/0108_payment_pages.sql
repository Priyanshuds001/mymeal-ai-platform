-- One open payment page per home (AC-SUB-12). The server keeps the gateway's id of the page it opened last, so it can close that page before
-- opening another. Otherwise a family could pay on an older page: for a plan they no longer chose, or twice.
-- Server only: no customer or staff member reads or writes this. Tested by db/tests/payment_pages.test.sql.
create table mymeal.payment_pages (
  household_id uuid primary key references mymeal.households (id) on delete cascade,
  subscription_id uuid not null references mymeal.subscriptions (id) on delete cascade,
  link_id text not null check (link_id <> ''),
  opened_at timestamptz not null default now()
);
create index payment_pages_subscription on mymeal.payment_pages (subscription_id);
alter table mymeal.payment_pages enable row level security;
create policy active_only on mymeal.payment_pages as restrictive for all to authenticated using ((select mymeal.is_active()));
revoke all on mymeal.payment_pages from public, anon, authenticated;

-- The page opened last, and whether its checkout is still waiting for the money.
create function mymeal.last_payment_page(p_household uuid) returns table (link_id text, waiting boolean)
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select p.link_id, s.status = 'pending_payment' from mymeal.payment_pages p join mymeal.subscriptions s on s.id = p.subscription_id
    where p.household_id = p_household
$$;

-- Remembers a new page and returns the one it replaces, if any. The checkout's row is locked, so of two taps at the same moment the second
-- always gets the first one's page back, to close it. A page that asks for another amount than the checkout now expects is refused: another
-- phone chose a different plan meanwhile.
create function mymeal.save_payment_page(p_subscription uuid, p_link text, p_amount_paise bigint) returns text
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_household uuid; v_old text;
begin
  select household_id into v_household from mymeal.subscriptions where id = p_subscription and status = 'pending_payment' and pending_amount_paise = p_amount_paise for update;
  if not found then raise exception 'this checkout is no longer open' using errcode = 'check_violation'; end if;
  select link_id into v_old from mymeal.payment_pages where household_id = v_household;
  insert into mymeal.payment_pages (household_id, subscription_id, link_id) values (v_household, p_subscription, p_link)
    on conflict (household_id) do update set subscription_id = excluded.subscription_id, link_id = excluded.link_id, opened_at = now();
  return v_old;
end;
$$;
revoke all on function mymeal.last_payment_page(uuid), mymeal.save_payment_page(uuid, text, bigint) from public, anon, authenticated;
grant execute on function mymeal.last_payment_page(uuid), mymeal.save_payment_page(uuid, text, bigint) to service_role;
