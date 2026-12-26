import type { RecipeLine } from "../../domain/types";
import type { MealSlot, OilLevel, Spice } from "../types";

/**
 * A development sample of dishes, written to exercise the planner. It needs review by a dietitian or
 * a chef before launch. Quantities are grams for ONE reference serving. Allergens, diet and fasting
 * suitability are never written here: they come from the ingredients, through the safety core.
 */
export interface Dish {
  name: string;
  slot: MealSlot;
  cuisine: string;
  method: string;
  prepMinutes: number;
  /** Eats well cold or after a few hours in a box. */
  packable: boolean;
  oilLevel: OilLevel;
  spice: Spice;
  lines: RecipeLine[];
  /** AC-AI-29: a milk or fruit plate. It is a lunch or dinner only when someone eating is fasting. */
  fastOnly?: boolean;
}

/** Whether a dish may be planned or suggested for these people, before the safety core checks it. */
export const servedTo = (d: Dish, eaters: { fastingToday?: unknown }[]) => !d.fastOnly || eaters.some((e) => e.fastingToday);

const OILS = new Set(["sunflower_oil", "groundnut_oil", "ghee"]);
const SPICY = new Set(["onion", "tomato", "green_chilli", "ginger", "cumin", "turmeric", "mustard_seeds"]);

function dish(slot: MealSlot, name: string, cuisine: string, prepMinutes: number, packable: boolean, lines: string, method: string): Dish {
  const parsed: RecipeLine[] = lines.split(",").map((pair) => {
    const [ingredientId, grams] = pair.trim().split(":");
    return { ingredientId, grams: Number(grams) };
  });
  const oilGrams = parsed.filter((l) => OILS.has(l.ingredientId)).reduce((s, l) => s + l.grams, 0);
  return {
    name,
    slot,
    cuisine,
    method,
    prepMinutes,
    packable,
    oilLevel: oilGrams >= 8 ? "regular" : "low",
    spice: parsed.some((l) => SPICY.has(l.ingredientId)) ? "medium" : "mild",
    lines: parsed,
  };
}

type Args = [name: string, cuisine: string, prepMinutes: number, packable: boolean, lines: string, method: string];
const b = (...a: Args) => dish("breakfast", ...a);
const l = (...a: Args) => dish("lunch", ...a);
const d = (...a: Args) => dish("dinner", ...a);
const s = (...a: Args) => dish("snack", ...a);
const fastLunch = (...a: Args): Dish => ({ ...l(...a), fastOnly: true });
const fastDinner = (...a: Args): Dish => ({ ...d(...a), fastOnly: true });

export const DISHES: Dish[] = [
  // Breakfast
  b("Poha with peanuts", "maharashtrian", 20, true, "poha:60,onion:30,green_peas:20,peanut:10,sunflower_oil:5,turmeric:1,salt:1", "Rinse the poha. Sauté onion and peas in oil, add turmeric and peanuts, fold in the poha and steam for two minutes."),
  b("Vegetable upma", "maharashtrian", 20, true, "semolina:60,onion:30,carrot:25,green_peas:20,sunflower_oil:5,mustard_seeds:2,salt:1", "Roast the semolina. Temper mustard seeds, cook the vegetables, add hot water and semolina, and stir until thick."),
  b("Besan chilla", "gujarati", 15, true, "besan:50,onion:30,tomato:30,coriander_leaves:5,sunflower_oil:5,salt:1", "Mix a batter of besan, water, chopped vegetables and salt. Pour on a hot pan and cook both sides."),
  b("Ragi porridge", "south indian", 15, false, "ragi_flour:40,milk:150,jaggery:10", "Whisk ragi into cold water, cook until thick, stir in warm milk and jaggery."),
  b("Masala oats", "north indian", 10, true, "oats:50,tomato:30,carrot:25,green_peas:20,sunflower_oil:4,turmeric:1,salt:1", "Sauté the vegetables, add oats, turmeric and water, and cook for five minutes."),
  b("Egg bhurji", "north indian", 15, false, "egg:100,onion:30,tomato:30,sunflower_oil:5,turmeric:1,salt:1", "Sauté onion and tomato, add beaten eggs and scramble until set."),
  b("Sabudana khichdi", "maharashtrian", 20, true, "sabudana:60,potato:50,peanut:15,groundnut_oil:6,cumin:2,rock_salt:1", "Soak the sabudana overnight. Fry cumin and diced potato, add peanuts and sabudana, and cook until translucent."),
  b("Fruit and curd bowl", "pan indian", 5, true, "banana:100,apple:100,curd:150", "Slice the fruit and fold it into chilled curd."),
  b("Rajgira paratha", "maharashtrian", 25, false, "rajgira_flour:50,potato:60,ghee:6,cumin:2,rock_salt:1", "Knead rajgira flour with boiled potato, cumin and rock salt. Roll and cook on a pan with ghee."),
  b("Moong dal chilla", "north indian", 20, true, "moong_dal:50,onion:30,coriander_leaves:5,green_chilli:3,sunflower_oil:5,salt:1", "Soak and grind the dal to a batter, add onion and chilli, and cook thin on a hot pan."),
  b("Banana milk shake", "pan indian", 5, false, "banana:120,milk:200", "Blend the banana with chilled milk."),
  b("Soya poha", "north indian", 20, true, "poha:55,soy_chunks:25,onion:30,green_peas:30,sunflower_oil:5,turmeric:1,salt:1", "Soak the soy chunks, squeeze and chop them. Sauté onion and peas, add turmeric and soya, then fold in the rinsed poha and steam."),
  b("Tofu bhurji with roti", "north indian", 20, false, "tofu:160,wheat_flour:45,onion:30,tomato:30,sunflower_oil:5,turmeric:1,salt:1", "Sauté onion and tomato, add crumbled tofu and turmeric, and cook for five minutes. Serve with rotis."),
  b("Paneer moong chilla", "north indian", 20, true, "moong_dal:55,paneer:50,onion:20,sunflower_oil:4,salt:1", "Grind soaked moong dal to a batter, spread on a hot pan, scatter grated paneer and onion, and cook both sides."),

  // Lunch
  l("Dal rice", "pan indian", 35, true, "toor_dal:40,rice_white:70,ghee:5,tomato:30,turmeric:1,cumin:2,salt:1", "Pressure-cook dal with tomato and turmeric. Temper with cumin in ghee. Serve over cooked rice."),
  l("Roti with cauliflower sabzi", "north indian", 35, true, "wheat_flour:70,cauliflower:150,sunflower_oil:8,turmeric:1,salt:1", "Knead and roll rotis. Cook cauliflower with turmeric and salt in oil until tender."),
  l("Rajma rice", "north indian", 40, true, "rajma:50,rice_white:60,onion:40,tomato:50,sunflower_oil:8,salt:1", "Pressure-cook soaked rajma. Cook an onion and tomato masala, add rajma and simmer. Serve with rice."),
  l("Chicken curry with rice", "maharashtrian", 45, true, "chicken:120,rice_white:60,onion:40,tomato:50,ginger:5,sunflower_oil:10,salt:1", "Brown onion, add ginger, tomato and chicken, cover and cook until done. Serve with rice."),
  l("Paneer bhurji with roti", "north indian", 30, true, "paneer:80,wheat_flour:60,capsicum:60,tomato:30,sunflower_oil:8,salt:1", "Sauté capsicum and tomato, crumble in paneer and cook for three minutes. Serve with rotis."),
  l("Jowar bhakri with brinjal bharit", "maharashtrian", 40, true, "jowar_flour:70,brinjal:150,sunflower_oil:8,turmeric:1,salt:1", "Roast the brinjal and mash it, cook with oil and turmeric. Pat out bhakri and cook on a griddle."),
  l("Chole rice", "north indian", 45, false, "chickpeas:50,rice_white:60,tomato:50,onion:30,sunflower_oil:8,salt:1", "Pressure-cook soaked chickpeas. Cook an onion-tomato masala, add chickpeas and simmer. Serve with rice."),
  l("Vegetable khichdi", "pan indian", 30, true, "rice_white:40,moong_dal:40,bottle_gourd:100,green_peas:30,ghee:6,cumin:2,salt:1", "Pressure-cook rice, dal and vegetables together with salt. Finish with cumin in ghee."),
  l("Fish curry with rice", "goan", 40, false, "fish_rohu:130,rice_white:60,tomato:50,onion:30,coconut:15,sunflower_oil:8,salt:1", "Cook an onion-tomato-coconut base, add the fish and simmer gently for ten minutes. Serve with rice."),
  l("Egg curry with roti", "north indian", 35, true, "egg:100,wheat_flour:60,onion:40,tomato:50,sunflower_oil:8,salt:1", "Boil the eggs. Cook an onion-tomato gravy, add eggs and simmer. Serve with rotis."),
  l("Samak rice with potato sabzi", "maharashtrian", 30, true, "samak_rice:70,potato:100,curd:100,groundnut_oil:6,cumin:2,rock_salt:1", "Cook samak rice. Sauté diced potato with cumin and rock salt. Serve with curd."),
  l("Sweet potato and curd bowl", "pan indian", 25, false, "sweet_potato:200,curd:150,cumin:2,rock_salt:1", "Boil and cube the sweet potato. Toss with curd, cumin and rock salt."),
  l("Kuttu roti with bottle gourd sabzi", "north indian", 35, false, "kuttu_flour:70,bottle_gourd:150,ghee:8,cumin:2,rock_salt:1", "Make kuttu rotis. Cook grated bottle gourd in ghee with cumin and rock salt."),
  fastLunch("Fruit and paneer plate", "pan indian", 10, true, "paneer:80,apple:100,guava:100", "Cube the paneer and slice the fruit. Serve together."),
  fastLunch("Papaya milk bowl", "pan indian", 5, false, "papaya:150,milk:200", "Cube the papaya and pour over chilled milk."),
  l("Soya chunk curry with rice", "north indian", 30, true, "soy_chunks:35,rice_white:65,onion:30,tomato:50,sunflower_oil:7,salt:1", "Soak the soya chunks. Cook an onion and tomato gravy, simmer the soya in it and serve with rice."),
  l("Tofu masala with roti", "north indian", 30, true, "tofu:200,wheat_flour:40,onion:30,tomato:40,sunflower_oil:6,salt:1", "Cook an onion and tomato masala, fold in cubed tofu and simmer. Serve with rotis."),

  // Dinner
  d("Moong dal khichdi with curd", "pan indian", 30, false, "rice_white:50,moong_dal:40,curd:100,ghee:5,cumin:2,salt:1", "Pressure-cook rice and dal with salt. Temper cumin in ghee, pour over, and serve with curd."),
  d("Bajra roti with palak sabzi", "gujarati", 35, false, "bajra_flour:70,spinach:150,sunflower_oil:8,turmeric:1,salt:1", "Pat out bajra rotis and cook on a griddle. Wilt spinach in oil with turmeric and salt."),
  d("Roti with dal tadka", "north indian", 35, false, "wheat_flour:60,masoor_dal:40,tomato:40,ghee:5,cumin:2,turmeric:1,salt:1", "Cook masoor dal with tomato and turmeric. Temper with cumin in ghee. Serve with rotis."),
  d("Grilled chicken with vegetables", "pan indian", 30, false, "chicken:150,capsicum:60,cabbage:80,sunflower_oil:6,salt:1", "Season the chicken and grill or pan-sear until cooked through. Stir-fry the vegetables in oil."),
  d("Paneer masala with roti", "north indian", 35, false, "paneer:80,wheat_flour:50,tomato:60,onion:30,sunflower_oil:8,salt:1", "Cook an onion-tomato masala, add paneer and simmer for five minutes. Serve with rotis."),
  d("Soya pulao", "pan indian", 30, false, "soy_chunks:30,rice_white:60,green_peas:30,carrot:30,sunflower_oil:8,salt:1", "Soak the soya chunks. Sauté vegetables, add rice, soya and water, and cook covered."),
  d("Tofu stir-fry with rice", "pan indian", 25, false, "tofu:120,rice_white:60,capsicum:50,cabbage:50,sunflower_oil:8,salt:1", "Sear cubed tofu, add the vegetables and toss on high heat. Serve with rice."),
  d("Egg fried rice", "pan indian", 25, false, "egg:100,rice_white:60,cabbage:60,carrot:30,sunflower_oil:8,salt:1", "Scramble the eggs, add shredded vegetables and cooked rice, and toss on high heat."),
  d("Mutton curry with roti", "north indian", 60, false, "mutton:120,wheat_flour:50,onion:40,tomato:40,sunflower_oil:10,salt:1", "Brown onion, add mutton and tomato, and pressure-cook until tender. Serve with rotis."),
  d("Samak rice khichdi", "maharashtrian", 25, false, "samak_rice:70,potato:80,peanut:15,groundnut_oil:6,cumin:2,rock_salt:1", "Fry cumin, add diced potato and peanuts, then samak rice and water. Cook until soft."),
  d("Sabudana vada", "maharashtrian", 30, false, "sabudana:50,potato:80,peanut:15,groundnut_oil:10,cumin:2,rock_salt:1", "Mix soaked sabudana, mashed potato, peanuts and cumin. Shape into patties and shallow-fry."),
  d("Paneer and pumpkin sabzi with kuttu roti", "north indian", 35, false, "paneer:80,pumpkin:150,kuttu_flour:50,ghee:6,cumin:2,rock_salt:1", "Cook pumpkin with cumin until soft, add paneer. Make kuttu rotis on a griddle."),
  fastDinner("Warm milk with banana and almonds", "pan indian", 5, false, "milk:250,banana:100,almond:15", "Warm the milk. Serve with sliced banana and almonds."),
  fastDinner("Banana and milk supper", "pan indian", 5, false, "banana:150,milk:250", "Serve ripe banana with a glass of warm milk."),
  fastDinner("Curd and pomegranate bowl", "pan indian", 5, false, "curd:200,pomegranate:100", "Fold pomegranate seeds into chilled curd."),
  d("Soya and peas masala with roti", "north indian", 35, false, "soy_chunks:35,green_peas:60,wheat_flour:55,onion:30,tomato:40,sunflower_oil:6,salt:1", "Soak the soya chunks, cook them with peas in an onion and tomato masala, and serve with rotis."),
  d("Paneer and tofu sabzi with roti", "north indian", 35, false, "paneer:50,tofu:160,wheat_flour:35,capsicum:40,tomato:30,sunflower_oil:4,salt:1", "Sauté capsicum and tomato, add cubed paneer and tofu, and cook briefly. Serve with rotis."),

  // Snacks
  s("Roasted chana", "pan indian", 5, true, "chickpeas:40", "Dry-roast soaked, drained chickpeas until crisp."),
  s("Seasonal fruit bowl", "pan indian", 5, true, "apple:100,papaya:100,pomegranate:50", "Cut the fruit and serve."),
  s("Buttermilk with peanuts", "pan indian", 5, true, "buttermilk:200,peanut:20", "Serve chilled buttermilk with a handful of roasted peanuts."),
  s("Moong sprouts salad", "pan indian", 10, true, "moong_dal:30,cucumber:50,tomato:30,salt:1", "Sprout the moong and steam it for ten minutes until soft. Cool, then toss with chopped cucumber, tomato and salt."),
  s("Boiled egg", "pan indian", 12, true, "egg:100,salt:1", "Boil the egg for ten minutes, peel and season with salt."),
  s("Banana with almonds", "pan indian", 3, true, "banana:100,almond:20", "Serve a ripe banana with almonds."),
  s("Curd with jaggery", "pan indian", 3, true, "curd:150,jaggery:10", "Stir jaggery into chilled curd."),
  s("Paneer cubes with cucumber", "pan indian", 5, true, "paneer:60,cucumber:60,rock_salt:1", "Cube the paneer and cucumber, and sprinkle with rock salt."),
  s("Ragi laddoo", "south indian", 20, true, "ragi_flour:30,jaggery:15,ghee:8", "Roast ragi flour in ghee, mix with melted jaggery and shape into laddoos."),
  s("Turmeric milk", "pan indian", 5, false, "milk:200,turmeric:1", "Warm the milk and stir in turmeric."),
  s("Coconut jaggery bites", "south indian", 10, true, "coconut:30,jaggery:10", "Mix grated coconut with melted jaggery and shape into bites."),
  s("Guava with curd", "pan indian", 5, false, "guava:150,curd:100", "Slice the guava and serve with chilled curd."),
  s("Roasted soya chunks", "north indian", 15, true, "soy_chunks:35,sunflower_oil:4,salt:1", "Soak the soya chunks, squeeze dry and roast with oil and salt until crisp."),
  s("Tofu chaat", "north indian", 10, true, "tofu:120,chickpeas:20,tomato:40,onion:20,coriander_leaves:5,salt:1", "Boil soaked chickpeas until soft. Cube the tofu, toss with the chickpeas, chopped tomato, onion, coriander and salt."),

  // Free of dairy, gluten, nuts, soya, onion, garlic and root vegetables, so a week can be filled for vegan and Jain homes and most allergies
  b("Tomato poha", "maharashtrian", 15, true, "poha:60,tomato:50,green_peas:30,sunflower_oil:6,turmeric:1,salt:1", "Rinse the poha. Cook tomato and peas in oil with turmeric, fold in the poha and steam for two minutes."),
  b("Jowar vegetable porridge", "maharashtrian", 25, false, "jowar_flour:55,cabbage:50,green_peas:30,sunflower_oil:5,cumin:2,salt:1", "Temper cumin, add cabbage and peas, then whisk in jowar flour with water and cook until thick."),
  b("Banana ragi bowl", "south indian", 15, false, "ragi_flour:45,banana:100,jaggery:8,coconut:15", "Cook ragi in water until thick, stir in jaggery and top with banana and coconut."),
  b("Chana dal chilla", "north indian", 20, true, "chana_dal:55,tomato:30,coriander_leaves:5,green_chilli:3,sunflower_oil:6,salt:1", "Soak and grind the dal to a batter, add tomato and chilli, and cook thin on a hot pan."),
  b("Rice and moong idli", "south indian", 25, true, "rice_white:45,moong_dal:30,cumin:2,sunflower_oil:3,salt:1", "Grind soaked rice and dal, leave the batter to rise, and steam in idli moulds."),
  b("Chickpea and cucumber bowl", "pan indian", 10, true, "chickpeas:55,cucumber:80,tomato:50,coriander_leaves:5,salt:1", "Boil soaked chickpeas and toss with chopped cucumber, tomato and coriander."),
  b("Coconut poha with peas", "maharashtrian", 15, true, "poha:55,coconut:20,green_peas:30,sunflower_oil:4,salt:1", "Rinse the poha, steam with peas, and fold in grated coconut."),
  // AC-AI-30: filling enough for a tall or active adult, whose portion can only be doubled
  b("Rice and moong pongal", "south indian", 30, true, "rice_white:50,moong_dal:40,sunflower_oil:8,cumin:2,salt:1", "Pressure-cook rice and dal with extra water until soft, then temper cumin in oil and stir it in."),
  b("Besan and capsicum chilla", "north indian", 20, true, "besan:70,capsicum:40,tomato:40,coriander_leaves:5,sunflower_oil:8,salt:1", "Mix a batter of besan, water, chopped capsicum, tomato and coriander. Pour on a hot pan and cook both sides."),
  b("Moong dosa with coconut chutney", "south indian", 25, true, "moong_dal:60,rice_white:15,coconut:20,green_chilli:3,sunflower_oil:6,salt:1", "Grind soaked dal and rice to a batter and cook thin on a hot pan. Grind coconut and chilli for the chutney."),
  b("Bajra and cabbage paratha", "gujarati", 30, true, "bajra_flour:70,cabbage:60,coriander_leaves:5,cumin:2,sunflower_oil:8,salt:1", "Knead bajra flour with grated cabbage, coriander and cumin. Pat out and cook on a griddle with oil."),
  b("Jowar and spinach chilla", "maharashtrian", 20, true, "jowar_flour:50,besan:30,spinach:50,cumin:2,sunflower_oil:7,salt:1", "Mix jowar flour and besan with water and chopped spinach. Pour on a hot pan and cook both sides."),
  b("Chana dal dhokla with coconut", "gujarati", 35, true, "chana_dal:50,rice_white:30,coconut:12,green_chilli:3,sunflower_oil:5,salt:1", "Grind soaked dal and rice, leave the batter to rise, and steam. Pour over hot oil with chilli and top with coconut."),
  b("Ragi dosa with coconut chutney", "south indian", 25, true, "ragi_flour:50,rice_white:25,coconut:20,green_chilli:3,sunflower_oil:6,salt:1", "Mix ragi flour with ground soaked rice and water, and cook thin on a hot pan. Grind coconut and chilli for the chutney."),
  b("Chickpea poha", "maharashtrian", 20, true, "poha:50,chickpeas:30,tomato:40,sunflower_oil:7,turmeric:1,salt:1", "Boil soaked chickpeas. Cook tomato in oil with turmeric, add the chickpeas, fold in rinsed poha and steam for two minutes."),
  l("Chana dal and bottle gourd with rice", "pan indian", 35, true, "chana_dal:50,rice_white:60,bottle_gourd:120,sunflower_oil:7,turmeric:1,salt:1", "Pressure-cook soaked chana dal with bottle gourd and turmeric, temper with oil, and serve with rice."),
  l("Bajra bhakri with besan pitla", "maharashtrian", 30, true, "bajra_flour:65,besan:40,tomato:40,sunflower_oil:8,turmeric:1,salt:1", "Whisk besan into water and cook with tomato and turmeric until thick. Serve with bajra bhakri."),
  l("Capsicum and peas pulao with toor dal", "north indian", 35, true, "rice_white:65,toor_dal:40,capsicum:50,green_peas:40,cumin:2,sunflower_oil:7,salt:1", "Cook rice with cumin, capsicum and peas. Pressure-cook the dal and serve alongside."),
  l("Ragi roti with chickpea and pumpkin curry", "south indian", 40, true, "ragi_flour:60,chickpeas:45,pumpkin:100,sunflower_oil:7,turmeric:1,salt:1", "Simmer soaked, cooked chickpeas with pumpkin and turmeric. Pat out ragi rotis and cook on a griddle."),
  d("Jowar roti with moong dal and cauliflower", "north indian", 35, false, "jowar_flour:65,moong_dal:40,cauliflower:100,sunflower_oil:7,turmeric:1,salt:1", "Cook the dal dry with cauliflower and turmeric, and serve with jowar rotis."),
  d("Bajra roti with chana dal and pumpkin", "gujarati", 40, false, "bajra_flour:60,chana_dal:45,pumpkin:100,sunflower_oil:7,cumin:2,salt:1", "Cook soaked chana dal with pumpkin and cumin until soft, and serve with bajra rotis."),
  d("Toor dal with okra and rice", "pan indian", 35, false, "toor_dal:45,rice_white:65,okra:100,sunflower_oil:7,turmeric:1,salt:1", "Pressure-cook the dal with turmeric, sauté the okra in oil, and serve with rice."),
  d("Ragi roti with masoor dal and bottle gourd", "south indian", 35, false, "ragi_flour:60,masoor_dal:45,bottle_gourd:120,sunflower_oil:7,turmeric:1,salt:1", "Cook masoor dal with bottle gourd and turmeric, and serve with ragi rotis."),
  l("Masoor dal with rice and cabbage", "pan indian", 35, true, "masoor_dal:45,rice_white:60,cabbage:80,sunflower_oil:6,turmeric:1,salt:1", "Pressure-cook the dal with turmeric, sauté the cabbage, and serve with rice."),
  l("Chickpea pulao", "north indian", 40, true, "chickpeas:50,rice_white:55,tomato:50,capsicum:40,sunflower_oil:7,salt:1", "Cook soaked chickpeas, then cook rice with them, tomato and capsicum."),
  l("Jowar bhakri with chana dal and okra", "maharashtrian", 40, true, "jowar_flour:60,chana_dal:30,okra:100,sunflower_oil:7,turmeric:1,salt:1", "Cook the dal soft, sauté the okra, and serve with jowar bhakri."),
  l("Rajma tomato rice bowl", "north indian", 40, true, "rajma:50,rice_white:55,tomato:70,sunflower_oil:6,cumin:2,salt:1", "Pressure-cook soaked rajma, simmer with a tomato and cumin base, and serve with rice."),
  l("Moong dal with pumpkin and rice", "pan indian", 30, true, "moong_dal:45,rice_white:55,pumpkin:120,sunflower_oil:5,turmeric:1,salt:1", "Cook the dal, cook the pumpkin with turmeric, and serve with rice."),
  l("Bajra roti with moong and capsicum", "gujarati", 35, true, "bajra_flour:65,moong_dal:30,capsicum:90,sunflower_oil:7,salt:1", "Cook the dal dry with capsicum and serve with bajra rotis."),
  l("Toor dal rice with cauliflower", "pan indian", 35, true, "toor_dal:45,rice_white:55,cauliflower:100,sunflower_oil:6,turmeric:1,salt:1", "Pressure-cook the dal, sauté the cauliflower, and serve with rice."),
  d("Moong dal and spinach khichdi", "pan indian", 30, false, "rice_white:45,moong_dal:45,spinach:100,sunflower_oil:6,cumin:2,salt:1", "Pressure-cook rice and dal with chopped spinach, then temper with cumin."),
  d("Jowar roti with chickpea curry", "north indian", 40, false, "jowar_flour:55,chickpeas:45,tomato:70,sunflower_oil:7,turmeric:1,salt:1", "Simmer soaked, cooked chickpeas in a tomato gravy and serve with jowar rotis."),
  d("Vegetable rice with masoor", "south indian", 35, false, "rice_white:55,masoor_dal:40,green_peas:40,capsicum:40,sunflower_oil:6,salt:1", "Cook rice and masoor with peas and capsicum in one pot."),
  d("Bajra khichdi with vegetables", "gujarati", 40, false, "bajra_flour:50,moong_dal:40,cabbage:70,pumpkin:70,sunflower_oil:6,salt:1", "Cook dal and vegetables, whisk in bajra flour and cook until soft."),
  d("Rice with dal palak", "north indian", 30, false, "rice_white:55,toor_dal:45,spinach:100,sunflower_oil:6,turmeric:1,salt:1", "Cook the dal, add chopped spinach and simmer, and serve with rice."),
  d("Besan pitla with rice", "maharashtrian", 25, false, "besan:45,rice_white:55,tomato:40,sunflower_oil:8,turmeric:1,salt:1", "Whisk besan into water, cook with tomato and turmeric until thick, and serve with rice."),
  d("Rajma and cabbage with jowar roti", "north indian", 40, false, "rajma:45,jowar_flour:50,cabbage:80,sunflower_oil:6,salt:1", "Cook soaked rajma with cabbage and serve with jowar rotis."),
  s("Chickpea chaat", "north indian", 10, true, "chickpeas:40,tomato:40,cucumber:40,salt:1", "Toss boiled chickpeas with chopped tomato and cucumber."),
  s("Jaggery poha", "maharashtrian", 5, true, "poha:30,jaggery:10,coconut:15", "Rinse the poha and mix with jaggery and coconut."),
  s("Cucumber and tomato salad", "pan indian", 5, true, "cucumber:120,tomato:80,coconut:15,salt:1", "Chop, toss and top with coconut."),
  s("Papaya and banana bowl", "pan indian", 5, true, "papaya:150,banana:80", "Cube the fruit and serve."),
  s("Moong dal salad with pomegranate", "pan indian", 10, true, "moong_dal:30,pomegranate:50,cucumber:50,salt:1", "Sprout the moong and steam it for ten minutes until soft. Cool, then toss with pomegranate and cucumber."),
  s("Ragi jaggery porridge", "south indian", 10, false, "ragi_flour:25,jaggery:10", "Cook ragi in water until smooth and sweeten with jaggery."),
  s("Guava and apple plate", "pan indian", 5, true, "guava:100,apple:100", "Slice and serve."),
];
