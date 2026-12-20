-- Spec 002 / 0003: small sample of Indian ingredients (AC-SEED-01, AC-SEED-02).
-- Values are approximate, rounded sample figures for development. This is NOT a licensed IFCT dataset and must be
-- replaced by a verified source before launch (see specs/00-product.md open questions).
-- Every row declares its allergens: '{}' means "declared none"; null would mean "no declaration" and is never used here.
-- Columns: id, name, kcal, protein, carbs, fat, fibre (all per 100 g), allergens, groups, upvas_allowed, fruit.
insert into mymeal.ingredients
  (id, name, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g, fibre_per_100g, allergens, groups, upvas_allowed, fruit, dataset)
values
  -- grains and flours
  ('wheat_flour', 'Wheat flour (atta)', 340, 12, 72, 1.7, 11, '{gluten}', '{grain}', false, false, 'sample'),
  ('rice_white', 'Rice, white', 345, 6.8, 78, 0.5, 0.2, '{}', '{grain}', false, false, 'sample'),
  ('jowar_flour', 'Jowar flour', 349, 10.4, 72.6, 1.9, 9.7, '{}', '{grain}', false, false, 'sample'),
  ('bajra_flour', 'Bajra flour', 361, 11.6, 67.5, 5, 11.3, '{}', '{grain}', false, false, 'sample'),
  ('ragi_flour', 'Ragi flour', 328, 7.3, 72, 1.3, 11.5, '{}', '{grain}', false, false, 'sample'),
  ('oats', 'Oats', 389, 17, 66, 7, 10, '{gluten}', '{grain}', false, false, 'sample'),
  ('poha', 'Poha (flattened rice)', 346, 6.6, 77, 1.2, 2, '{}', '{grain}', false, false, 'sample'),
  ('semolina', 'Semolina (rava)', 348, 10.4, 73, 0.8, 3.9, '{gluten}', '{grain}', false, false, 'sample'),
  -- upvas (fasting) staples
  ('sabudana', 'Sabudana (tapioca pearls)', 350, 0.2, 86, 0.2, 0.9, '{}', '{}', true, false, 'sample'),
  ('samak_rice', 'Samak rice (barnyard millet)', 350, 11, 66, 3.9, 10, '{}', '{}', true, false, 'sample'),
  ('rajgira_flour', 'Rajgira flour (amaranth)', 371, 13.6, 66, 7, 7, '{}', '{}', true, false, 'sample'),
  ('kuttu_flour', 'Kuttu flour (buckwheat)', 343, 13, 72, 3.4, 10, '{}', '{}', true, false, 'sample'),
  -- pulses
  ('toor_dal', 'Toor dal', 335, 22, 63, 1.7, 15, '{}', '{}', false, false, 'sample'),
  ('moong_dal', 'Moong dal', 347, 24, 59, 1.2, 16, '{}', '{}', false, false, 'sample'),
  ('chana_dal', 'Chana dal', 372, 21, 60, 5.6, 12, '{}', '{}', false, false, 'sample'),
  ('masoor_dal', 'Masoor dal', 343, 25, 60, 1.1, 11, '{}', '{}', false, false, 'sample'),
  ('rajma', 'Rajma', 333, 22.9, 60, 1.3, 15, '{}', '{}', false, false, 'sample'),
  ('chickpeas', 'Chickpeas (kabuli chana)', 364, 19, 61, 6, 17, '{}', '{}', false, false, 'sample'),
  ('besan', 'Besan (gram flour)', 387, 22, 58, 6.7, 11, '{}', '{}', false, false, 'sample'),
  -- dairy
  ('milk', 'Milk', 60, 3.2, 4.7, 3.3, 0, '{milk}', '{}', true, false, 'sample'),
  ('curd', 'Curd (dahi)', 60, 3.1, 3, 4, 0, '{milk}', '{}', true, false, 'sample'),
  ('paneer', 'Paneer', 265, 18, 1.2, 20, 0, '{milk}', '{}', true, false, 'sample'),
  ('ghee', 'Ghee', 900, 0, 0, 100, 0, '{milk}', '{}', true, false, 'sample'),
  ('buttermilk', 'Buttermilk (chaas)', 40, 3, 4.8, 1, 0, '{milk}', '{}', true, false, 'sample'),
  -- egg, meat, fish
  ('egg', 'Egg', 143, 13, 0.7, 9.5, 0, '{egg}', '{egg}', false, false, 'sample'),
  ('chicken', 'Chicken', 165, 31, 0, 3.6, 0, '{}', '{meat}', false, false, 'sample'),
  ('mutton', 'Mutton', 194, 25, 0, 10, 0, '{}', '{meat}', false, false, 'sample'),
  ('fish_rohu', 'Fish (rohu)', 97, 16.6, 0, 1.4, 0, '{fish}', '{meat}', false, false, 'sample'),
  -- vegetables
  ('potato', 'Potato', 77, 2, 17, 0.1, 2.2, '{}', '{root_vegetable}', true, false, 'sample'),
  ('sweet_potato', 'Sweet potato', 90, 1.6, 21, 0.1, 3, '{}', '{root_vegetable}', true, false, 'sample'),
  ('onion', 'Onion', 40, 1.1, 9.3, 0.1, 1.7, '{}', '{onion_garlic}', false, false, 'sample'),
  ('garlic', 'Garlic', 149, 6.4, 33, 0.5, 2.1, '{}', '{onion_garlic}', false, false, 'sample'),
  ('ginger', 'Ginger', 80, 1.8, 18, 0.8, 2, '{}', '{root_vegetable}', false, false, 'sample'),
  ('carrot', 'Carrot', 41, 0.9, 10, 0.2, 2.8, '{}', '{root_vegetable}', false, false, 'sample'),
  ('beetroot', 'Beetroot', 43, 1.6, 10, 0.2, 2.8, '{}', '{root_vegetable}', false, false, 'sample'),
  ('radish', 'Radish', 18, 0.6, 3.4, 0.1, 1.6, '{}', '{root_vegetable}', false, false, 'sample'),
  ('tomato', 'Tomato', 20, 0.9, 3.9, 0.2, 1.2, '{}', '{}', false, false, 'sample'),
  ('spinach', 'Spinach (palak)', 23, 2.9, 3.6, 0.4, 2.2, '{}', '{}', false, false, 'sample'),
  ('cauliflower', 'Cauliflower', 25, 1.9, 5, 0.3, 2, '{}', '{}', false, false, 'sample'),
  ('cabbage', 'Cabbage', 27, 1.3, 6, 0.1, 2.5, '{}', '{}', false, false, 'sample'),
  ('brinjal', 'Brinjal', 25, 1, 6, 0.2, 3, '{}', '{}', false, false, 'sample'),
  ('okra', 'Okra (bhindi)', 33, 1.9, 7.5, 0.2, 3.2, '{}', '{}', false, false, 'sample'),
  ('bottle_gourd', 'Bottle gourd (lauki)', 14, 0.6, 3.4, 0, 0.5, '{}', '{}', true, false, 'sample'),
  ('pumpkin', 'Pumpkin', 26, 1, 6.5, 0.1, 0.5, '{}', '{}', true, false, 'sample'),
  ('green_peas', 'Green peas', 81, 5.4, 14, 0.4, 5.1, '{}', '{}', false, false, 'sample'),
  ('capsicum', 'Capsicum', 20, 0.9, 4.6, 0.2, 1.7, '{}', '{}', false, false, 'sample'),
  ('cucumber', 'Cucumber', 15, 0.7, 3.6, 0.1, 0.5, '{}', '{}', true, false, 'sample'),
  ('coriander_leaves', 'Coriander leaves', 23, 2.1, 3.7, 0.5, 2.8, '{}', '{}', false, false, 'sample'),
  ('green_chilli', 'Green chilli', 40, 2, 9, 0.2, 1.5, '{}', '{}', false, false, 'sample'),
  -- fruit
  ('banana', 'Banana', 89, 1.1, 23, 0.3, 2.6, '{}', '{}', true, true, 'sample'),
  ('apple', 'Apple', 52, 0.3, 14, 0.2, 2.4, '{}', '{}', true, true, 'sample'),
  ('papaya', 'Papaya', 43, 0.5, 11, 0.3, 1.7, '{}', '{}', true, true, 'sample'),
  ('pomegranate', 'Pomegranate', 83, 1.7, 19, 1.2, 4, '{}', '{}', true, true, 'sample'),
  ('guava', 'Guava', 68, 2.6, 14, 1, 5.4, '{}', '{}', true, true, 'sample'),
  -- nuts and seeds
  ('peanut', 'Peanut', 567, 26, 16, 49, 8.5, '{peanut}', '{}', true, false, 'sample'),
  ('almond', 'Almond', 579, 21, 22, 50, 12.5, '{tree_nut}', '{}', true, false, 'sample'),
  ('cashew', 'Cashew', 553, 18, 30, 44, 3.3, '{tree_nut}', '{}', true, false, 'sample'),
  ('sesame', 'Sesame seeds', 573, 18, 23, 50, 12, '{sesame}', '{}', false, false, 'sample'),
  ('coconut', 'Coconut, fresh', 354, 3.3, 15, 33, 9, '{}', '{}', true, false, 'sample'),
  -- oils, sweeteners, seasoning, soy
  ('sunflower_oil', 'Sunflower oil', 900, 0, 0, 100, 0, '{}', '{}', false, false, 'sample'),
  ('groundnut_oil', 'Groundnut oil', 900, 0, 0, 100, 0, '{peanut}', '{}', true, false, 'sample'),
  ('jaggery', 'Jaggery', 383, 0.4, 95, 0.1, 0, '{}', '{}', true, false, 'sample'),
  ('sugar', 'Sugar', 398, 0, 99.8, 0, 0, '{}', '{}', true, false, 'sample'),
  ('rock_salt', 'Rock salt (sendha namak)', 0, 0, 0, 0, 0, '{}', '{}', true, false, 'sample'),
  ('salt', 'Salt', 0, 0, 0, 0, 0, '{}', '{}', false, false, 'sample'),
  ('turmeric', 'Turmeric powder', 354, 7.8, 65, 9.9, 21, '{}', '{}', false, false, 'sample'),
  ('cumin', 'Cumin seeds', 375, 18, 44, 22, 10, '{}', '{}', true, false, 'sample'),
  ('mustard_seeds', 'Mustard seeds', 508, 26, 28, 36, 12, '{mustard}', '{}', false, false, 'sample'),
  ('tofu', 'Tofu', 76, 8, 1.9, 4.8, 0.3, '{soy}', '{}', false, false, 'sample'),
  ('soy_chunks', 'Soya chunks', 345, 52, 33, 0.5, 13, '{soy}', '{}', false, false, 'sample')
on conflict (id) do nothing;
