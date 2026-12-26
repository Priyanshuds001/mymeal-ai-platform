// Spec 020, AC-MOD-06. A cook follows the dish name and method, so neither may name something the ingredient list does not hold.
// Known limit: a word list in English and common Hindi kitchen words. It is a second net under the ingredient check, not a proof.
import type { Ingredient, RecipeLine } from "../../domain/types";

export const ALLERGEN_WORDS: Record<string, string[]> = {
  peanut: ["peanut", "groundnut", "moongphali", "mungfali", "moongfali", "singdana", "shengdana", "sing dana"],
  tree_nut: ["nut", "akhrot", "almond", "badam", "cashew", "kaju", "walnut", "pistachio", "pista", "hazelnut", "pecan"],
  milk: ["milk", "butter", "ghee", "curd", "dahi", "yoghurt", "yogurt", "cream", "malai", "cheese", "paneer", "khoya", "mawa", "buttermilk", "chaas", "makhan", "doodh", "dudh", "lassi", "shrikhand"],
  gluten: ["wheat", "atta", "maida", "bread", "semolina", "rava", "sooji", "suji", "naan", "kulcha", "pasta", "noodle", "barley", "jau", "hing", "asafoetida", "seviyan", "vermicelli", "gehun", "dalia", "daliya"],
  soy: ["soy", "soya", "tofu"],
  sesame: ["sesame", "til", "tahini"],
  mustard: ["mustard", "sarson", "sarso", "rai"],
  egg: ["egg", "anda", "ande"],
  fish: ["fish", "machli", "machhi"],
  shellfish: ["shellfish", "prawn", "shrimp", "crab", "lobster", "jhinga", "kolambi"],
};

export const says = (text: string, word: string) => new RegExp(`\\b${word}(?:s|es)?\\b`, "i").test(text);

/** "Curd (dahi)" is known as "curd" and as "dahi". */
export const namesOf = (i: Ingredient) => i.name.toLowerCase().split(/[(),]/).map((s) => s.trim()).filter((s) => s.length > 2 && !["white", "fresh"].includes(s));

/** Kitchen names for foods whose listed name is longer or in English. */
const ALSO_CALLED: Record<string, string[]> = {
  turmeric: ["haldi"], cumin: ["jeera", "zeera"], coriander_leaves: ["dhania", "cilantro", "kothimbir"], semolina: ["suji", "sooji"], green_chilli: ["chili", "chilies", "chillies", "mirch", "mirchi"],
};

/** Foods a cook would add that we hold no figures for, so no dish can list them (MYAI-086). */
const NOT_HELD = ["honey", "shahad", "papad"];

/** "Turmeric powder" is written as "turmeric" and "Cumin seeds" as "cumin": the food without its form. "Gram flour" stays whole, as "gram" is also a weight. */
const cookNames = (i: Ingredient) => [
  ...namesOf(i).flatMap((n) => [n, n.replace(/^green /, "").replace(/ (?:powder|seeds|leaves|flour)$/, "")]).filter((n) => n !== "gram"),
  ...(ALSO_CALLED[i.id] ?? []),
];

/** The first word in `text` that the dish does not account for, or null. */
export function mentionsUnlisted(raw: string, lines: RecipeLine[], ingredients: Record<string, Ingredient>): string | null {
  // the word lists are in Latin letters, so text in any other script cannot be checked and is refused (AC-SF2-02)
  const foreign = raw.match(/(?!\p{Script=Latin})\p{L}+/u);
  if (foreign) return foreign[0];
  // hidden characters and hyphens must not split a word apart
  const text = raw.normalize("NFKC").replace(/\p{Cf}/gu, "").replace(/(?<=\p{L})-(?=\p{L})/gu, "");
  const listed = lines.flatMap((l) => (ingredients[l.ingredientId] ? [ingredients[l.ingredientId]] : []));
  const listedNames = listed.flatMap((i) => [i.name.toLowerCase(), ...(ALSO_CALLED[i.id] ?? [])]).join(" | ");

  for (const i of Object.values(ingredients))
    for (const name of cookNames(i)) {
      const plain = name.replace(/[^a-z ]/g, "");
      if (says(text, plain) && !says(listedNames, plain)) return plain;
    }

  const held = NOT_HELD.find((w) => says(text, w) && !says(listedNames, w));
  if (held) return held;

  const present = new Set(listed.flatMap((i) => i.allergens ?? []));
  for (const [allergen, words] of Object.entries(ALLERGEN_WORDS)) {
    if (present.has(allergen)) continue;
    const word = words.find((w) => says(text, w) && !says(listedNames, w));
    if (word) return word;
  }
  return null;
}
