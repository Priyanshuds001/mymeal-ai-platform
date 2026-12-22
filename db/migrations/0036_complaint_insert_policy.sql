-- 0035 removed the insert permission from every signed-in user. Staff who manage complaints keep it; customers use raise_complaint.
-- Never edit this file after it is applied; add a new migration instead.
grant insert on mymeal.complaints to authenticated;
drop policy complaints_insert on mymeal.complaints;
create policy complaints_insert on mymeal.complaints for insert to authenticated
  with check (mymeal.can('manage_complaints'));
