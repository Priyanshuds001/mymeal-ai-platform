import { describe, expect, it } from "vitest";
import { RuleBasedEngine } from "../ai/rule-based/engine";
import { DISHES } from "../ai/rule-based/dishes";
import { sampleIngredients as db } from "../domain/sample-ingredients";
import type { Person, PlanRequest } from "../ai/types";

const eater = { id: "a", name: "A", sex: "male", ageYears: 30, heightCm: 170, weightKg: 70, activity: "moderate", goal: "lose", paceKgPerWeek: 0.5, diet: "vegetarian",
  allergies: [], unmappedAllergies: [], conditions: [], unmappedConditions: [], medicines: [], pregnant: false, breastfeeding: false } as unknown as Person;
const share = { breakfast: 0.25, lunch: 0.3, dinner: 0.3, snack: 0.15 } as const;

async function dayProtein(person: Person) {
  const slots = [0, 1, 2, 3, 4, 5, 6].flatMap((day) => (Object.keys(share) as (keyof typeof share)[]).map((slot) => ({ day, slot, eaters: [person], packed: false, avoidDishNames: [] as string[], preferHighProtein: false })));
  const out = (await new RuleBasedEngine().generatePlan({ householdId: "h", startDate: "2026-12-07", defaults: {}, slots } as unknown as PlanRequest)) as { meals: { slot: keyof typeof share; name: string }[] };
  const total = out.meals.reduce((sum, m) => {
    const dish = DISHES.find((d) => d.name === m.name)!;
    const of = (key: "kcalPer100g" | "proteinPer100g") => dish.lines.reduce((s, l) => s + (db[l.ingredientId][key] * l.grams) / 100, 0);
    const portion = Math.min(2, Math.max(0.5, (1957 * share[m.slot]) / of("kcalPer100g")));
    return sum + of("proteinPer100g") * portion;
  }, 0);
  return total / 7;
}

describe("AC-AI-29 protein in the rule-based plan", () => {
  // it was 90% when one day could hold four soya dishes; with one a day (AC-AI-31) a vegetarian plan reaches about 1.3 g per kg
  it("comes within 80% of a 112 g vegetarian target, with soya at one meal a day", async () => {
    expect(await dayProtein(eater)).toBeGreaterThanOrEqual(112 * 0.8);
  });
  it("keeps the plain rotation for someone with a condition", async () => {
    expect(await dayProtein({ ...eater, conditions: ["diabetes"] } as unknown as Person)).toBeLessThan(await dayProtein(eater));
  });
});
