-- AC-ADM-38: a home that staff deleted before it ever had a subscription still waited for a cook. Only a subscription said that a
-- service had ended, so the staff screens offered to assign a cook to it. The deletion itself now says so.

-- Deleted by staff, and the customer has not started again since. Unlike home_is_deleted (0098), a home that came back and whose
-- new plan later ran out is an ended plan here, not a deleted home.
create function mymeal.home_stays_deleted(p_household uuid) returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select exists (select 1 from mymeal.audit_log d where d.action = 'delete_home' and d.subject_household_id = p_household)
     and not exists (select 1 from mymeal.subscriptions s where s.household_id = p_household
                     and (s.status in ('pending_payment', 'active', 'paused')
                          or s.created_at > (select max(d.created_at) from mymeal.audit_log d where d.action = 'delete_home' and d.subject_household_id = p_household)))
$$;
revoke all on function mymeal.home_stays_deleted(uuid) from public, anon, authenticated;

create function pg_temp.patch(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare v text := replace(pg_get_functiondef(p_fn), E'\r\n', E'\n');
begin
  if position(p_old in v) = 0 then raise exception 'not found in %: %', p_fn, p_old; end if;
  execute replace(v, p_old, p_new);
end;
$$;

-- not waiting for a cook
select pg_temp.patch('mymeal.admin_homes()',
  'or not exists (select 1 from mymeal.subscriptions s where s.household_id = h.id)',
  'or (not exists (select 1 from mymeal.subscriptions s where s.household_id = h.id) and not mymeal.home_stays_deleted(h.id))');

-- and no cook can be sent there, for example from a page that was already open
select pg_temp.patch('mymeal.assign_home(uuid, jsonb, date, date, uuid, text)',
  'if not found then raise exception ''no such home'' using errcode = ''no_data_found''; end if;',
  'if not found then raise exception ''no such home'' using errcode = ''no_data_found''; end if;
  if mymeal.home_stays_deleted(p_household) then raise exception ''this home was deleted, so it cannot get a cook'' using errcode = ''check_violation''; end if;');

-- the customer list and the home's page say it
select pg_temp.patch('mymeal.admin_customers()', '''status'', s.status,', '''status'', s.status, ''deleted'', mymeal.home_stays_deleted(h.id),');
select pg_temp.patch('mymeal.admin_home(uuid)', '''status'', s.status,', '''status'', s.status, ''deleted'', mymeal.home_stays_deleted(h.id),');

-- the Supabase CLI applies every migration in one session, where the next file creates this again
drop function pg_temp.patch(regprocedure, text, text);
