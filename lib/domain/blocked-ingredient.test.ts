import { toHouseholdDraft } from "../onboarding/to-household-draft";
// Spec 021 AC-ALG-05, 08, 10.
import { describe, expect, it } from "vitest";
import { household, member, START } from "../ai/fixtures";
import { generatePlan } from "../ai/generate-plan";
import { buildModelRequest } from "../ai/model/request";
import { toPerson } from "../ai/inputs";
import { RuleBasedEngine } from "../ai/rule-based/engine";
import { memoryPorts } from "../ai/test-helpers";
import { customerSafetyWords } from "./medicines";
import { validateMeal } from "./safety";
import { sampleIngredients as db } from "./sample-ingredients";

const blocked = { allergen: "ingredient:onion", severity: "severe" as const };
const eater = () => toPerson(member({ allergies: [blocked] }));

describe("a matched ingredient", () => {
  it("is blocked like an allergen, and only for that person", () => {
    const lines = [{ ingredientId: "onion", grams: 20 }];
    const r = validateMeal({ lines, eaters: [eater()], ingredients: db });
    expect(r.violations).toMatchObject([{ rule: "SAF-01", ingredientId: "onion", detail: "Contains onion" }]);
    expect(validateMeal({ lines, eaters: [toPerson(member())], ingredients: db }).violations).toEqual([]);
  });

  it("never appears in a plan", async () => {
    const r = await generatePlan(household({ members: [member({ allergies: [{ allergen: "ingredient:poha", severity: "severe" }] })] }), new RuleBasedEngine(), memoryPorts(), { ingredients: db, startDate: START });
    expect(r.status).toBe("validated");
    const meals = "plan" in r ? r.plan.meals : [];
    expect(meals.length).toBeGreaterThan(0);
    expect(meals.flatMap((m) => m.lines.map((l) => l.ingredientId))).not.toContain("poha");
  });

  it("goes to the model as an ingredient to avoid, not as an allergen", () => {
    const req = buildModelRequest({ householdId: "h", startDate: START, defaults: { spice: "medium", oil: "low", weeklyBudgetInr: null, equipment: [] },
      slots: [{ day: 0, slot: "lunch", eaters: [eater()], packed: false, avoidDishNames: [], preferHighProtein: false }] }, db, []);
    expect(req.payload.people[0].avoidIngredients).toEqual(["onion"]);
    expect(req.payload.people[0].allergies).toEqual([]);
    expect(req.system).toContain("avoidIngredients");
  });

  it("is named in plain words to the customer", () => {
    expect(customerSafetyWords([{ allergies: [{ allergen: "ingredient:wheat_flour" }] }]).checked).toBe("No wheat flour in any dish.");
  });
});

describe("a matched ingredient in the customer's answers", () => {
  it("is kept apart from the picks, shown in the customer's words and still planned around", () => {
    const m = toHouseholdDraft({ id: "h", mealsWanted: ["lunch"], cuisines: [], members: [{ id: "a", name: "A", isAccountHolder: true, relation: "self", consentGiven: true,
      allergies: [{ allergen: "peanut", severity: "moderate" }], blocked: [{ allergen: "ingredient:brinjal", severity: "severe", words: "baingan" }] }] } as never, "2026-12-22", "2026-12-24");
    expect(m.members[0].allergies).toEqual([{ allergen: "peanut", severity: "moderate" }, { allergen: "ingredient:brinjal", severity: "severe" }]);
  });
});
