-- AC-SF-03: an allergy written as a condition or a dislike also reaches the cook and the admin, not only the planner.

-- ---------- the same reading of a sentence as allergiesInText in lib/onboarding/allergens.ts ----------
-- Gives the known allergens a text names, and the text itself when it speaks of a food we do not know.
-- The word lists are copied from that file; lib/onboarding/allergens.test.ts fails if they differ.
create function mymeal.written_allergies(p text[]) returns text[]
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  foods constant jsonb := '{
    "peanut": "peanut", "peanuts": "peanut", "groundnut": "peanut", "groundnuts": "peanut",
    "dairy": "milk", "milk": "milk", "lactose": "milk",
    "gluten": "gluten", "wheat": "gluten", "coeliac": "gluten", "celiac": "gluten",
    "soy": "soy", "soya": "soy", "soybean": "soy", "soybeans": "soy",
    "tree nut": "tree_nut", "tree nuts": "tree_nut", "cashew": "tree_nut", "cashews": "tree_nut", "almond": "tree_nut", "almonds": "tree_nut",
    "walnut": "tree_nut", "walnuts": "tree_nut", "pistachio": "tree_nut", "pistachios": "tree_nut",
    "sesame": "sesame", "til": "sesame",
    "shellfish": "shellfish", "prawn": "shellfish", "prawns": "shellfish", "shrimp": "shellfish", "crab": "shellfish",
    "egg": "egg", "eggs": "egg", "fish": "fish", "mustard": "mustard"}';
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
$$;

-- ---------- what the cook and the admin are told to avoid (0037) ----------
-- A written sentence can hold a diagnosis ("PCOS with lactose intolerance"), so only known allergens are named (AC-COOK-02).
-- Anything else becomes one neutral line. Its meals stay blocked until our team has matched it (AC-SF-03).
create or replace function mymeal.avoid_list(p_household uuid) returns jsonb
language sql stable security definer set search_path = mymeal, pg_temp as $$
  select coalesce(jsonb_agg(distinct x.name), '[]') from (
    select lower(coalesce(nullif(btrim(al.typed_text), ''), al.allergen)) as name
    from mymeal.allergies al join mymeal.health_profiles hp on hp.id = al.profile_id
    where hp.household_id = p_household
    union all
    select case when exists (select 1 from mymeal.allergen_tags t where t.tag = w) then w else 'another allergy (ask our team)' end
    from mymeal.health_profiles hp left join mymeal.food_preferences fp on fp.profile_id = hp.id
      cross join lateral unnest(mymeal.written_allergies(coalesce(hp.unmapped_conditions, '{}') || coalesce(hp.dislikes, '{}') || coalesce(fp.dislikes, '{}'))) w
    where hp.household_id = p_household
  ) x
$$;

revoke all on function mymeal.written_allergies(text[]) from public, anon, authenticated;

-- ---------- weeks saved while "skin allergy from brinjal" was read as not about food ----------
do $$
declare v_profile uuid;
begin
  for v_profile in
    select distinct hp.id from mymeal.health_profiles hp left join mymeal.food_preferences fp on fp.profile_id = hp.id
      cross join lateral unnest(coalesce(hp.unmapped_conditions, '{}') || coalesce(hp.dislikes, '{}') || coalesce(fp.dislikes, '{}')) t
    where t ~* '\y(dust|pollen|mites?|pets?|cats?|dogs?|animals?|insects?|bees?|latex|nickel|penicillin|sulfa|drugs?|medicines?|seasonal|skin)\y'
      and lower(btrim(t)) = any (mymeal.written_allergies(array[t]))
  loop
    update mymeal.health_profiles set health_changed_at = clock_timestamp() where id = v_profile;
    perform mymeal.flag_eater_plans(v_profile);
  end loop;
end;
$$;
