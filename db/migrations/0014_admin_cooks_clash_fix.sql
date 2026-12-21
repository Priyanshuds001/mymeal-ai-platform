-- Spec 007 part A fix: appending a bare string to a text[] was read as an array literal, so a clash raised 22P02
-- instead of the intended check_violation. Only assign_cook changes; the cast makes both appends explicit.
create or replace function mymeal.assign_cook(p_assignment uuid, p_cook uuid, p_override_reason text default null) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare a mymeal.assignments%rowtype; v_clashes text[] := '{}'; v_reason text := btrim(coalesce(p_override_reason, ''));
begin
  if not mymeal.can('assign_cooks') then
    raise exception 'not allowed to assign cooks' using errcode = 'insufficient_privilege';
  end if;
  select * into a from mymeal.assignments where id = p_assignment for update;
  if not found then raise exception 'no such assignment' using errcode = 'no_data_found'; end if;
  if a.status <> 'needs_assignment' then raise exception 'this home is not waiting for a cook' using errcode = 'check_violation'; end if;
  if cardinality(a.meals) = 0 or a.start_date is null or a.visit_start is null or a.visit_end is null then
    raise exception 'choose the meals, dates and visit time first' using errcode = 'check_violation';
  end if;

  if exists (select 1 from mymeal.assignments o
             where o.cook_id = p_cook and o.id <> a.id and o.status in ('requested', 'accepted', 'active')
               and o.start_date <= coalesce(a.end_date, 'infinity') and a.start_date <= coalesce(o.end_date, 'infinity')
               and o.visit_start < a.visit_end and a.visit_start < o.visit_end) then
    v_clashes := v_clashes || 'cook_busy'::text;
  end if;
  if exists (select 1 from mymeal.assignments o
             where o.household_id = a.household_id and o.id <> a.id and o.cook_id is not null and o.status in ('requested', 'accepted', 'active')
               and o.start_date <= coalesce(a.end_date, 'infinity') and a.start_date <= coalesce(o.end_date, 'infinity')
               and o.meals && a.meals) then
    v_clashes := v_clashes || 'home_covered'::text;
  end if;
  if cardinality(v_clashes) > 0 and v_reason = '' then
    raise exception 'clash: %', array_to_string(v_clashes, ',') using errcode = 'check_violation';
  end if;

  update mymeal.assignments set cook_id = p_cook, status = 'requested', decline_reason = null, declined_by = null where id = a.id;
  insert into mymeal.notifications (user_id, message) values (p_cook, 'A new home is waiting for your answer.');
  perform mymeal.audit_auth('assign_cook', p_cook, jsonb_build_object('assignment', a.id, 'household', a.household_id, 'clashes', v_clashes, 'override_reason', nullif(v_reason, '')));
end;
$$;
