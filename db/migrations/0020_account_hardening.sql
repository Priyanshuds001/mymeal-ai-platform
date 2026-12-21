-- Spec 013 part A hardening, from the security review of 0019.
-- 1. A customer may only mark their own notice read; every other column (message, kind, target, channel, created_at) is server-written.
-- 2. A customer may only open a request: status must be 'open' and no decision fields may be set (so the one-open index cannot be sidestepped).
-- 3. The "cook accepted" notice gets its kind and target from a trigger, so new ones link to My plan (0013 writes none).
-- 4. my_cook() skips a cook who has been turned off and breaks ties the same way every time.

revoke update on mymeal.notifications from authenticated;
grant update (read_at) on mymeal.notifications to authenticated;

drop policy change_requests_insert on mymeal.change_requests;
create policy change_requests_insert on mymeal.change_requests for insert to authenticated
  with check (
    requested_by = auth.uid()
    and household_id in (select mymeal.my_households())
    and status = 'open' and decided_by is null and decided_at is null
  );

create function mymeal.set_notice_kind() returns trigger language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if new.kind is null and new.message like '% will be cooking for you.' then
    new.kind := 'cook';
    new.target := 'my_plan';
  end if;
  return new;
end $$;
revoke all on function mymeal.set_notice_kind() from public;
create trigger notifications_set_kind before insert on mymeal.notifications
  for each row execute function mymeal.set_notice_kind();

create or replace function mymeal.my_cook() returns table (cook_name text, visit_times text, status text)
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select u.full_name, a.visit_times, a.status
  from mymeal.assignments a
  join mymeal.users u on u.id = a.cook_id
  where a.household_id in (select mymeal.my_households())
    and a.status in ('accepted', 'active')
    and u.active
  order by a.created_at desc, a.id
  limit 1
$$;
revoke all on function mymeal.my_cook() from public, anon;
grant execute on function mymeal.my_cook() to authenticated;
