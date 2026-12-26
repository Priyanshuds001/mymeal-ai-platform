-- MYAI-056. Sign-up saves the pace as a word, and only a staff edit saves a figure. The review page got the figure alone, so it worked out
-- the target of someone losing weight as if they were not, and told the reviewer to add the calories back. Same rule as paceOf in the app.
create function pg_temp.patch(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare v text := replace(pg_get_functiondef(p_fn), E'\r\n', E'\n');
begin
  if position(p_new in v) > 0 then return; end if;
  if position(p_old in v) = 0 then raise exception 'not found in %: %', p_fn, p_old; end if;
  execute replace(v, p_old, p_new);
end;
$$;
select pg_temp.patch('mymeal.admin_review_plan(uuid)', '''pace'', hp.pace_kg_per_week',
  '''pace'', case hp.pace when ''gentle'' then 0.25 when ''steady'' then 0.5 when ''faster'' then 0.75 else hp.pace_kg_per_week end');
drop function pg_temp.patch(regprocedure, text, text);
