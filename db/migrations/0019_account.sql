-- Spec 013 part A: the customer account screens.
-- 1. Notifications carry a kind and a screen target from a FIXED list (AC-ACC-13): a notice can never send the app to a free link.
-- 2. One open cook-change request per household (AC-ACC-09), enforced here so two quick taps or two phones cannot make two.
-- 3. my_cook(): the customer sees the assigned cook's name and visit times only after the cook accepted (007 AC-ADM-13), and never their phone.

alter table mymeal.notifications
  add column kind text check (kind in ('cook', 'meal', 'plan', 'nutrition', 'payment')),
  add column target text check (target in ('my_plan', 'today', 'plan', 'nutrition', 'subscription'));

-- the one notice 0013 writes for a customer when a cook accepts; older notices keep no kind and show without a link
update mymeal.notifications set kind = 'cook', target = 'my_plan'
  where kind is null and message like '% will be cooking for you%';

create unique index change_requests_one_open on mymeal.change_requests (household_id) where status = 'open';

create function mymeal.my_cook() returns table (cook_name text, visit_times text, status text)
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select u.full_name, a.visit_times, a.status
  from mymeal.assignments a
  join mymeal.users u on u.id = a.cook_id
  where a.household_id in (select mymeal.my_households())
    and a.status in ('accepted', 'active')
  order by a.created_at desc
  limit 1
$$;
revoke all on function mymeal.my_cook() from public;
grant execute on function mymeal.my_cook() to authenticated;
