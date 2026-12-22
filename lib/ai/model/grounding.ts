// Spec 020, AC-MOD-06. A cook follows the dish name and method, so neither may name something the ingredient list does not hold.
// Known limit: a word list in English and common Hindi kitchen words. It is a second net under the ingredient check, not a proof.
import type { Ingredient, RecipeLine } from "../../domain/types";

const ALLERGEN_WORDS: Record<string, string[]> = {
  peanut: ["peanut", "groundnut", "moongphali"],
  tree_nut: ["nut", "almond", "badam", "cashew", "kaju", "walnut", "pistachio", "pista", "hazelnut", "pecan"],
  milk: ["milk", "butter", "ghee", "curd", "dahi", "yoghurt", "yogurt", "cream", "malai", "cheese", "paneer", "khoya", "mawa", "buttermilk", "chaas"],
  gluten: ["wheat", "atta", "maida", "bread", "semolina", "rava", "sooji", "seviyan", "vermicelli"],
  soy: ["soy", "soya", "tofu"],
  sesame: ["sesame", "til", "tahini"],
  mustard: ["mustard", "sarson"],
  egg: ["egg"],
  fish: ["fish", "prawn", "shrimp", "crab", "shellfish"],
};

const says = (text: string, word: string) => new RegExp(`\\b${word}(?:s|es)?\\b`, "i").test(text);

/** "Curd (dahi)" is known as "curd" and as "dahi". */
const namesOf = (i: Ingredient) => i.name.toLowerCase().split(/[(),]/).map((s) => s.trim()).filter((s) => s.length > 2 && !["white", "fresh"].includes(s));

/** The first word in `text` that the dish does not account for, or null. */
export function mentionsUnlisted(text: string, lines: RecipeLine[], ingredients: Record<string, Ingredient>): string | null {
  const listed = lines.flatMap((l) => (ingredients[l.ingredientId] ? [ingredients[l.ingredientId]] : []));
  const listedNames = listed.map((i) => i.name.toLowerCase()).join(" | ");

  for (const i of Object.values(ingredients))
    for (const name of namesOf(i)) {
      const plain = name.replace(/[^a-z ]/g, "");
      if (says(text, plain) && !says(listedNames, plain)) return plain;
    }

  const present = new Set(listed.flatMap((i) => i.allergens ?? []));
  for (const [allergen, words] of Object.entries(ALLERGEN_WORDS)) {
    if (present.has(allergen)) continue;
    const word = words.find((w) => says(text, w) && !says(listedNames, w));
    if (word) return word;
  }
  return null;
}
