-- Spec 003 / 0006: auth and roles. Tested by db/tests/auth.test.sql.
create extension if not exists pgcrypto with schema extensions;

-- ---------- users: switch-off flag, language, audit extras ----------
alter table mymeal.users add column active boolean not null default true;
alter table mymeal.users add column language text not null default 'en' check (language in ('en', 'hi', 'mr'));

alter table mymeal.audit_log add column subject_user_id uuid;
alter table mymeal.audit_log add column details jsonb;
alter table mymeal.audit_log add column actor_kind text not null default 'user' check (actor_kind in ('user', 'admin', 'service', 'system'));

-- ---------- new tables: no grants, row-level security on, so only server-side functions reach them ----------
create table mymeal.cook_credentials (
  user_id uuid primary key references mymeal.users (id) on delete cascade,
  sign_in_name text not null check (btrim(sign_in_name) <> '' and length(sign_in_name) <= 40),
  sign_in_key text not null unique,
  pin_hash text not null,
  failed_count integer not null default 0,
  locked_until timestamptz,
  lockouts timestamptz[] not null default '{}',
  admin_reset_required boolean not null default false,
  updated_at timestamptz not null default now()
);

create table mymeal.auth_throttle (
  key text not null,
  at timestamptz not null default now()
);
create index auth_throttle_key_at on mymeal.auth_throttle (key, at);

create table mymeal.staff_invites (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email = lower(btrim(email))),
  admin_role text not null check (admin_role in ('super_admin', 'operations', 'support', 'ai_quality')),
  invited_by uuid references mymeal.users (id),
  expires_at timestamptz not null default now() + interval '7 days',
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index staff_invites_one_open on mymeal.staff_invites (email) where used_at is null;

alter table mymeal.cook_credentials enable row level security;
alter table mymeal.auth_throttle enable row level security;
alter table mymeal.staff_invites enable row level security;
revoke all on mymeal.cook_credentials, mymeal.auth_throttle, mymeal.staff_invites from public, anon, authenticated;
grant all on mymeal.cook_credentials, mymeal.auth_throttle, mymeal.staff_invites to service_role;

-- ---------- who is active, and the permission table (AC-AUTH-26, 27) ----------
create function mymeal.is_active() returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select coalesce((select active from mymeal.users where id = auth.uid()), false)
$$;

-- Same matrix as lib/auth/permissions.ts. A switched-off person can do nothing.
create function mymeal.can(p_action text) returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select coalesce((
    select
      case when u.role = 'dietitian' then 'dietitian' when u.role = 'admin' then u.admin_role end
        = any (
          case p_action
            when 'manage_team' then array['super_admin']
            when 'assign_cooks' then array['super_admin', 'operations']
            when 'manage_cooks' then array['super_admin', 'operations']
            when 'view_customers' then array['super_admin', 'operations', 'support']
            when 'read_health' then array['super_admin', 'ai_quality', 'dietitian']
            when 'whatsapp' then array['super_admin', 'operations', 'support']
            when 'payments' then array['super_admin', 'operations', 'support']
            when 'ai_config' then array['super_admin']
            when 'ai_monitoring' then array['super_admin', 'ai_quality']
            else array[]::text[]
          end)
    from mymeal.users u where u.id = auth.uid() and u.active
  ), false)
$$;

create function mymeal.is_service() returns boolean
language sql stable set search_path = pg_catalog, pg_temp as $$
  select coalesce(current_setting('role', true), '') = 'service_role'
$$;

-- ---------- the 0002 helpers now ignore a switched-off person ----------
create or replace function mymeal.my_role() returns text
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select role from mymeal.users where id = auth.uid() and active
$$;

create or replace function mymeal.my_admin_role() returns text
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select admin_role from mymeal.users where id = auth.uid() and active
$$;

create or replace function mymeal.is_admin(roles text[] default null) returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select exists (
    select 1 from mymeal.users
    where id = auth.uid() and active and role = 'admin' and (roles is null or admin_role = any (roles))
  )
$$;

create or replace function mymeal.my_households() returns setof uuid
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select id from mymeal.households where owner_id = auth.uid() and mymeal.is_active()
$$;

create or replace function mymeal.cook_households(statuses text[]) returns setof uuid
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select household_id from mymeal.assignments
  where cook_id = auth.uid() and status = any (statuses) and mymeal.is_active()
$$;

create or replace function mymeal.cook_profile_ids(statuses text[]) returns setof uuid
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select hp.id from mymeal.health_profiles hp
  join mymeal.assignments a on a.household_id = hp.household_id
  where a.cook_id = auth.uid() and a.status = any (statuses) and mymeal.is_active()
$$;

create or replace function mymeal.can_review_health() returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select mymeal.can('read_health')
$$;

create or replace function mymeal.can_read_payments() returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select mymeal.can('payments')
$$;

create or replace function mymeal.read_health_profile(p_profile_id uuid, p_reason text)
returns mymeal.health_profiles
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  v_role text;
  v_admin text;
  r mymeal.health_profiles;
begin
  if not mymeal.can('read_health') then
    raise exception 'not allowed to read health profiles' using errcode = 'insufficient_privilege';
  end if;
  select role, admin_role into v_role, v_admin from mymeal.users where id = auth.uid();
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'a reason is required to read a health profile' using errcode = 'invalid_parameter_value';
  end if;
  select * into r from mymeal.health_profiles where id = p_profile_id;
  if not found then
    raise exception 'profile not found' using errcode = 'no_data_found';
  end if;
  insert into mymeal.audit_log (actor_id, actor_role, subject_profile_id, subject_household_id, action, reason)
  values (auth.uid(), coalesce(v_admin, v_role), r.id, r.household_id, 'read_health_profile', btrim(p_reason));
  return r;
end;
$$;

-- a switched-off person is refused by every table, whatever their token still says (AC-AUTH-27)
do $do$
declare r record;
begin
  for r in select tablename from pg_tables
           where schemaname = 'mymeal' and tablename not in ('cook_credentials', 'auth_throttle', 'staff_invites')
  loop
    execute format('create policy active_only on mymeal.%I as restrictive for all to authenticated using ((select mymeal.is_active()))', r.tablename);
  end loop;
end
$do$;

-- ---------- users: a person edits only their own name and language (AC-AUTH-09, 21) ----------
revoke insert, update, delete on mymeal.users from authenticated;
grant update (full_name, language) on mymeal.users to authenticated;
create policy users_update_self on mymeal.users for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- second layer: even with wider grants, a signed-in caller cannot change who they are
create function mymeal.guard_user_update() returns trigger
language plpgsql set search_path = mymeal, pg_temp as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.id is distinct from old.id or new.role is distinct from old.role
          or new.admin_role is distinct from old.admin_role or new.active is distinct from old.active
          or new.phone is distinct from old.phone) then
    raise exception 'role, status and phone cannot be changed from the app' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;
create trigger users_guard before update on mymeal.users for each row execute function mymeal.guard_user_update();

-- the last active super admin stays (AC-AUTH-24); row locks make two simultaneous demotions queue up
create function mymeal.keep_one_super_admin() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_others integer;
begin
  if old.role = 'admin' and old.admin_role = 'super_admin' and old.active
     and (tg_op = 'DELETE'
          or not (new.role = 'admin' and new.admin_role = 'super_admin' and new.active)) then
    perform 1 from mymeal.users where role = 'admin' and admin_role = 'super_admin' and active order by id for update;
    select count(*) into v_others from mymeal.users
      where role = 'admin' and admin_role = 'super_admin' and active and id <> old.id;
    if v_others = 0 then
      raise exception 'the last active super admin cannot be removed, switched off or demoted'
        using errcode = 'integrity_constraint_violation';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
create trigger users_keep_super_admin before update or delete on mymeal.users
  for each row execute function mymeal.keep_one_super_admin();

-- ---------- a new sign-in becomes a mymeal.users row (AC-AUTH-06, 07, 10, 23) ----------
-- Only server-set app_metadata can make a cook. Browser-set metadata decides nothing. Staff come only from an invite
-- and a confirmed email.
create function mymeal.handle_new_auth_user() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  v_invite mymeal.staff_invites;
  v_role text := 'customer';
  v_admin text := null;
begin
  if new.raw_app_meta_data ->> 'role' = 'cook' then
    v_role := 'cook';
  elsif new.email is not null and new.email_confirmed_at is not null then
    select * into v_invite from mymeal.staff_invites
      where email = lower(btrim(new.email)) and used_at is null and expires_at > now() for update;
    if found then
      v_role := 'admin';
      v_admin := v_invite.admin_role;
      update mymeal.staff_invites set used_at = now() where id = v_invite.id;
    end if;
  end if;
  insert into mymeal.users (id, role, admin_role, full_name, phone)
  values (new.id, v_role, v_admin, nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), new.phone);
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function mymeal.handle_new_auth_user();

-- the emailed link is clicked later, or the phone number changes
create function mymeal.handle_auth_user_update() returns trigger
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_invite mymeal.staff_invites;
begin
  if new.phone is distinct from old.phone then
    update mymeal.users set phone = new.phone where id = new.id;
  end if;
  if new.email is not null and new.email_confirmed_at is not null and old.email_confirmed_at is null then
    select * into v_invite from mymeal.staff_invites
      where email = lower(btrim(new.email)) and used_at is null and expires_at > now() for update;
    if found and exists (select 1 from mymeal.users where id = new.id and role = 'customer') then
      update mymeal.staff_invites set used_at = now() where id = v_invite.id;
      update mymeal.users set role = 'admin', admin_role = v_invite.admin_role where id = new.id;
    end if;
  end if;
  return new;
end;
$$;
create trigger on_auth_user_updated after update of email_confirmed_at, phone on auth.users
  for each row execute function mymeal.handle_auth_user_update();

-- ---------- throttle counters in Postgres (AC-AUTH-04, 05) ----------
create function mymeal.throttle_hit(p_key text, p_max integer, p_window_sec integer) returns jsonb
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_count integer; v_oldest timestamptz;
begin
  perform pg_advisory_xact_lock(hashtext(p_key));
  delete from mymeal.auth_throttle where key = p_key and at <= now() - make_interval(secs => p_window_sec);
  select count(*), min(at) into v_count, v_oldest from mymeal.auth_throttle where key = p_key;
  if v_count >= p_max then
    return jsonb_build_object('allowed', false,
      'retry_after_sec', greatest(1, ceil(extract(epoch from (v_oldest + make_interval(secs => p_window_sec) - now())))::integer));
  end if;
  insert into mymeal.auth_throttle (key) values (p_key);
  return jsonb_build_object('allowed', true, 'retry_after_sec', 0);
end;
$$;

create function mymeal.throttle_count(p_key text, p_window_sec integer) returns jsonb
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select jsonb_build_object('count', count(*),
    'retry_after_sec', coalesce(greatest(1, ceil(extract(epoch from (min(at) + make_interval(secs => p_window_sec) - now())))::integer), 0))
  from mymeal.auth_throttle where key = p_key and at > now() - make_interval(secs => p_window_sec)
$$;

create function mymeal.throttle_reset(p_key text) returns void
language sql security definer set search_path = mymeal, pg_temp as $$
  delete from mymeal.auth_throttle where key = p_key
$$;

-- ---------- cook name + PIN (AC-AUTH-12 to 20) ----------
create function mymeal.audit_auth(p_action text, p_subject uuid, p_details jsonb) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_kind text; v_role text;
begin
  if mymeal.is_service() then
    v_kind := 'service'; v_role := 'service';
  else
    v_kind := 'admin'; select coalesce(admin_role, role) into v_role from mymeal.users where id = auth.uid();
  end if;
  insert into mymeal.audit_log (actor_id, actor_role, actor_kind, subject_user_id, action, details)
  values (case when v_kind = 'admin' then auth.uid() end, v_role, v_kind, p_subject, p_action, p_details);
end;
$$;

create function mymeal.end_sessions(p_user uuid) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
begin
  delete from auth.refresh_tokens where user_id::text = p_user::text;
  delete from auth.sessions where user_id = p_user;
end;
$$;

create function mymeal.set_cook_pin(p_user uuid, p_name text, p_pin text) returns void
language plpgsql security definer set search_path = mymeal, extensions, pg_temp as $$
declare v_name text := btrim(coalesce(p_name, ''));
begin
  if not (mymeal.is_service() or mymeal.can('manage_cooks')) then
    raise exception 'not allowed to set a cook PIN' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from mymeal.users where id = p_user and role = 'cook') then
    raise exception 'that person is not a cook' using errcode = 'invalid_parameter_value';
  end if;
  if v_name = '' or length(v_name) > 40 then
    raise exception 'the sign-in name must be 1 to 40 characters' using errcode = 'invalid_parameter_value';
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{4}$' then
    raise exception 'the PIN must be exactly 4 digits' using errcode = 'invalid_parameter_value';
  end if;
  if p_pin ~ '^([0-9])\1{3}$'
     or p_pin in ('0123', '1234', '2345', '3456', '4567', '5678', '6789', '3210', '4321', '5432', '6543', '7654', '8765', '9876') then
    raise exception 'that PIN is too easy to guess' using errcode = 'invalid_parameter_value';
  end if;
  insert into mymeal.cook_credentials (user_id, sign_in_name, sign_in_key, pin_hash)
  values (p_user, v_name, lower(normalize(v_name, nfkc)), crypt(p_pin, gen_salt('bf', 10)))
  on conflict (user_id) do update set
    sign_in_name = excluded.sign_in_name, sign_in_key = excluded.sign_in_key, pin_hash = excluded.pin_hash,
    failed_count = 0, locked_until = null, lockouts = '{}', admin_reset_required = false, updated_at = now();
  perform mymeal.end_sessions(p_user);
  perform mymeal.audit_auth('cook_pin_set', p_user, jsonb_build_object('sign_in_name', v_name));
end;
$$;

-- Always does one hash comparison, so a wrong name and a wrong PIN look the same (AC-AUTH-16).
create function mymeal.verify_cook_pin(p_name text, p_pin text) returns jsonb
language plpgsql security definer set search_path = mymeal, extensions, pg_temp as $$
declare
  c mymeal.cook_credentials;
  v_match boolean;
  v_active boolean;
  v_lockouts timestamptz[];
  v_wrong constant jsonb := jsonb_build_object('ok', false, 'reason', 'wrong');
begin
  if p_name is null or p_pin is null then
    perform crypt('0000', gen_salt('bf', 10));
    return v_wrong;
  end if;
  select * into c from mymeal.cook_credentials
    where sign_in_key = lower(normalize(btrim(p_name), nfkc)) for update;
  if not found then
    perform crypt(p_pin, gen_salt('bf', 10));
    return v_wrong;
  end if;
  v_match := crypt(p_pin, c.pin_hash) = c.pin_hash;
  select active into v_active from mymeal.users where id = c.user_id;

  if c.locked_until is not null and c.locked_until > now() then
    return jsonb_build_object('ok', false, 'reason', 'locked');          -- attempts while locked are not counted
  end if;
  if c.admin_reset_required then
    return case when v_match then jsonb_build_object('ok', false, 'reason', 'admin_reset') else v_wrong end;
  end if;
  if not v_active then
    return case when v_match then jsonb_build_object('ok', false, 'reason', 'inactive') else v_wrong end;
  end if;
  if v_match then
    update mymeal.cook_credentials set failed_count = 0, locked_until = null, updated_at = now() where user_id = c.user_id;
    return jsonb_build_object('ok', true, 'user_id', c.user_id);
  end if;

  if c.failed_count + 1 >= 5 then
    v_lockouts := array(select t from unnest(c.lockouts) t where t > now() - interval '24 hours') || now();
    update mymeal.cook_credentials set failed_count = 0, locked_until = now() + interval '15 minutes',
      lockouts = v_lockouts, admin_reset_required = coalesce(array_length(v_lockouts, 1), 0) >= 3, updated_at = now()
      where user_id = c.user_id;
    if coalesce(array_length(v_lockouts, 1), 0) >= 3 then
      perform mymeal.audit_auth('cook_pin_admin_reset_required', c.user_id, jsonb_build_object('sign_in_name', c.sign_in_name));
    end if;
  else
    update mymeal.cook_credentials set failed_count = failed_count + 1, updated_at = now() where user_id = c.user_id;
  end if;
  return v_wrong;
end;
$$;

-- ---------- staff management (AC-AUTH-22, 24, 25) ----------
create function mymeal.invite_staff(p_email text, p_admin_role text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if not mymeal.can('manage_team') then
    raise exception 'not allowed to invite staff' using errcode = 'insufficient_privilege';
  end if;
  if p_admin_role is null or p_admin_role not in ('super_admin', 'operations', 'support', 'ai_quality') then
    raise exception 'unknown admin role' using errcode = 'invalid_parameter_value';
  end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'not an email address' using errcode = 'invalid_parameter_value';
  end if;
  delete from mymeal.staff_invites where email = v_email and used_at is null;
  insert into mymeal.staff_invites (email, admin_role, invited_by) values (v_email, p_admin_role, auth.uid());
  insert into mymeal.audit_log (actor_id, actor_role, actor_kind, action, details)
  values (auth.uid(), mymeal.my_admin_role(), 'admin', 'staff_invited', jsonb_build_object('email', v_email, 'admin_role', p_admin_role));
end;
$$;

create function mymeal.change_admin_role(p_user uuid, p_admin_role text) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_old text;
begin
  if not mymeal.can('manage_team') then
    raise exception 'not allowed to change staff roles' using errcode = 'insufficient_privilege';
  end if;
  if p_admin_role is null or p_admin_role not in ('super_admin', 'operations', 'support', 'ai_quality') then
    raise exception 'unknown admin role' using errcode = 'invalid_parameter_value';
  end if;
  select admin_role into v_old from mymeal.users where id = p_user and role = 'admin';
  if not found then
    raise exception 'that person is not an admin' using errcode = 'invalid_parameter_value';
  end if;
  update mymeal.users set admin_role = p_admin_role where id = p_user;
  insert into mymeal.audit_log (actor_id, actor_role, actor_kind, subject_user_id, action, details)
  values (auth.uid(), mymeal.my_admin_role(), 'admin', p_user, 'admin_role_changed', jsonb_build_object('from', v_old, 'to', p_admin_role));
end;
$$;

create function mymeal.set_user_active(p_user uuid, p_active boolean) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_role text;
begin
  select role into v_role from mymeal.users where id = p_user;
  if not found then
    raise exception 'no such person' using errcode = 'invalid_parameter_value';
  end if;
  if not mymeal.can(case when v_role in ('admin', 'dietitian') then 'manage_team' else 'manage_cooks' end) then
    raise exception 'not allowed to switch this person on or off' using errcode = 'insufficient_privilege';
  end if;
  update mymeal.users set active = p_active where id = p_user;
  if not p_active then perform mymeal.end_sessions(p_user); end if;
  insert into mymeal.audit_log (actor_id, actor_role, actor_kind, subject_user_id, action)
  values (auth.uid(), mymeal.my_admin_role(), 'admin', p_user, case when p_active then 'user_reactivated' else 'user_deactivated' end);
end;
$$;

-- ---------- who may run what (AC-AUTH-13, 14) ----------
revoke execute on function
  mymeal.is_active(), mymeal.can(text), mymeal.is_service(), mymeal.guard_user_update(), mymeal.keep_one_super_admin(),
  mymeal.handle_new_auth_user(), mymeal.handle_auth_user_update(),
  mymeal.throttle_hit(text, integer, integer), mymeal.throttle_count(text, integer), mymeal.throttle_reset(text),
  mymeal.audit_auth(text, uuid, jsonb), mymeal.end_sessions(uuid),
  mymeal.set_cook_pin(uuid, text, text), mymeal.verify_cook_pin(text, text),
  mymeal.invite_staff(text, text), mymeal.change_admin_role(uuid, text), mymeal.set_user_active(uuid, boolean)
  from public, anon, authenticated;
grant execute on function
  mymeal.is_active(), mymeal.can(text), mymeal.is_service(),
  mymeal.set_cook_pin(uuid, text, text), mymeal.invite_staff(text, text),
  mymeal.change_admin_role(uuid, text), mymeal.set_user_active(uuid, boolean)
  to authenticated;
grant execute on function
  mymeal.is_active(), mymeal.can(text), mymeal.is_service(),
  mymeal.throttle_hit(text, integer, integer), mymeal.throttle_count(text, integer), mymeal.throttle_reset(text),
  mymeal.audit_auth(text, uuid, jsonb), mymeal.end_sessions(uuid),
  mymeal.set_cook_pin(uuid, text, text), mymeal.verify_cook_pin(text, text),
  mymeal.invite_staff(text, text), mymeal.change_admin_role(uuid, text), mymeal.set_user_active(uuid, boolean)
  to service_role;
