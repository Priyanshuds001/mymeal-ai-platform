-- Spec 016 part C: meal photos and cook documents (AC-CKR-10). Tested by db/tests/cook_files.test.sql.
-- Files are private. A cook adds to their own folder and reads it; admins read; nobody changes or removes a file from the apps.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cook-files', 'cook-files', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create function mymeal.cook_may_upload() returns boolean
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select exists (select 1 from mymeal.users u join mymeal.cook_profiles cp on cp.user_id = u.id
                 where u.id = auth.uid() and u.role = 'cook' and u.active and not cp.suspended and cp.removed_at is null)
     and (select count(*) from storage.objects where bucket_id = 'cook-files' and name like auth.uid()::text || '/%'
            and created_at > now() - interval '1 day') < 30
$$;
revoke all on function mymeal.cook_may_upload() from public, anon;
grant execute on function mymeal.cook_may_upload() to authenticated, service_role;

create policy cook_files_add on storage.objects for insert to authenticated
  with check (bucket_id = 'cook-files' and (storage.foldername(name))[1] = auth.uid()::text and (select mymeal.cook_may_upload()));
create policy cook_files_read on storage.objects for select to authenticated
  using (bucket_id = 'cook-files' and (select mymeal.is_active())
         and ((storage.foldername(name))[1] = auth.uid()::text or (select mymeal.is_admin(array['super_admin', 'operations']))));

create table mymeal.cook_files (
  id uuid primary key default gen_random_uuid(),
  cook_id uuid not null references mymeal.users (id) on delete cascade,
  kind text not null check (kind in ('meal_photo', 'photo_id', 'address_proof', 'hygiene', 'reference')),
  meal_id uuid references mymeal.meals (id) on delete cascade,
  path text not null unique,
  created_at timestamptz not null default now(),
  check ((kind = 'meal_photo') = (meal_id is not null))
);
create unique index cook_files_one_photo_a_meal on mymeal.cook_files (meal_id) where kind = 'meal_photo';
create index on mymeal.cook_files (cook_id, created_at desc);
alter table mymeal.cook_files enable row level security;
create policy cook_files_select on mymeal.cook_files for select to authenticated
  using ((select mymeal.is_active()) and (cook_id = auth.uid() or mymeal.is_admin(array['super_admin', 'operations'])));
revoke all on mymeal.cook_files from public, anon, authenticated;
grant select on mymeal.cook_files to authenticated;
grant all on mymeal.cook_files to service_role;

create function mymeal.add_cook_file(p_kind text, p_path text, p_meal uuid default null) returns uuid
language plpgsql security definer set search_path = mymeal, pg_temp as $$
declare v_id uuid;
begin
  perform mymeal.cook_guard();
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

create function mymeal.cook_file_list() returns jsonb
language plpgsql stable security definer set search_path = mymeal, pg_temp as $$
begin
  perform mymeal.cook_guard();
  return (select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'mealId', meal_id) order by created_at desc), '[]')
          from mymeal.cook_files where cook_id = auth.uid());
end;
$$;

revoke all on function mymeal.add_cook_file(text, text, uuid), mymeal.cook_file_list() from public, anon;
grant execute on function mymeal.add_cook_file(text, text, uuid), mymeal.cook_file_list() to authenticated, service_role;
