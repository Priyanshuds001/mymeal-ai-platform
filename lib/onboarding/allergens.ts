/** The picks on the food-and-health screen, in screen order. */
export const ALLERGEN_PICKS = ["Peanuts", "Shellfish", "Dairy", "Gluten", "Soy", "Tree nuts", "Sesame"] as const;

const TAGS: Record<string, string> = {
  peanut: "peanut", peanuts: "peanut", groundnut: "peanut", groundnuts: "peanut",
  dairy: "milk", milk: "milk",
  gluten: "gluten", wheat: "gluten",
  soy: "soy", soya: "soy", soybean: "soy", soybeans: "soy",
  "tree nut": "tree_nut", "tree nuts": "tree_nut", cashew: "tree_nut", cashews: "tree_nut", almond: "tree_nut", almonds: "tree_nut",
  walnut: "tree_nut", walnuts: "tree_nut", pistachio: "tree_nut", pistachios: "tree_nut",
  sesame: "sesame", til: "sesame",
  shellfish: "shellfish", prawn: "shellfish", prawns: "shellfish", shrimp: "shellfish", crab: "shellfish",
  egg: "egg", eggs: "egg",
  fish: "fish",
  mustard: "mustard",
};

/** Every tag a picked or typed allergy can map to; anything else is not a tag the safety rules know. */
export const KNOWN_ALLERGENS: ReadonlySet<string> = new Set(Object.values(TAGS));

export type AllergyClass = { typed: false; allergen: string } | { typed: true; text: string };

/**
 * Maps what the customer picked or typed to an allergen tag the safety rules know.
 * Anything else stays as typed text so an admin can map it (SAF-12); it is never dropped.
 */
export function classifyAllergy(input: string): AllergyClass | null {
  if (typeof input !== "string") return null;
  const text = input.trim();
  if (text === "") return null;
  const key = text.toLowerCase().replace(/\s+/g, " ");
  // own keys only: "constructor" or "__proto__" must stay typed text, never reach an inherited member
  return Object.hasOwn(TAGS, key) ? { typed: false, allergen: TAGS[key] } : { typed: true, text };
}
