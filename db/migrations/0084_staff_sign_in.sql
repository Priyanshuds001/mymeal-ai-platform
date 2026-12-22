-- Spec 028: what the staff sign-in page needs. The rule that the database requires the code is in 0085.

-- when each staff session was last used (AC-ASI-10)
create table mymeal.staff_sessions (
  session_id uuid primary key,
  user_id uuid not null references mymeal.users (id) on delete cascade,
  last_used_at timestamptz not null default now()
);
alter table mymeal.staff_sessions enable row level security;
create policy active_only on mymeal.staff_sessions as restrictive for all to authenticated using ((select mymeal.is_active()));
revoke all on mymeal.staff_sessions from public, anon, authenticated;
grant all on mymeal.staff_sessions to service_role;

create function mymeal.staff_session_expired() returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select exists (select 1 from mymeal.staff_sessions
    where session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid and last_used_at < now() - interval '12 hours')
$$;

-- AC-ASI-02, 03, 12: may this address be sent a link? Server only, so nobody can ask who is staff.
create function mymeal.staff_link_for(p_email text) returns text
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_account uuid;
  v_confirmed timestamptz;
  u mymeal.users;
begin
  select id, email_confirmed_at into v_account, v_confirmed from auth.users where lower(email) = v_email;
  select * into u from mymeal.users where id = v_account;
  if u.id is not null and not u.active then return null; end if;
  if u.role in ('admin', 'dietitian') then return 'staff'; end if;
  -- an invite turns into the role only when a new address is confirmed (AC-ASI-06)
  if v_confirmed is null and exists (select 1 from mymeal.staff_invites where email = v_email and used_at is null and expires_at > now()) then
    return 'invited';
  end if;
  return null;
end;
$$;

-- what a signed-in person may learn about themselves before the code is entered
create function mymeal.my_staff_state() returns jsonb
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select jsonb_build_object(
    'staff', exists (select 1 from mymeal.users where id = auth.uid() and active and role in ('admin', 'dietitian')),
    'expired', mymeal.staff_session_expired())
$$;

-- false once the session has gone unused for 12 hours; otherwise counts this as a use
create function mymeal.touch_staff_session() returns boolean
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_session uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
begin
  if v_session is null or mymeal.staff_session_expired() then return false; end if;
  insert into mymeal.staff_sessions (session_id, user_id)
    select v_session, id from mymeal.users where id = auth.uid() and active and role in ('admin', 'dietitian')
    on conflict (session_id) do update set last_used_at = now();
  return true;
end;
$$;

-- AC-ASI-09: checks and records; the server then removes the authenticator
create function mymeal.admin_log_mfa_reset(p_user uuid) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.can('manage_team') or p_user = auth.uid() then
    raise exception 'not allowed to reset this authenticator' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from mymeal.users where id = p_user and role in ('admin', 'dietitian')) then
    raise exception 'not a staff account' using errcode = 'invalid_parameter_value';
  end if;
  perform mymeal.audit_auth('staff_mfa_reset', p_user, '{}'::jsonb);
end;
$$;

revoke all on function mymeal.staff_session_expired(), mymeal.staff_link_for(text), mymeal.my_staff_state(), mymeal.touch_staff_session(),
  mymeal.admin_log_mfa_reset(uuid) from public, anon, authenticated;
grant execute on function mymeal.staff_link_for(text) to service_role;
grant execute on function mymeal.my_staff_state(), mymeal.touch_staff_session(), mymeal.admin_log_mfa_reset(uuid) to authenticated;
