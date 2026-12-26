-- MYAI-060. An allergy written as "alergic to peanuts", "bad reaction to peanuts" or in Hindi was taken for a taste. The same words are in
-- lib/onboarding/allergens.ts; allergens.test.ts fails if the lists differ.

CREATE OR REPLACE FUNCTION mymeal.allergy_words(p text[])
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  select coalesce(array_agg(distinct lower(btrim(x)) order by lower(btrim(x))), '{}')
  from unnest(p) x where x ~* '(allerg|intoleran|c?oeliac|celiac|anaphyla|gluten[ -]sensitiv|reaction|\y(al+[ea]r+g|al+eg|el+[ea]rg)(y|ies|ie|ic|i|ys|en|ens)\y|[एअॲऍ]लर्ज)'
$function$;

CREATE OR REPLACE FUNCTION mymeal.written_allergies(p text[])
 RETURNS text[]
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
declare
  foods constant jsonb := '{"peanut":"peanut","peanuts":"peanut","groundnut":"peanut","groundnuts":"peanut","dairy":"milk","milk":"milk","lactose":"milk","gluten":"gluten","wheat":"gluten","coeliac":"gluten","celiac":"gluten","soy":"soy","soya":"soy","soybean":"soy","soybeans":"soy","tree nut":"tree_nut","tree nuts":"tree_nut","cashew":"tree_nut","cashews":"tree_nut","almond":"tree_nut","almonds":"tree_nut","walnut":"tree_nut","walnuts":"tree_nut","pistachio":"tree_nut","pistachios":"tree_nut","sesame":"sesame","til":"sesame","shellfish":"shellfish","prawn":"shellfish","prawns":"shellfish","shrimp":"shellfish","crab":"shellfish","egg":"egg","eggs":"egg","fish":"fish","mustard":"mustard","moongphali":"peanut","mungfali":"peanut","moongfali":"peanut","singdana":"peanut","shengdana":"peanut","kaju":"tree_nut","badam":"tree_nut","akhrot":"tree_nut","pista":"tree_nut","doodh":"milk","dudh":"milk","dahi":"milk","paneer":"milk","gehun":"gluten","maida":"gluten","anda":"egg","ande":"egg","machli":"fish","machhi":"fish","jhinga":"shellfish","kolambi":"shellfish","sarson":"mustard"}';
  filler constant text[] := string_to_array('and or to of a an the my i is am has have also with from severe severely mild allergy allergies allergic intolerance intolerant disease free food foods sensitivity sensitive anaphylaxis bad reaction reactions', ' ');
  denial constant text[] := string_to_array('no nil none not known any other except but than apart please anything at all history that know so far intolerances', ' ');
  not_food constant text[] := string_to_array('dust pollen mite mites pet pets cat cats dog dogs animal animals insect insects bee bees latex nickel penicillin sulfa drug drugs medicine medicines seasonal skin', ' ');
  around_not_food constant text[] := string_to_array('hair fur dander sting stings bite bites hay fever rhinitis asthma eczema dermatitis rash rashes hives itching itchy winter summer spring monsoon season seasons weather cream creams soap soaps detergent perfume smoke medication medications antibiotic antibiotics tablet tablets injection injections house in on during only when due gets get causes cause', ' ');
  v_out text[] := '{}'; v_text text; v_rest text; v_word text; v_tag text; v_named boolean; v_left boolean; v_negated boolean; v_not_food boolean;
begin
  foreach v_text in array coalesce(p, '{}') loop
    continue when cardinality(mymeal.allergy_words(array[v_text])) = 0;
    v_negated := v_text ~* '^\s*(no|nil|none)\y';
    v_rest := ' ' || regexp_replace(regexp_replace(lower(v_text), '[^a-z]+', ' ', 'g'), '\y(al+[ea]r+g|al+eg|el+[ea]rg)(y|ies|ie|ic|i|ys|en|ens)\y', 'allergy', 'g') || ' ';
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

-- weeks already planned for someone who wrote it that way are checked again (as in 0096)
do $$
declare v uuid;
begin
  for v in select h.id from mymeal.health_profiles h left join mymeal.food_preferences fp on fp.profile_id = h.id
           where exists (select 1 from unnest(coalesce(h.dislikes, '{}') || coalesce(h.unmapped_conditions, '{}') || coalesce(fp.dislikes, '{}')) x
                         where cardinality(mymeal.allergy_words(array[x])) > 0 and x !~* '(allerg|intoleran|c?oeliac|celiac|anaphyla|gluten[ -]sensitiv)') loop
    update mymeal.health_profiles set health_changed_at = clock_timestamp() where id = v;
    perform mymeal.flag_eater_plans(v);
  end loop;
end $$;
