// AC-AI-31 to 33: the week suits the people who eat it.
import { describe, expect, it } from "vitest";
import { sampleIngredients as db } from "../../domain/sample-ingredients";
import { poorChoice, proteinFamilies } from "../../domain/suits";
import { calculateTargets } from "../../domain/targets";
import { household, member, START } from "../fixtures";
import { generatePlan } from "../generate-plan";
import { toPerson } from "../inputs";
import { memoryPorts } from "../test-helpers";
import type { MemberDraft } from "../types";
import { DISHES } from "./dishes";
import { RuleBasedEngine } from "./engine";

async function week(...members: MemberDraft[]) {
  const r = await generatePlan(household({ members }), new RuleBasedEngine(), memoryPorts(), { ingredients: db, startDate: START });
  if (!("plan" in r) || r.status === "rejected") throw new Error(r.status);
  return r.plan.meals;
}
const man = { sex: "male" as const, ageYears: 45, heightCm: 172, weightKg: 78 };
type Meals = Awaited<ReturnType<typeof week>>;
const poor = (meals: Meals, m: MemberDraft) => meals.filter((x) => x.personIds.includes(m.id) && poorChoice(toPerson(m), x.lines, db).length > 0).map((x) => x.name);

describe("AC-AI-31 a varied day", () => {
  it.each([["vegetarian", {}], ["vegan", { diet: "vegan" as const }], ["an active man", { ...man, activity: "active" as const, goal: "maintain" as const }], ["a teenager", { ...man, ageYears: 15, weightKg: 55, goal: "maintain" as const }]])("serves soya at one meal a day at most: %s", async (_, over) => {
    const meals = await week(member(over));
    for (let day = 0; day < 7; day++) {
      const today = meals.filter((m) => m.day === day);
      expect(today.filter((m) => proteinFamilies(m.lines.map((l) => l.ingredientId)).includes("soya")).length, `day ${day}`).toBeLessThanOrEqual(1);
      const grams = today.reduce((s, m) => s + m.lines.filter((l) => l.ingredientId === "soy_chunks").reduce((g, l) => g + l.grams * m.portions.asha, 0), 0);
      expect(grams, `day ${day}`).toBeLessThanOrEqual(70.01);
    }
  });
  it("knows what was eaten at the other meals when only one meal is asked for", async () => {
    const eater = toPerson(member());
    const ask = async (sameDayIngredients?: string[]) => ((await new RuleBasedEngine().generatePlan({ householdId: "h", startDate: START, defaults: { spice: "medium", oil: "low", weeklyBudgetInr: null, equipment: [] },
      slots: [{ day: 0, slot: "lunch", eaters: [eater], packed: false, avoidDishNames: [], preferHighProtein: true, sameDayIngredients }] })) as { meals: { lines: { ingredientId: string }[] }[] }).meals[0];
    expect(proteinFamilies((await ask()).lines.map((l) => l.ingredientId))).toContain("soya");
    expect(proteinFamilies((await ask(["tofu", "onion"])).lines.map((l) => l.ingredientId))).not.toContain("soya");
  });
  it("has fruit on at least two days", async () => {
    expect((await week(member())).filter((m) => m.lines.some((l) => db[l.ingredientId].fruit)).length).toBeGreaterThanOrEqual(2);
  });
});

describe("AC-AI-32 dishes that suit the person", () => {
  it.each([["diabetes", "vegetarian"], ["diabetes", "vegan"], ["pcos", "vegetarian"], ["cholesterol", "non_vegetarian"], ["kidney", "vegetarian"]] as const)("for %s, %s", async (condition, diet) => {
    const m = member({ ...man, diet, conditions: [condition] });
    expect(poor(await week(m), m)).toEqual([]);
  });
  it("keeps protein near the kidney target", async () => {
    const m = member({ ...man, goal: "maintain", conditions: ["kidney"] });
    const protein = (await week(m)).reduce((s, x) => s + x.nutritionPerPerson.asha.proteinG, 0) / 7;
    expect(protein).toBeLessThanOrEqual(calculateTargets(toPerson(m)).proteinG * 1.15);
  });
  it("gives a pregnant woman no papaya and a small child no nuts, at the family table too", async () => {
    const mother = member({ pregnant: true, goal: "maintain" });
    const child = member({ id: "kid", name: "Kid", isAccountHolder: false, ageYears: 4, heightCm: 102, weightKg: 16, targetWeightKg: 16, goal: "maintain" });
    const meals = await week(mother, child);
    expect(poor(meals, mother)).toEqual([]);
    expect(poor(meals, child)).toEqual([]);
  });
  it("is only a preference: someone with every condition and few foods still gets a full week", async () => {
    const m = member({ ...man, diet: "vegan", conditions: ["diabetes", "cholesterol", "kidney"], allergies: ["gluten", "peanut", "soy", "tree_nut"].map((allergen) => ({ allergen, severity: "severe" as const })) });
    expect(await week(m)).toHaveLength(28);
  });
});

it("AC-AI-33 cooks sprouts before they are served", () => {
  for (const d of DISHES.filter((x) => /sprout/i.test(`${x.name} ${x.method}`))) expect(d.method, d.name).toMatch(/steam|boil|cook/i);
});
