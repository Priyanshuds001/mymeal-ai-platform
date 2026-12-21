-- Spec 011 AC-FAM-03, 07: the family page shows "Kulkarni family" and hides every ability a staff member switched off, so it needs the family's
-- name and the five switches. family_meals returns meals only. Same link rules as _link (on, unexpired, owner active), same answer for every
-- failure; nothing about any other home; service role only, as the other family functions.
create function mymeal.family_info(p_token text)
returns table (family_name text, can_view boolean, can_choose boolean, can_rate boolean, can_report boolean, can_message boolean)
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  return query
    select h.name, f.can_view, f.can_choose, f.can_rate, f.can_report, f.can_message
    from mymeal.family_links f
    join mymeal.households h on h.id = f.household_id
    join mymeal.users u on u.id = h.owner_id
    where f.token_hash = sha256(convert_to(coalesce(p_token, ''), 'utf8')) and f.active and f.expires_at > now() and u.active;
  if not found then raise exception 'this link is not working' using errcode = 'no_data_found'; end if;
end;
$$;

revoke all on function mymeal.family_info(text) from public, anon, authenticated;
grant execute on function mymeal.family_info(text) to service_role;
