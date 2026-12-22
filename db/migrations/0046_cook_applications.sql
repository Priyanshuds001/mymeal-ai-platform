-- Spec 016 part D (AC-CKR-13; AC-COOK-05 to 07): applying to join, for someone signed in with a phone code. Tested by db/tests/cook_applications.test.sql.
-- Applying never changes a role: the person stays a customer until the server makes the cook account (AC-COOK-06).

alter table mymeal.cook_profiles add column application jsonb;

-- an applicant could otherwise record their own background check while the application is being read
drop policy cook_profiles_update_own on mymeal.cook_profiles;

create function mymeal.is_applicant() returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select exists (select 1 from mymeal.users u join auth.users a on a.id = u.id
                 where u.id = auth.uid() and u.role = 'customer' and u.active and a.phone_confirmed_at is not null)
$$;

-- who may add a document: an active cook, or an applicant whose application is not yet decided
create function mymeal.may_add_documents() returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select exists (select 1 from mymeal.users u join mymeal.cook_profiles cp on cp.user_id = u.id
                 where u.id = auth.uid() and u.role = 'cook' and u.active and not cp.suspended and cp.removed_at is null)
      or (mymeal.is_applicant() and not exists (select 1 from mymeal.cook_profiles where user_id = auth.uid() and verification_status <> 'submitted'))
$$;

create or replace function mymeal.cook_may_upload() returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select mymeal.may_add_documents()
     and (select count(*) from storage.objects where bucket_id = 'cook-files' and name like auth.uid()::text || '/%'
            and created_at > now() - interval '1 day') < 30
$$;

create or replace function mymeal.add_cook_file(p_kind text, p_path text, p_meal uuid default null) returns uuid
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_id uuid;
begin
  -- a meal photo is for cooks only; documents are also for applicants
  if p_meal is not null or not mymeal.is_applicant() then perform mymeal.cook_guard(); end if;
  if not mymeal.may_add_documents() then raise exception 'not allowed' using errcode = 'insufficient_privilege'; end if;
  if p_kind is null or p_kind not in ('meal_photo', 'photo_id', 'address_proof', 'hygiene', 'reference') or (p_kind = 'meal_photo') <> (p_meal is not null)
     or p_path is null or p_path not like auth.uid()::text || '/%'
     or not exists (select 1 from storage.objects where bucket_id = 'cook-files' and name = p_path) then
    raise exception 'that file was not uploaded' using errcode = 'invalid_parameter_value';
  end if;
  if p_meal is not null and not exists (select 1 from mymeal.meal_status_events where meal_id = p_meal and actor_id = auth.uid() and status in ('preparing', 'served')) then
    raise exception 'start the meal first' using errcode = 'insufficient_privilege';
  end if;
  if p_meal is not null and exists (select 1 from mymeal.cook_files where meal_id = p_meal and kind = 'meal_photo') then
    raise exception 'this meal already has a photo' using errcode = 'unique_violation';
  end if;
  insert into mymeal.cook_files (cook_id, kind, meal_id, path) values (auth.uid(), p_kind, p_meal, p_path) returning id into v_id;
  return v_id;
end;
$$;

create or replace function mymeal.cook_file_list() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if not mymeal.is_applicant() then perform mymeal.cook_guard(); end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'mealId', meal_id) order by created_at desc), '[]')
          from mymeal.cook_files where cook_id = auth.uid());
end;
$$;

create function mymeal.submit_cook_application(p jsonb) returns void
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare
  v_name text := btrim(coalesce(p->>'name', '')); v_area text := btrim(coalesce(p->>'homeArea', ''));
  v_status text; v_key text; v_slots text[];
begin
  if not mymeal.is_applicant() then raise exception 'sign in with your phone number to apply' using errcode = 'insufficient_privilege'; end if;
  if jsonb_typeof(p) is distinct from 'object' or pg_column_size(p) > 8000 then raise exception 'the application is not valid' using errcode = 'invalid_parameter_value'; end if;
  foreach v_key in array array['travelAreas', 'languages', 'cuisines', 'skills', 'slots'] loop
    if jsonb_typeof(p->v_key) is distinct from 'array' or jsonb_array_length(p->v_key) > 30
       or exists (select 1 from jsonb_array_elements(p->v_key) x where jsonb_typeof(x) <> 'string' or char_length(x #>> '{}') not between 1 and 60) then
      raise exception 'the application is not valid' using errcode = 'invalid_parameter_value';
    end if;
  end loop;
  select array_agg(distinct s) into v_slots from jsonb_array_elements_text(p->'slots') s;
  if char_length(v_name) not between 1 and 80 or char_length(v_area) not between 1 and 80
     or jsonb_array_length(p->'travelAreas') = 0 or jsonb_array_length(p->'languages') = 0 or jsonb_array_length(p->'cuisines') = 0
     or coalesce(p->>'years', '') !~ '^\d{1,2}$' or coalesce(p->>'homesPerDay', '') !~ '^[1-6]$'
     or v_slots is null or exists (select 1 from unnest(v_slots) s where s !~ '^[0-6]-(morning|afternoon|evening)$') then
    raise exception 'fill in every part of the application' using errcode = 'invalid_parameter_value';
  end if;
  if (p->>'backgroundCheck') is distinct from 'true' then raise exception 'agree to the background check to apply' using errcode = 'invalid_parameter_value'; end if;
  if (select count(distinct kind) from mymeal.cook_files where cook_id = auth.uid() and kind in ('photo_id', 'address_proof')) < 2 then
    raise exception 'upload your photo ID and address proof first' using errcode = 'invalid_parameter_value';
  end if;

  select verification_status into v_status from mymeal.cook_profiles where user_id = auth.uid() for update;
  if v_status is not null and v_status <> 'submitted' then
    raise exception 'your application is already being decided' using errcode = 'check_violation';
  end if;
  insert into mymeal.cook_profiles (user_id, area, travel_areas, cuisines, skills, languages, experience_years, application)
  values (auth.uid(), v_area, array(select jsonb_array_elements_text(p->'travelAreas')), array(select jsonb_array_elements_text(p->'cuisines')),
          array(select jsonb_array_elements_text(p->'skills')), array(select jsonb_array_elements_text(p->'languages')), (p->>'years')::int,
          jsonb_build_object('name', v_name, 'homesPerDay', (p->>'homesPerDay')::int, 'backgroundConsentAt', now()))
  on conflict (user_id) do update set area = excluded.area, travel_areas = excluded.travel_areas, cuisines = excluded.cuisines,
    skills = excluded.skills, languages = excluded.languages, experience_years = excluded.experience_years, application = excluded.application;
  update mymeal.users set full_name = v_name where id = auth.uid() and coalesce(btrim(full_name), '') = '';

  delete from mymeal.availability where cook_id = auth.uid();
  insert into mymeal.availability (cook_id, weekday, start_time, end_time)
  select auth.uid(), split_part(s, '-', 1)::smallint,
         case split_part(s, '-', 2) when 'morning' then time '07:00' when 'afternoon' then time '11:00' else time '16:00' end,
         case split_part(s, '-', 2) when 'morning' then time '11:00' when 'afternoon' then time '16:00' else time '20:00' end
  from unnest(v_slots) s;
end;
$$;

-- the person's own application, or null. The reason is given only for a rejection.
create function mymeal.my_cook_application() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  if auth.uid() is null or not mymeal.is_active() then raise exception 'sign in first' using errcode = 'insufficient_privilege'; end if;
  return (select jsonb_build_object(
      'status', cp.verification_status, 'sentAt', cp.created_at,
      'reason', case when cp.verification_status = 'rejected' then
                  (select r.reason from mymeal.cook_reviews r where r.cook_id = cp.user_id and r.to_status = 'rejected' order by r.decided_at desc limit 1) end,
      'answers', jsonb_build_object('name', cp.application->>'name', 'homeArea', cp.area, 'travelAreas', cp.travel_areas, 'years', cp.experience_years,
        'languages', cp.languages, 'cuisines', cp.cuisines, 'skills', cp.skills, 'homesPerDay', cp.application->'homesPerDay', 'backgroundCheck', true,
        'slots', (select coalesce(jsonb_agg(a.weekday || '-' || case a.start_time when time '07:00' then 'morning' when time '11:00' then 'afternoon' else 'evening' end), '[]')
                  from mymeal.availability a where a.cook_id = cp.user_id)))
    from mymeal.cook_profiles cp where cp.user_id = auth.uid());
end;
$$;

revoke all on function mymeal.is_applicant(), mymeal.may_add_documents(), mymeal.submit_cook_application(jsonb), mymeal.my_cook_application() from public, anon;
grant execute on function mymeal.is_applicant(), mymeal.may_add_documents(), mymeal.submit_cook_application(jsonb), mymeal.my_cook_application() to authenticated, service_role;
