import { describe, expect, it } from "vitest";
import { sampleIngredients } from "../../domain/sample-ingredients";
import type { Diet } from "../../domain/types";
import { generatePlan } from "../generate-plan";
import { RuleBasedEngine } from "./engine";

// every diet the app offers, alone and with common allergies, must be able to fill a week: a rejected plan leaves the customer with nothing
const DIETS: Diet[] = ["vegetarian", "eggetarian", "non_vegetarian", "vegan", "jain"];
const ALLERGIES = [[], ["milk"], ["gluten"], ["peanut"], ["milk", "gluten"], ["milk", "gluten", "peanut", "soy", "tree_nut"]];

async function week(diet: Diet, allergens: string[]) {
  const member = {
    id: "a", name: "A", isAccountHolder: true, sex: "female", ageYears: 30, heightCm: 160, weightKg: 60, goal: "maintain", activity: "light", diet,
    allergiesDeclared: true, conditionsDeclared: true, allergies: allergens.map((allergen) => ({ allergen, severity: "severe" })),
  };
  const ports = {
    store: { savePlan: async () => {} }, log: { record: async () => {} }, queue: { enqueue: async () => {} },
    lock: { acquire: () => true, release: () => {} }, newId: () => "p",
  };
  const draft = { id: "h", members: [member], mealsWanted: ["breakfast", "lunch", "snack", "dinner"], cuisines: ["maharashtrian"] };
  return generatePlan(draft as never, new RuleBasedEngine(), ports as never, { ingredients: sampleIngredients, startDate: "2026-12-24" });
}

describe("a week can be planned", () => {
  for (const diet of DIETS) {
    it(`for ${diet}, with and without common allergies`, async () => {
      for (const allergens of ALLERGIES) expect([allergens.join("+"), (await week(diet, allergens)).status]).not.toEqual([allergens.join("+"), "rejected"]);
    });
  }
});
