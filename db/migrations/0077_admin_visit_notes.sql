-- Spec 025: unchecked dishes and leftovers for operations. Names only: no allergy, check reason or cook note.
create function mymeal.admin_visit_notes(p_days integer) returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.can('assign_cooks') then raise exception 'not allowed' using errcode = 'insufficient_privilege'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', v.id, 'householdId', v.household_id, 'code', mymeal.household_code(v.household_id), 'home', h.name,
      'cook', u.full_name, 'date', m.slot_date, 'slot', m.slot, 'unchecked', to_jsonb(v.unchecked),
      'leftovers', (select coalesce(jsonb_agg(jsonb_build_object('dish', l.dish, 'portion', l.portion, 'person', p.name) order by l.dish, p.name), '[]')
                    from mymeal.leftover_entries l left join mymeal.health_profiles p on p.id = l.profile_id where l.log_id = v.id)
    ) order by m.slot_date desc, v.uploaded_at desc), '[]')
    from mymeal.visit_logs v
    join mymeal.meals m on m.id = v.meal_id
    join mymeal.households h on h.id = v.household_id
    join mymeal.users u on u.id = v.cook_id
    where m.slot_date > mymeal.india_today() - (case when p_days = 30 then 30 else 7 end)
      and (cardinality(v.unchecked) > 0 or exists (select 1 from mymeal.leftover_entries l where l.log_id = v.id)));
end;
$$;
revoke all on function mymeal.admin_visit_notes(integer) from public, anon;
grant execute on function mymeal.admin_visit_notes(integer) to authenticated;
