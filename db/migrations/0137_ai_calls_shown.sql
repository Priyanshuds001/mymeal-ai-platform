-- MYAI-070. When the AI stops answering, plans quietly come from the standard planner. The AI page now shows the calls of the last 7 days.
create function pg_temp.patch(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare v text := replace(pg_get_functiondef(p_fn), E'\r\n', E'\n');
begin
  if position(p_new in v) > 0 then return; end if;
  if position(p_old in v) = 0 then raise exception 'not found in %: %', p_fn, p_old; end if;
  execute replace(v, p_old, p_new);
end;
$$;
select pg_temp.patch('mymeal.admin_ai_config()', '    ''latest'', (select',
  '    ''calls'', (select jsonb_build_object(''total'', count(*), ''failed'', count(*) filter (where outcome not in (''ok'', ''end_turn'')),
                 ''lastFailure'', max(created_at) filter (where outcome not in (''ok'', ''end_turn'')))
                 from mymeal.model_usage where created_at > now() - interval ''7 days''),
    ''latest'', (select');
drop function pg_temp.patch(regprocedure, text, text);
