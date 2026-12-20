-- Spec 002: AC-SEED-01, AC-SEED-02. Expected result: ERROR "PASSED <n> assertions".
DO $t$
DECLARE
  n int := 0;
  c int;
BEGIN
  SELECT count(*) INTO c FROM mymeal.ingredients WHERE dataset = 'sample';
  IF c < 55 THEN RAISE EXCEPTION 'FAIL AC-SEED-01 only % sample ingredients', c; END IF;
  n := n + 1;

  -- every seeded item carries a declaration (an empty array means "declared none", null means "no declaration")
  SELECT count(*) INTO c FROM mymeal.ingredients WHERE dataset = 'sample' AND allergens IS NULL;
  IF c <> 0 THEN RAISE EXCEPTION 'FAIL AC-SEED-01 % seeded items have no allergen declaration', c; END IF;
  n := n + 1;

  SELECT count(*) INTO c FROM mymeal.ingredients
    WHERE dataset = 'sample' AND (kcal_per_100g < 0 OR protein_per_100g < 0 OR carbs_per_100g < 0 OR fat_per_100g < 0 OR fibre_per_100g < 0);
  IF c <> 0 THEN RAISE EXCEPTION 'FAIL AC-SEED-01 negative nutrition values'; END IF;
  n := n + 1;

  -- spot checks that match lib/domain/fixtures.ts
  IF NOT EXISTS (SELECT 1 FROM mymeal.ingredients WHERE id = 'peanut' AND 'peanut' = ANY (allergens) AND upvas_allowed) THEN
    RAISE EXCEPTION 'FAIL AC-SEED-01 peanut'; END IF;
  IF NOT EXISTS (SELECT 1 FROM mymeal.ingredients WHERE id = 'wheat_flour' AND 'gluten' = ANY (allergens) AND 'grain' = ANY (groups)) THEN
    RAISE EXCEPTION 'FAIL AC-SEED-01 wheat_flour'; END IF;
  IF NOT EXISTS (SELECT 1 FROM mymeal.ingredients WHERE id = 'sabudana' AND upvas_allowed AND kcal_per_100g = 350) THEN
    RAISE EXCEPTION 'FAIL AC-SEED-01 sabudana'; END IF;
  IF NOT EXISTS (SELECT 1 FROM mymeal.ingredients WHERE id = 'onion' AND 'onion_garlic' = ANY (groups) AND NOT upvas_allowed) THEN
    RAISE EXCEPTION 'FAIL AC-SEED-01 onion'; END IF;
  IF NOT EXISTS (SELECT 1 FROM mymeal.ingredients WHERE id = 'chicken' AND 'meat' = ANY (groups)) THEN
    RAISE EXCEPTION 'FAIL AC-SEED-01 chicken'; END IF;
  n := n + 5;

  -- AC-SEED-02 labelled as a sample, not a licensed dataset
  IF obj_description('mymeal.ingredients'::regclass) IS NULL OR obj_description('mymeal.ingredients'::regclass) NOT ILIKE '%sample%' THEN
    RAISE EXCEPTION 'FAIL AC-SEED-02 table comment must say the data is a sample'; END IF;
  SELECT count(*) INTO c FROM mymeal.ingredients WHERE dataset NOT IN ('sample', 'test');
  IF c <> 0 THEN RAISE EXCEPTION 'FAIL AC-SEED-02 unknown dataset label'; END IF;
  n := n + 2;

  RAISE EXCEPTION 'PASSED % assertions', n;
END
$t$;
