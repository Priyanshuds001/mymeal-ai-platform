-- MYAI-061. A dish offered before a fast was added could still be chosen afterwards. new_fast is what the family page already uses.
create function pg_temp.patch(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare v text := replace(pg_get_functiondef(p_fn), E'\r\n', E'\n');
begin
  if position(p_new in v) > 0 then return; end if;
  if position(p_old in v) = 0 then raise exception 'not found in %: %', p_fn, p_old; end if;
  execute replace(v, p_old, p_new);
end;
$$;
select pg_temp.patch('mymeal.choose_swap(uuid)', '  select name into v_old from mymeal.recipes where id = m.recipe_id;',
  '  if mymeal.new_fast(m.id, o.created_at) then
    raise exception ''health information changed after this option was checked; ask for new options'' using errcode = ''check_violation'';
  end if;
  select name into v_old from mymeal.recipes where id = m.recipe_id;');
drop function pg_temp.patch(regprocedure, text, text);
