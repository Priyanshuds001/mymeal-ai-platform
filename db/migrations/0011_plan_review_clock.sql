-- Spec 006 / 0011: a change is timed with the real clock, so an approval written earlier in the same transaction is correctly stale.
-- (Review rows already use clock_timestamp(); now() would give a change the transaction's start time.)
create or replace function mymeal.touch_plan_after_change(p_plan uuid) returns void
language sql security definer set search_path = mymeal, pg_temp as $$
  update mymeal.meal_plans
    set last_change_at = clock_timestamp(),
        status = case when medical_flag and status <> 'rejected' then 'pending_dietitian_review' else status end
    where id = p_plan
$$;
