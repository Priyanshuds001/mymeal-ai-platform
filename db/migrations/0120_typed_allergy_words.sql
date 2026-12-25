-- MYAI-016: common Hindi and Marathi food words for allergies, the same list as lib/onboarding/allergens.ts (allergens.test.ts compares
-- them). When staff have matched the last typed allergy of a home, the home is told it can make its plan.

CREATE OR REPLACE FUNCTION mymeal.written_allergies(p text[])
 RETURNS text[]
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
declare
  foods constant jsonb := '{"peanut":"peanut","peanuts":"peanut","groundnut":"peanut","groundnuts":"peanut","dairy":"milk","milk":"milk","lactose":"milk","gluten":"gluten","wheat":"gluten","coeliac":"gluten","celiac":"gluten","soy":"soy","soya":"soy","soybean":"soy","soybeans":"soy","tree nut":"tree_nut","tree nuts":"tree_nut","cashew":"tree_nut","cashews":"tree_nut","almond":"tree_nut","almonds":"tree_nut","walnut":"tree_nut","walnuts":"tree_nut","pistachio":"tree_nut","pistachios":"tree_nut","sesame":"sesame","til":"sesame","shellfish":"shellfish","prawn":"shellfish","prawns":"shellfish","shrimp":"shellfish","crab":"shellfish","egg":"egg","eggs":"egg","fish":"fish","mustard":"mustard","moongphali":"peanut","mungfali":"peanut","moongfali":"peanut","singdana":"peanut","shengdana":"peanut","kaju":"tree_nut","badam":"tree_nut","akhrot":"tree_nut","pista":"tree_nut","doodh":"milk","dudh":"milk","dahi":"milk","paneer":"milk","gehun":"gluten","maida":"gluten","anda":"egg","ande":"egg","machli":"fish","machhi":"fish","jhinga":"shellfish","kolambi":"shellfish","sarson":"mustard"}';
  filler constant text[] := string_to_array('and or to of a an the my i is am has have also with from severe severely mild allergy allergies allergic intolerance intolerant disease free food foods sensitivity sensitive anaphylaxis', ' ');
  denial constant text[] := string_to_array('no nil none not known any other except but than apart please anything at all history that know so far intolerances', ' ');
  not_food constant text[] := string_to_array('dust pollen mite mites pet pets cat cats dog dogs animal animals insect insects bee bees latex nickel penicillin sulfa drug drugs medicine medicines seasonal skin', ' ');
  around_not_food constant text[] := string_to_array('hair fur dander sting stings bite bites hay fever rhinitis asthma eczema dermatitis rash rashes hives itching itchy winter summer spring monsoon season seasons weather cream creams soap soaps detergent perfume smoke medication medications antibiotic antibiotics tablet tablets injection injections house in on during only when due gets get causes cause', ' ');
  v_out text[] := '{}'; v_text text; v_rest text; v_word text; v_tag text; v_named boolean; v_left boolean; v_negated boolean; v_not_food boolean;
begin
  foreach v_text in array coalesce(p, '{}') loop
    continue when cardinality(mymeal.allergy_words(array[v_text])) = 0;
    v_negated := v_text ~* '^\s*(no|nil|none)\y';
    v_rest := ' ' || regexp_replace(lower(v_text), '[^a-z]+', ' ', 'g') || ' ';
    v_not_food := string_to_array(v_rest, ' ') && not_food;
    v_named := false;
    -- longest first, so "tree nuts" is read before anything inside it
    for v_word, v_tag in select key, value from jsonb_each_text(foods) order by length(key) desc, key loop
      continue when position(' ' || v_word || ' ' in v_rest) = 0;
      v_out := v_out || v_tag;
      v_named := true;
      v_rest := replace(v_rest, ' ' || v_word || ' ', ' ');
    end loop;
    v_left := exists (select 1 from unnest(string_to_array(v_rest, ' ')) w
      where w <> '' and w <> all (filler) and not (v_negated and w = any (denial))
        and not (v_not_food and (w = any (not_food) or w = any (around_not_food))));
    -- a denial, or an allergy to something that is not food
    continue when (v_negated or v_not_food) and not v_named and not v_left;
    if not v_named or v_left then v_out := v_out || lower(btrim(v_text)); end if;
  end loop;
  return (select coalesce(array_agg(distinct x order by x), '{}') from unnest(v_out) x);
end;
$function$;

CREATE OR REPLACE FUNCTION mymeal.admin_match_allergy(p_allergy_id uuid, p_allergens text[], p_ingredients text[], p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'mymeal', 'pg_temp'
AS $function$
declare
  a mymeal.allergies;
  hp mymeal.health_profiles;
  t text;
  v_all text[] := '{}';
  i integer;
begin
  if not mymeal.is_clinical() then
    raise exception 'only a dietitian or the super admin can map allergies' using errcode = 'insufficient_privilege';
  end if;
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'give a reason' using errcode = 'invalid_parameter_value';
  end if;
  foreach t in array coalesce(p_allergens, '{}') loop
    t := lower(btrim(coalesce(t, '')));
    if not exists (select 1 from mymeal.allergen_tags where tag = t) then
      raise exception 'unknown allergen tag: %', t using errcode = 'invalid_parameter_value';
    end if;
    if not t = any (v_all) then v_all := v_all || t; end if;
  end loop;
  foreach t in array coalesce(p_ingredients, '{}') loop
    if not exists (select 1 from mymeal.ingredients where id = t) then
      raise exception 'unknown ingredient' using errcode = 'invalid_parameter_value';
    end if;
    if not ('ingredient:' || t) = any (v_all) then v_all := v_all || ('ingredient:' || t); end if;
  end loop;
  if cardinality(v_all) = 0 then
    raise exception 'choose at least one allergen or ingredient' using errcode = 'invalid_parameter_value';
  end if;
  select * into a from mymeal.allergies where id = p_allergy_id for update;
  if not found then
    raise exception 'allergy not found' using errcode = 'no_data_found';
  end if;
  if not a.typed or a.confirmed then
    raise exception 'this allergy is already mapped' using errcode = 'invalid_parameter_value';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(a.profile_id::text, 0));
  if not mymeal.has_consent(a.profile_id) then
    raise exception 'no consent on record for this person' using errcode = 'insufficient_privilege';
  end if;
  select * into hp from mymeal.health_profiles where id = a.profile_id;
  update mymeal.allergies set allergen = v_all[1], confirmed = true, typed_text = a.allergen where id = a.id;
  for i in 2 .. cardinality(v_all) loop
    insert into mymeal.allergies (profile_id, allergen, severity, typed, confirmed, typed_text)
    values (a.profile_id, v_all[i], a.severity, true, true, a.allergen);
  end loop;
  insert into mymeal.profile_changes (household_id, profile_id, field, effect, kind, actor_id)
  values (hp.household_id, hp.id, 'allergies', 'now', 'health', auth.uid());
  -- AC-ALG-07: weeks already confirmed with this person in them are checked again
  update mymeal.meal_plans p set open_unsafe_flags = greatest(p.open_unsafe_flags, 1)
    where p.household_id = hp.household_id and p.status in ('confirmed', 'in_progress') and p.end_date >= mymeal.india_today()
      and exists (select 1 from mymeal.meals x join mymeal.meal_eaters e on e.meal_id = x.id where x.plan_id = p.id and e.profile_id = hp.id);
  if not exists (select 1 from mymeal.allergies x join mymeal.health_profiles y on y.id = x.profile_id where y.household_id = hp.household_id and x.typed and not x.confirmed) then
    perform mymeal.tell_home(hp.household_id, 'We have checked the allergy you typed. You can make or change your plan now.');
  end if;
  insert into mymeal.audit_log (actor_id, actor_role, actor_kind, subject_profile_id, subject_household_id, action, reason, details)
  select auth.uid(), coalesce(u.admin_role, u.role), 'admin', hp.id, hp.household_id, 'admin_map_allergy', btrim(p_reason),
         jsonb_build_object('allergy_id', a.id, 'tags', to_jsonb(v_all))
  from mymeal.users u where u.id = auth.uid();
end;
$function$;
