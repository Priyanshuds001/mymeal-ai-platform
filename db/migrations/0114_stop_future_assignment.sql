-- MYAI-010: stopping an accepted assignment that had not begun tried to move it back to needs_assignment, which the status rule refuses.
-- It is now closed and a new open row takes its place, as for an assignment that has begun.

CREATE OR REPLACE FUNCTION mymeal.stop_assignment_after_today(p_assignment uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'mymeal', 'pg_temp'
AS $function$
declare a mymeal.assignments%rowtype; v_today date := mymeal.india_today();
begin
  if not mymeal.can('manage_cooks') then
    raise exception 'not allowed to manage cooks' using errcode = 'insufficient_privilege';
  end if;
  select * into a from mymeal.assignments where id = p_assignment for update;
  if not found or a.status not in ('requested', 'accepted', 'active') or coalesce(a.end_date, 'infinity') <= v_today then
    raise exception 'this home has no cook to replace' using errcode = 'check_violation';
  end if;
  if a.start_date > v_today then
    update mymeal.assignments set status = 'cancelled' where id = a.id;
    insert into mymeal.assignments (household_id, plan_id, status, visit_times, start_date, end_date, meals, visit_start, visit_end)
    values (a.household_id, a.plan_id, 'needs_assignment', a.visit_times, a.start_date, a.end_date, a.meals, a.visit_start, a.visit_end);
  else
    update mymeal.assignments set end_date = v_today where id = a.id;
    insert into mymeal.assignments (household_id, plan_id, status, visit_times, start_date, end_date, meals, visit_start, visit_end)
    values (a.household_id, a.plan_id, 'needs_assignment', a.visit_times, v_today + 1, a.end_date, a.meals, a.visit_start, a.visit_end);
  end if;
  perform mymeal.audit_auth('assignment_stop_after_today', a.cook_id, jsonb_build_object('assignment', a.id));
end;
$function$;
