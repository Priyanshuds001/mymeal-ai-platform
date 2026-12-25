// AC-COOK-28: what the name of a dish says about the food in it. A typed dish has no ingredient list, so this can refuse a dish but never clear one.
import { ALLERGEN_WORDS, namesOf, says } from "../ai/model/grounding";
import { sampleIngredients } from "../domain/sample-ingredients";
import type { Diet } from "../domain/types";

/** Dish names that hold the allergen without saying so. Added to the word list the planner uses. */
const DISH_WORDS: Record<string, string[]> = {
  peanut: ["chikki"],
  tree_nut: ["katli"],
  milk: ["kheer", "raita", "kadhi", "rabdi", "rabri", "basundi", "rasmalai", "rasgulla", "gulab jamun", "barfi", "burfi", "peda", "kulfi", "sheera", "halwa", "malpua"],
  gluten: ["roti", "chapati", "phulka", "paratha", "naan", "kulcha", "puri", "poori", "bhakri", "pav", "toast", "sandwich", "pasta", "noodle", "maggi", "samosa", "upma", "sheera", "cake", "biscuit"],
  sesame: ["chikki"],
  egg: ["omelette", "omelet", "mayonnaise", "mayo"],
  fish: ["surmai", "pomfret", "bangda", "rohu", "rawas", "bombil", "hilsa", "tuna", "salmon"],
  shellfish: ["clam", "mussel", "oyster", "squid"],
};
const MEAT = ["chicken", "murgh", "mutton", "lamb", "goat", "gosht", "keema", "kheema", "meat", "pork", "beef", "bacon", "ham", "sausage", ...ALLERGEN_WORDS.fish, ...DISH_WORDS.fish, ...ALLERGEN_WORDS.shellfish, ...DISH_WORDS.shellfish];
const EGG = [...ALLERGEN_WORDS.egg, ...DISH_WORDS.egg];
const DAIRY = [...ALLERGEN_WORDS.milk, ...DISH_WORDS.milk];
const ROOTS = ["onion", "garlic", "potato", "potatoes", "aloo", "batata", "pyaz", "kanda", "lasun", "lahsun", "ginger", "carrot", "gajar", "beetroot", "radish", "mooli"];
const DIET_WORDS: Record<Diet, string[]> = {
  non_vegetarian: [], eggetarian: MEAT, vegetarian: [...MEAT, ...EGG], vegan: [...MEAT, ...EGG, ...DAIRY], jain: [...MEAT, ...EGG, ...ROOTS],
};

/** Words that name another food than they seem to: coconut milk is not milk, and a millet roti has no wheat. */
const plain = (dish: string) =>
  dish.normalize("NFKC").replace(/\p{Cf}/gu, "")
    .replace(/\b(coconut|soya?|almond|badam|cashew|oat)[ -]+(?:milk|cream|curd|paneer)\b/gi, "$1")
    .replace(/\b(peanut|almond|cashew|nut)[ -]+butter\b/gi, "$1")
    .replace(/\b(jowar|bajra|bajri|ragi|nachni|rice|tandul|kuttu|rajgira|makki|makai)([ -]+(?:ki|chi))?[ -]+(?:roti|bhakri|paratha|puri|atta|flour)\b/gi, "$1");

const named = (dish: string, words: string[]) => words.some((w) => says(plain(dish), w));

export const namesAllergen = (dish: string, allergen: string) =>
  named(dish, [...(ALLERGEN_WORDS[allergen] ?? []), ...(DISH_WORDS[allergen] ?? []),
    ...Object.values(sampleIngredients).filter((i) => i.allergens?.includes(allergen)).flatMap(namesOf)]);

export const dietWordIn = (dish: string, diet: Diet) => named(dish, DIET_WORDS[diet]);
