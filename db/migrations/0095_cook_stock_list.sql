-- "Send list to cook": the cook was not told again while an earlier notice with the same words was unread, because tell() drops
-- duplicates. Each send now carries its time. The cook's list also says, per item, whether the home refilled it or bought it for
-- the first time, and what has been marked since (spec 011 AC-GRO-05).

create function pg_temp.patch(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare v text := replace(pg_get_functiondef(p_fn), E'\r\n', E'\n');
begin
  if position(p_old in v) = 0 then raise exception 'not found in %: %', p_fn, p_old; end if;
  execute replace(v, p_old, p_new);
end;
$$;

select pg_temp.patch('mymeal.send_list_to_cook(uuid)',
  $o$i.state = 'ready' and l.plan_id = v_plan) || '.', 500)$o$,
  $n$i.state = 'ready' and l.plan_id = v_plan) || '.', 480) || ' Sent ' || to_char(now() at time zone 'Asia/Kolkata', 'DD Mon, HH12:MI am') || '.'$n$);

select pg_temp.patch('mymeal.cook_ready_items()',
  $o$jsonb_build_object('name', g.name, 'grams', i.grams)$o$,
  $n$jsonb_build_object('id', g.id, 'name', g.name, 'grams', i.grams,
                    'refill', exists (select 1 from mymeal.stock_levels s where s.household_id = h.id and s.ingredient_id = i.ingredient_id and s.checked_at < l.sent_to_cook_at),
                    'level', (select s.level from mymeal.stock_levels s where s.household_id = h.id and s.ingredient_id = i.ingredient_id and s.checked_at >= l.sent_to_cook_at order by s.checked_at desc limit 1))$n$);

-- the Supabase CLI applies every migration in one session, where the next file creates this again
drop function pg_temp.patch(regprocedure, text, text);
