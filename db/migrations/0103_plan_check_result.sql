-- AC-PLN-22: only staff may read mymeal.dietitian_reviews, because it holds the reviewer's private note. The customer's app read that
-- table to learn whether a plan was approved, saw nothing, and kept "Confirm week" closed for ever. This gives the owner of the plan the
-- result of the latest check: never the note, nor who made the check. confirm_plan still decides whether the week can be confirmed.
create function mymeal.plan_check_result(p_plan uuid)
returns table (decision text, created_at timestamptz, reviewed_change_at timestamptz)
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select r.decision, r.created_at, r.reviewed_change_at
  from mymeal.dietitian_reviews r
  join mymeal.meal_plans p on p.id = r.plan_id
  where r.plan_id = p_plan and p.household_id in (select mymeal.my_households())
  order by r.created_at desc
  limit 1
$$;
revoke all on function mymeal.plan_check_result(uuid) from public, anon;
grant execute on function mymeal.plan_check_result(uuid) to authenticated, service_role;
