-- Spec 017 part A: the reads behind Overview, Operations today, Complaints, Safety log and plan review,
-- and closing a cook's report (AC-ADS-01 to 03, AC-ADM-22 to 33). Never edit applied migrations; this one is new.

alter table mymeal.cook_reports add column close_note text, add column closed_at timestamptz;

create function mymeal.admin_queue() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
declare v_complaints boolean := mymeal.can('manage_complaints'); v_ops boolean := mymeal.can('assign_cooks');
begin
  if not (v_complaints or v_ops) then raise exception 'not allowed' using errcode = 'insufficient_privilege'; end if;
  return jsonb_build_object(
    'complaints', case when v_complaints then (select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.id, 'type', c.type, 'householdId', c.household_id, 'code', mymeal.household_code(h.id), 'home', h.name, 'area', h.area,
        'cookId', c.cook_id, 'cook', cu.full_name, 'openedAt', c.opened_at, 'status', c.status, 'inSafetyLog', c.in_safety_log,
        'notes', to_jsonb(c.notes), 'detail', c.detail, 'phone', coalesce(h.whatsapp, ou.phone), 'fromCook', ob.role = 'cook'
      ) order by c.due_at), '[]')
      from mymeal.complaints c join mymeal.households h on h.id = c.household_id
      left join mymeal.users cu on cu.id = c.cook_id
      left join mymeal.users ou on ou.id = h.owner_id
      left join mymeal.users ob on ob.id = c.opened_by
      where c.status = 'open') else '[]'::jsonb end,
    -- a cook report already raised as a complaint is shown once, as the complaint
    'reports', case when v_complaints then (select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'no', r.report_no, 'cook', u.full_name, 'phone', u.phone, 'householdId', r.household_id,
        'code', case when r.household_id is null then null else mymeal.household_code(r.household_id) end,
        'topic', r.topic, 'detail', r.detail, 'createdAt', r.created_at
      ) order by r.created_at desc), '[]')
      from mymeal.cook_reports r join mymeal.users u on u.id = r.cook_id
      where r.status = 'open' and r.complaint_id is null) else '[]'::jsonb end,
    'changeRequests', case when v_ops then (select coalesce(jsonb_agg(jsonb_build_object(
        'id', q.id, 'householdId', q.household_id, 'code', mymeal.household_code(q.household_id)) order by q.created_at), '[]')
      from mymeal.change_requests q where q.status = 'open') else '[]'::jsonb end,
    'plansWaiting', case when v_ops then (select coalesce(jsonb_agg(jsonb_build_object(
        'planId', p.id, 'householdId', p.household_id, 'code', mymeal.household_code(p.household_id)) order by p.created_at), '[]')
      from mymeal.meal_plans p where p.status = 'pending_dietitian_review') else '[]'::jsonb end);
end;
$$;

create function mymeal.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.can('assign_cooks') then raise exception 'not allowed' using errcode = 'insufficient_privilege'; end if;
  return jsonb_build_object(
    'activeHomes', (select count(distinct household_id) from mymeal.subscriptions where status = 'active'),
    'rating', (select round(avg(taste), 1) from mymeal.meal_ratings where cook_id is not null),
    'ratings', (select count(*) from mymeal.meal_ratings where cook_id is not null));
end;
$$;

-- the last 30 days of what the rules stopped; who saw health data is added only for those who may read the audit log
create function mymeal.admin_safety() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.can('view_safety_log') then raise exception 'not allowed to see the safety log' using errcode = 'insufficient_privilege'; end if;
  return jsonb_build_object(
    'blocks', (select coalesce(jsonb_agg(x order by x ->> 'at' desc), '[]') from (
        select jsonb_build_object('id', v.id, 'at', v.created_at, 'rule', v.rule_id, 'outcome', v.outcome, 'ingredient', v.ingredient,
          'code', case when p.household_id is null then null else mymeal.household_code(p.household_id) end) as x
        from mymeal.validation_log v left join mymeal.meal_plans p on p.id = v.plan_id
        where v.outcome in ('blocked', 'escalated') and v.created_at > now() - interval '30 days'
        order by v.created_at desc limit 500) s),
    'complaints', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'at', c.opened_at, 'code', mymeal.household_code(c.household_id), 'type', c.type, 'open', c.status = 'open')
        order by c.opened_at desc), '[]')
      from mymeal.complaints c where (c.in_safety_log or c.type = 'allergy_safety') and c.opened_at > now() - interval '30 days'),
    'cooksFlagged', (select count(*) from mymeal.cook_profiles where suspended and removed_at is null),
    'views', case when mymeal.can('view_audit_log') then (select coalesce(jsonb_agg(x order by x ->> 'at' desc), '[]') from (
        select jsonb_build_object('id', a.id, 'at', a.created_at, 'who', u.full_name, 'role', a.actor_role, 'reason', a.reason,
          'code', case when a.subject_household_id is null then null else mymeal.household_code(a.subject_household_id) end) as x
        from mymeal.audit_log a left join mymeal.users u on u.id = a.actor_id
        where a.action in ('read_health_profile', 'reveal_health', 'review_plan') and a.created_at > now() - interval '30 days'
        order by a.created_at desc limit 200) s) else null end);
end;
$$;

create function mymeal.admin_review_queue() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.can('read_health') then raise exception 'not allowed to review plans' using errcode = 'insufficient_privilege'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('planId', p.id, 'code', mymeal.household_code(p.household_id), 'startDate', p.start_date,
      'reasons', to_jsonb(p.reasons)) order by p.start_date, p.created_at), '[]')
    from mymeal.meal_plans p
    where p.status = 'pending_dietitian_review'
      and not exists (select 1 from mymeal.dietitian_reviews r where r.plan_id = p.id and r.decision = 'approved'
                      and (p.last_change_at is null or r.created_at >= p.last_change_at)));
end;
$$;

-- opening a plan shows health details, so it is written to the audit log like any other health read (FR-ADM-09)
create function mymeal.admin_review_plan(p_plan uuid) returns jsonb
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare p mymeal.meal_plans; v_role text;
begin
  if not mymeal.can('read_health') then raise exception 'not allowed to review plans' using errcode = 'insufficient_privilege'; end if;
  select * into p from mymeal.meal_plans where id = p_plan and status = 'pending_dietitian_review';
  if not found then raise exception 'no plan waiting for review with that id' using errcode = 'no_data_found'; end if;
  select coalesce(admin_role, role) into v_role from mymeal.users where id = auth.uid();
  insert into mymeal.audit_log (actor_id, actor_role, actor_kind, subject_household_id, action, reason)
  values (auth.uid(), v_role, 'admin', p.household_id, 'review_plan', 'Flagged plan review');
  return jsonb_build_object(
    'planId', p.id, 'code', mymeal.household_code(p.household_id), 'startDate', p.start_date, 'endDate', p.end_date,
    'changedAt', p.last_change_at, 'reasons', to_jsonb(p.reasons),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('name', hp.name, 'diet', hp.diet, 'born', hp.birth_date,
        'conditions', to_jsonb(hp.conditions || hp.unmapped_conditions), 'medicines', to_jsonb(hp.medicines),
        'pregnant', hp.pregnant, 'breastfeeding', hp.breastfeeding,
        'allergies', (select coalesce(jsonb_agg(a.allergen || ' (' || a.severity || ')'), '[]') from mymeal.allergies a where a.profile_id = hp.id))
        order by hp.created_at), '[]') from mymeal.health_profiles hp where hp.household_id = p.household_id),
    'meals', (select coalesce(jsonb_agg(jsonb_build_object('date', m.slot_date, 'meal', m.slot, 'dish', r.name) order by m.slot_date, m.slot), '[]')
      from mymeal.meals m left join mymeal.recipes r on r.id = m.recipe_id where m.plan_id = p.id and m.status <> 'skipped'),
    'flags', (select coalesce(jsonb_agg(jsonb_build_object('rule', v.rule_id, 'outcome', v.outcome, 'ingredient', v.ingredient) order by v.created_at), '[]')
      from mymeal.validation_log v where v.plan_id = p.id and v.outcome in ('blocked', 'escalated')));
end;
$$;

-- the triggers from 0010 and 0012 still apply: no own household, a note unless approving, and the version that was opened
create function mymeal.admin_review_decide(p_plan uuid, p_decision text, p_notes text, p_seen timestamptz) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.can('read_health') then raise exception 'not allowed to review plans' using errcode = 'insufficient_privilege'; end if;
  if p_decision not in ('approved', 'rejected') then raise exception 'choose approve or reject' using errcode = 'invalid_parameter_value'; end if;
  perform 1 from mymeal.meal_plans where id = p_plan and status = 'pending_dietitian_review' for update;
  if not found then raise exception 'no plan waiting for review with that id' using errcode = 'no_data_found'; end if;
  insert into mymeal.dietitian_reviews (plan_id, reviewer_id, decision, notes, reviewed_change_at)
  values (p_plan, auth.uid(), p_decision, nullif(btrim(coalesce(p_notes, '')), ''), p_seen);
end;
$$;

create function mymeal.close_cook_report(p_report uuid, p_note text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_note text := btrim(coalesce(p_note, ''));
begin
  if not mymeal.can('manage_complaints') then raise exception 'not allowed to work on complaints' using errcode = 'insufficient_privilege'; end if;
  if v_note = '' then raise exception 'add a note before closing' using errcode = 'invalid_parameter_value'; end if;
  update mymeal.cook_reports set status = 'closed', close_note = v_note, closed_at = now() where id = p_report and status = 'open';
  if not found then raise exception 'no open report with that id' using errcode = 'no_data_found'; end if;
  perform mymeal.audit_auth('close_cook_report', null, jsonb_build_object('report', p_report));
end;
$$;

revoke execute on function mymeal.admin_queue(), mymeal.admin_overview(), mymeal.admin_safety(), mymeal.admin_review_queue(),
  mymeal.admin_review_plan(uuid), mymeal.admin_review_decide(uuid, text, text, timestamptz), mymeal.close_cook_report(uuid, text)
  from public, anon;
grant execute on function mymeal.admin_queue(), mymeal.admin_overview(), mymeal.admin_safety(), mymeal.admin_review_queue(),
  mymeal.admin_review_plan(uuid), mymeal.admin_review_decide(uuid, text, text, timestamptz), mymeal.close_cook_report(uuid, text)
  to authenticated, service_role;
