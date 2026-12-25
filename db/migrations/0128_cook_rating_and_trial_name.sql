-- Staff see the stars families gave the cook, not the taste of the dish, and see that a home is on its free trial (AC-ADX-02, 06, AC-ADM-11).
-- Tested by db/tests/cook_rating_and_trial_name.test.sql.
-- Stars for the cook are optional: a rating without them is left out of both the sum and the count.
-- 'tasteSum' keeps its name, so the website works whichever of the two is released first.
do $$
declare d text; n text; r record;
begin
  for r in select * from (values
    ('mymeal.admin_overview()', 'avg(taste)', 'avg(cook_stars)'),
    ('mymeal.admin_overview()', 'count(*) from mymeal.meal_ratings', 'count(cook_stars) from mymeal.meal_ratings'),
    ('mymeal.admin_cook_performance()', 'sum(r.taste)', 'sum(r.cook_stars)'),
    ('mymeal.admin_cook_performance()', 'count(*) from mymeal.meal_ratings', 'count(r.cook_stars) from mymeal.meal_ratings'),
    ('mymeal.admin_analytics(integer)', 'sum(taste)', 'sum(cook_stars)'),
    ('mymeal.admin_analytics(integer)', 'sum(r.taste)', 'sum(r.cook_stars)'),
    ('mymeal.admin_analytics(integer)', 'count(*) from mymeal.meal_ratings', 'count(cook_stars) from mymeal.meal_ratings'),
    -- a trial has no plan kind of its own. One that is over is not a plan any more
    ('mymeal.admin_homes()', '(select s.plan_kind from', '(select case when s.is_trial and s.status in (''active'', ''paused'') then ''trial'' else s.plan_kind end from')
  ) v(fn, was, becomes) loop
    d := pg_get_functiondef(r.fn::regprocedure); n := replace(d, r.was, r.becomes);
    if n = d then raise exception '% was not changed: %', r.fn, r.was; end if;
    execute n;
  end loop;
end $$;
