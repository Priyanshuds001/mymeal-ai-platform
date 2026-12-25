import { describe, expect, it } from "vitest";
import type { Diet } from "../domain/types";
import { DISHES } from "../ai/rule-based/dishes";
import { RuleBasedEngine } from "../ai/rule-based/engine";
import { household, member } from "../ai/fixtures";
import { mealKey } from "./plan";
import { EARLY, ingredients, makePlan } from "./fixtures";
import { swapOptions } from "./swap";

// a family with different needs who eat together: vegetarian, a tall man with a peanut allergy, and a Jain parent
const family = () => household({
  mealsWanted: ["breakfast", "lunch", "dinner"],
  members: [
    member({ id: "asha", name: "Asha", isAccountHolder: true, sex: "female", ageYears: 36, heightCm: 160, weightKg: 60, targetWeightKg: 60, goal: "maintain", activity: "light", diet: "vegetarian", allergies: [] }),
    member({ id: "ravi", name: "Ravi", isAccountHolder: false, sex: "male", ageYears: 38, heightCm: 176, weightKg: 78, targetWeightKg: 78, goal: "maintain", activity: "moderate", diet: "non_vegetarian", allergies: [{ allergen: "peanut", severity: "severe" }] }),
    member({ id: "venkat", name: "Venkatalakshmi", isAccountHolder: false, sex: "female", ageYears: 58, heightCm: 154, weightKg: 56, targetWeightKg: 56, goal: "maintain", activity: "sedentary", diet: "jain", allergies: [] }),
  ],
});
const LIGHT = DISHES.filter((d) => d.fastOnly).map((d) => d.name);

describe("AC-AI-29, 30 choices for a family that eats together", () => {
  it("every breakfast, lunch and dinner of the week has another dish to choose, and none is a milk or fruit plate", async () => {
    const plan = await makePlan(family());
    expect(plan.meals.filter((m) => LIGHT.includes(m.name))).toEqual([]);
    const short: string[] = [];
    for (const m of plan.meals) {
      const r = await swapOptions(plan, mealKey(m), { engine: new RuleBasedEngine(), ingredients, now: EARLY, hasConsent: () => true });
      if (!r.ok) throw new Error(r.error);
      if (r.options.length < 2) short.push(`day ${m.day} ${m.slot}: ${r.options.length}`);
      expect(r.options.filter((o) => LIGHT.includes(o.meal.name))).toEqual([]);
    }
    expect(short).toEqual([]);
  });

  it("AC-AI-30 a tall, active person with any diet and five common allergies still has two other dishes for every meal", async () => {
    const allergies = ["milk", "gluten", "peanut", "soy", "tree_nut"].map((allergen) => ({ allergen, severity: "severe" as const }));
    const diets: Diet[] = ["vegetarian", "eggetarian", "non_vegetarian", "vegan", "jain"];
    const short: string[] = [];
    for (const diet of diets) {
      const plan = await makePlan(household({ mealsWanted: ["breakfast", "lunch", "dinner"], members: [member({ diet, allergies, sex: "male", heightCm: 182, weightKg: 84, targetWeightKg: 84, goal: "maintain", activity: "active" })] }));
      for (const m of plan.meals) {
        const r = await swapOptions(plan, mealKey(m), { engine: new RuleBasedEngine(), ingredients, now: EARLY, hasConsent: () => true });
        if (!r.ok) throw new Error(r.error);
        if (r.options.length < 2) short.push(`${diet} day ${m.day} ${m.slot}: ${r.options.length}`);
      }
    }
    expect(short).toEqual([]);
  });
});
