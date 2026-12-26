import { listedMedicines } from "./medicines";
import { aimsTooLow, isMedicallyFlagged, isUnderweight } from "./targets";
import type { Diet, Ingredient, Person, RecipeLine } from "./types";

export type RuleId = "SAF-01" | "SAF-02" | "SAF-12" | "DIET" | "FAST" | "AMOUNT";

export interface Violation {
  rule: RuleId;
  personId: string;
  ingredientId?: string;
  detail: string;
}

export interface ValidationResult {
  ok: boolean;
  violations: Violation[];
}

const DIET_BLOCKS: Record<Diet, string[]> = {
  non_vegetarian: [],
  eggetarian: ["meat"],
  vegetarian: ["meat", "egg"],
  vegan: ["meat", "egg", "dairy"],
  jain: ["meat", "egg", "root_vegetable", "onion_garlic"],
};

/** Allergen tags that also count as the dairy food group for vegans. */
const DAIRY_ALLERGEN = "milk";

/**
 * The most of one ingredient, in grams, one serving of a dish may hold (AC-SF-04). Cautious kitchen amounts chosen by the
 * developer, not clinical values: a dietitian has to confirm them.
 */
export const MAX_GRAMS: Record<string, number> = {
  salt: 5, rock_salt: 5, turmeric: 5, cumin: 10, mustard_seeds: 10, green_chilli: 20, ginger: 30, garlic: 30,
  coriander_leaves: 60, sunflower_oil: 30, groundnut_oil: 30, ghee: 30, sugar: 30, jaggery: 30, sesame: 30,
  peanut: 60, almond: 60, cashew: 60, coconut: 100, soy_chunks: 70, milk: 500, buttermilk: 500,
};
const DEFAULT_MAX_GRAMS = 400;

/** How many times a dish may be scaled before one ingredient passes its limit for one serving. */
export const maxPortion = (lines: RecipeLine[]): number =>
  Math.min(...lines.filter((l) => l.grams > 0).map((l) => (MAX_GRAMS[l.ingredientId] ?? DEFAULT_MAX_GRAMS) / l.grams));

/** An allergy tag, or an ingredient match ("ingredient:wheat_flour"), in plain words. */
export const allergenName = (a: string) => a.replace(/^ingredient:/, "").replace(/_/g, " ");

/** Whether a fast reaches this meal: one that ends in the evening leaves dinner out. */
export const fastCovers = (fast: { atNight?: boolean }, slot: string): boolean => !(fast.atNight && slot === "dinner");

export function validateMeal(input: {
  lines: RecipeLine[];
  eaters: Person[];
  ingredients: Record<string, Ingredient>;
}): ValidationResult {
  const violations: Violation[] = [];

  for (const person of input.eaters) {
    const allergic = person.allergies.length > 0;
    for (const alg of person.unmappedAllergies) {
      violations.push({ rule: "SAF-12", personId: person.id, detail: `Unmapped allergy "${alg}" needs confirmation` });
    }

    for (const line of input.lines) {
      const ing = input.ingredients[line.ingredientId];
      const most = MAX_GRAMS[line.ingredientId] ?? DEFAULT_MAX_GRAMS;
      if (line.grams > most) {
        violations.push({ rule: "AMOUNT", personId: person.id, ingredientId: line.ingredientId, detail: `${line.grams} g is more than ${most} g in one serving` });
      }

      if (!ing) {
        if (allergic) {
          violations.push({ rule: "SAF-02", personId: person.id, ingredientId: line.ingredientId, detail: "Ingredient unknown" });
        }
        continue;
      }

      // spec 021: an allergy matched to one ingredient
      if (person.allergies.some((a) => a.allergen === `ingredient:${ing.id}`)) {
        violations.push({ rule: "SAF-01", personId: person.id, ingredientId: ing.id, detail: `Contains ${allergenName(`ingredient:${ing.id}`)}` });
      }

      if (allergic) {
        if (ing.allergens === null) {
          violations.push({ rule: "SAF-02", personId: person.id, ingredientId: ing.id, detail: "No allergen declaration" });
        } else {
          for (const a of person.allergies) {
            if (ing.allergens.includes(a.allergen)) {
              violations.push({ rule: "SAF-01", personId: person.id, ingredientId: ing.id, detail: `Contains ${a.allergen}` });
            }
          }
        }
      }

      const groups = new Set(ing.groups);
      if (ing.allergens?.includes(DAIRY_ALLERGEN)) groups.add("dairy");
      for (const g of DIET_BLOCKS[person.diet]) {
        if (groups.has(g)) {
          violations.push({ rule: "DIET", personId: person.id, ingredientId: ing.id, detail: `${person.diet} excludes ${g}` });
        }
      }

      if (person.fastingToday === "upvas_food" && !ing.upvasAllowed) {
        violations.push({ rule: "FAST", personId: person.id, ingredientId: ing.id, detail: "Not allowed on an upvas day" });
      }
      if (person.fastingToday === "fruits_milk" && !(ing.fruit || ing.allergens?.includes(DAIRY_ALLERGEN))) {
        violations.push({ rule: "FAST", personId: person.id, ingredientId: ing.id, detail: "Only fruit and milk on this fast" });
      }
    }
  }

  return { ok: violations.length === 0, violations };
}

export function requiresDietitianReview(people: Person[]): { required: boolean; reasons: string[] } {
  const reasons = new Set<string>();
  for (const p of people) {
    if (p.conditions.length || p.unmappedConditions.length) reasons.add("medical condition");
    if (listedMedicines(p.medicines).length) reasons.add("medicine or supplement");
    if (p.pregnant) reasons.add("pregnancy");
    if (p.breastfeeding) reasons.add("breastfeeding");
    if (p.ageYears < 18) reasons.add("child");
    if (isUnderweight(p)) reasons.add("underweight");
    else if (aimsTooLow(p)) reasons.add("target weight below the healthy range");
    if (isMedicallyFlagged(p) && !reasons.size) reasons.add("fast weight change");
    if (p.fastingToday && isMedicallyFlagged(p)) reasons.add("fasting with a medical flag");
  }
  return { required: reasons.size > 0, reasons: [...reasons] };
}
