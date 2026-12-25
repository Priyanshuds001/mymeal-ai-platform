import { describe, expect, it } from "vitest";
import { sampleIngredients as db } from "../../domain/sample-ingredients";
import { validateMeal } from "../../domain/safety";
import { member } from "../fixtures";
import { toPerson } from "../inputs";
import { parsePlanOutput, parseRecipeOutput, parseSubstitutionOutput } from "../schemas";
import type { MealSlot, PlanRequest, Person, SlotRequest } from "../types";
import { suggestDishes } from "../../cook/dish-check";
import { DISHES } from "./dishes";
import { RuleBasedEngine } from "./engine";

const SLOTS: MealSlot[] = ["breakfast", "lunch", "dinner", "snack"];
const asha = () => toPerson(member());

function week(eaters: Person[], extra: Partial<SlotRequest> = {}): PlanRequest {
  const slots: SlotRequest[] = [];
  for (let day = 0; day < 7; day++)
    for (const slot of SLOTS) slots.push({ day, slot, eaters, packed: false, avoidDishNames: [], preferHighProtein: false, ...extra });
  return { householdId: "h1", startDate: "2026-12-21", defaults: { spice: "medium", oil: "low", weeklyBudgetInr: null, equipment: [] }, slots };
}

const allows = (lines: { ingredientId: string }[], over: Partial<Person>) =>
  validateMeal({ lines: lines.map((l) => ({ ...l, grams: 1 })), eaters: [{ ...asha(), ...over }], ingredients: db }).ok;

describe("MYAI-022 disliked foods", () => {
  const plan = async (dislikes: string[]) => {
    const out = parsePlanOutput(await new RuleBasedEngine().generatePlan(week([asha()], { dislikes })));
    if (!out.ok) throw new Error("bad plan");
    return out.plan.meals;
  };
  const has = (m: { lines: { ingredientId: string }[] }, id: string) => m.lines.some((l) => l.ingredientId === id);

  it("chooses other dishes, by ingredient, by its Hindi name and by the dish's own name", async () => {
    const normal = await plan([]);
    expect(normal.some((m) => has(m, "paneer"))).toBe(true);
    const without = await plan(["Paneer", "Curd / dahi", "besan"]);
    expect(without.filter((m) => has(m, "paneer"))).toEqual([]);
    expect(without).toHaveLength(28);
  });

  it("a dislike never leaves a meal without a dish", async () => {
    expect(await plan(["dal", "rice", "wheat", "milk", "onion", "poha", "oats", "potato", "tomato"])).toHaveLength(28);
  });
});

describe("dish library (AC-AI-25)", () => {
  it("has at least 9 dishes for every slot, built only from known ingredients", () => {
    for (const slot of SLOTS) expect(DISHES.filter((d) => d.slot === slot).length).toBeGreaterThanOrEqual(9);
    expect(DISHES.length).toBeGreaterThanOrEqual(36);
    for (const d of DISHES) for (const l of d.lines) expect(db[l.ingredientId], `${d.name}: ${l.ingredientId}`).toBeDefined();
  });

  it("has unique names, and a method, prep time and positive quantities for each dish", () => {
    expect(new Set(DISHES.map((d) => d.name)).size).toBe(DISHES.length);
    for (const d of DISHES) {
      expect(d.method.length).toBeGreaterThan(10);
      expect(d.prepMinutes).toBeGreaterThan(0);
      for (const l of d.lines) expect(l.grams).toBeGreaterThan(0);
    }
  });

  it("has at least 3 fasting-allowed dishes in every slot", () => {
    for (const slot of SLOTS) {
      const ok = DISHES.filter((d) => d.slot === slot && (allows(d.lines, { fastingToday: "upvas_food" }) || allows(d.lines, { fastingToday: "fruits_milk" })));
      expect(ok.length, slot).toBeGreaterThanOrEqual(3);
    }
    for (const slot of SLOTS) expect(DISHES.filter((d) => d.slot === slot && allows(d.lines, { fastingToday: "fruits_milk" })).length, slot).toBeGreaterThanOrEqual(2);
  });

  it("has vegetarian and non-vegetarian dishes", () => {
    expect(DISHES.filter((d) => allows(d.lines, { diet: "vegetarian" })).length).toBeGreaterThan(20);
    expect(DISHES.filter((d) => !allows(d.lines, { diet: "vegetarian" })).length).toBeGreaterThanOrEqual(4);
  });

  it("AC-AI-29 serves a milk or fruit plate as lunch or dinner only when someone is fasting", async () => {
    const light = DISHES.filter((d) => d.fastOnly).map((d) => d.name);
    // every lunch and dinner of only milk, fruit and nuts is marked, so a new one cannot slip in
    const bowl = (d: (typeof DISHES)[number]) => d.lines.every((l) => db[l.ingredientId].fruit || db[l.ingredientId].allergens?.some((a) => a === "milk" || a === "tree_nut" || a === "peanut"));
    expect(DISHES.filter((d) => (d.slot === "lunch" || d.slot === "dinner") && bowl(d)).map((d) => d.name)).toEqual(light);
    const every = async (slot: MealSlot, p: Person) => {
      const names: string[] = [];
      for (;;) {
        const r = parsePlanOutput(await new RuleBasedEngine().generatePlan({ ...week([p]), slots: [{ day: 0, slot, eaters: [p], packed: false, avoidDishNames: [...names], preferHighProtein: false }] }));
        if (!r.ok) throw new Error(r.error);
        if (!r.plan.meals.length) return names;
        names.push(r.plan.meals[0].name);
      }
    };
    expect([...(await every("lunch", asha())), ...(await every("dinner", asha()))].filter((n) => light.includes(n))).toEqual([]);
    const upvas = { ...asha(), fastingToday: "upvas_food" as const };
    expect([...(await every("lunch", upvas)), ...(await every("dinner", upvas))]).toEqual(expect.arrayContaining(light));
    expect((await every("lunch", { ...asha(), fastingToday: "fruits_milk" })).sort()).toEqual(["Fruit and paneer plate", "Papaya milk bowl"]);
    // no nuts on a fruit and milk fast
    expect((await every("dinner", { ...asha(), fastingToday: "fruits_milk" })).sort()).toEqual(["Banana and milk supper", "Curd and pomegranate bowl"]);
    // the ideas a cook sees follow the same rule
    const e = { id: "a", name: "Asha", diet: "vegetarian" as const, allergies: [], unmappedAllergies: [] };
    const ideas = (over: object) => Array.from({ length: 20 }, (_, turn) => [...suggestDishes("lunch", [{ ...e, ...over }], { turn }), ...suggestDishes("dinner", [{ ...e, ...over }], { turn })]).flat();
    expect(ideas({}).filter((n) => light.includes(n))).toEqual([]);
    expect(ideas({ fastingToday: "fruits_milk" }).some((n) => light.includes(n))).toBe(true);
  });

  it("AC-AI-30 has seven filling breakfasts free of the common allergens that a Jain can eat", () => {
    const kcal = (d: (typeof DISHES)[number]) => d.lines.reduce((sum, l) => sum + (db[l.ingredientId].kcalPer100g * l.grams) / 100, 0);
    const allergies = ["milk", "gluten", "peanut", "soy", "tree_nut", "sesame", "mustard"].map((allergen) => ({ allergen, severity: "severe" as const }));
    const ok = DISHES.filter((d) => d.slot === "breakfast" && kcal(d) >= 320 && allows(d.lines, { diet: "jain", allergies }) && allows(d.lines, { diet: "vegan" }));
    expect(ok.length).toBeGreaterThanOrEqual(7);
  });

  it("has at least five dishes that pack well", () => {
    expect(DISHES.filter((d) => d.packable && d.slot === "lunch").length).toBeGreaterThanOrEqual(5);
  });
});

describe("rule-based engine", () => {
  const engine = new RuleBasedEngine();

  it("AC-AI-26 gives the same plan for the same request, and a different one for a different seed", async () => {
    const req = week([asha()]);
    expect(await engine.generatePlan(req)).toEqual(await new RuleBasedEngine().generatePlan(req));
    expect(await new RuleBasedEngine({ seed: 3 }).generatePlan(req)).not.toEqual(await engine.generatePlan(req));
  });

  it("returns output that passes the engine schema, with its versions", async () => {
    const r = parsePlanOutput(await engine.generatePlan(week([asha()])));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.plan.engineVersion).toBe(engine.engineVersion);
      expect(r.plan.meals).toHaveLength(28);
    }
  });

  it("AC-AI-27 declares every ingredient it can use, so an allergic person is never given an undeclared one", () => {
    for (const ing of Object.values(db)) expect(ing.allergens, ing.id).not.toBeNull();
  });

  it("AC-AI-27 never plans a dish containing a declared allergen", async () => {
    const eater = { ...asha(), allergies: [{ allergen: "gluten", severity: "severe" as const }, { allergen: "peanut", severity: "severe" as const }] };
    const r = parsePlanOutput(await engine.generatePlan(week([eater])));
    if (!r.ok) throw new Error(r.error);
    expect(r.plan.meals.length).toBeGreaterThan(0);
    for (const m of r.plan.meals) expect(validateMeal({ lines: m.lines, eaters: [eater], ingredients: db }).ok).toBe(true);
  });

  it("returns nothing for a slot it cannot fill safely instead of an unsafe dish", async () => {
    // an allergy nobody has matched to an ingredient yet leaves no dish that is known to be safe
    const eater = { ...asha(), unmappedAllergies: ["something unmatched"] };
    const r = parsePlanOutput(await engine.generatePlan(week([eater])));
    if (!r.ok) throw new Error(r.error);
    for (const m of r.plan.meals) expect(validateMeal({ lines: m.lines, eaters: [eater], ingredients: db }).ok).toBe(true);
    expect(r.plan.meals.length).toBeLessThan(28);
  });

  it("honours avoidDishNames", async () => {
    const first = parsePlanOutput(await engine.generatePlan({ ...week([asha()]), slots: week([asha()]).slots.slice(0, 1) }));
    if (!first.ok) throw new Error(first.error);
    const name = first.plan.meals[0].name;
    const again = parsePlanOutput(await engine.generatePlan({ ...week([asha()]), slots: week([asha()], { avoidDishNames: [name] }).slots.slice(0, 1) }));
    if (!again.ok) throw new Error(again.error);
    expect(again.plan.meals[0].name).not.toBe(name);
  });

  it("only plans a packable dish for a packed slot", async () => {
    const slots = week([asha()], { packed: true }).slots.filter((s) => s.slot === "lunch");
    const r = parsePlanOutput(await engine.generatePlan({ ...week([asha()]), slots }));
    if (!r.ok) throw new Error(r.error);
    expect(r.plan.meals.length).toBe(7);
    for (const m of r.plan.meals) {
      expect(m.packed).toBe(true);
      expect(DISHES.find((d) => d.name === m.name)?.packable).toBe(true);
    }
  });

  it("prefers higher-protein dishes when asked", async () => {
    const protein = (name: string) => {
      const d = DISHES.find((x) => x.name === name)!;
      return d.lines.reduce((s, l) => s + (db[l.ingredientId].proteinPer100g * l.grams) / 100, 0) / d.lines.reduce((s, l) => s + (db[l.ingredientId].kcalPer100g * l.grams) / 100, 0);
    };
    const one = (boost: boolean) => ({ ...week([asha()]), slots: week([asha()], { preferHighProtein: boost }).slots.filter((s) => s.day === 0 && s.slot === "dinner") });
    const a = parsePlanOutput(await engine.generatePlan(one(false)));
    const b = parsePlanOutput(await engine.generatePlan(one(true)));
    if (!a.ok || !b.ok) throw new Error("parse");
    expect(protein(b.plan.meals[0].name)).toBeGreaterThanOrEqual(protein(a.plan.meals[0].name));
  });
});

describe("recipe and substitution", () => {
  const engine = new RuleBasedEngine();

  it("generateRecipe returns a schema-valid recipe scaled to the servings", async () => {
    const dish = DISHES[0];
    const r = parseRecipeOutput(await engine.generateRecipe({ dishName: dish.name, servings: 3 }));
    if (!r.ok) throw new Error(r.error);
    expect(r.recipe.name).toBe(dish.name);
    r.recipe.lines.forEach((l, i) => expect(l.grams).toBeCloseTo(dish.lines[i].grams * 3, 5));
  });

  it("generateRecipe says so for an unknown dish", async () => {
    await expect(engine.generateRecipe({ dishName: "Moon cheese", servings: 1 })).rejects.toThrow(/unknown dish/i);
  });

  it("suggestSubstitution offers an ingredient that is safe for every eater", async () => {
    const eater = { ...asha(), allergies: [{ allergen: "gluten", severity: "severe" as const }] };
    const r = parseSubstitutionOutput(await engine.suggestSubstitution({ ingredientId: "wheat_flour", eaters: [eater] }));
    if (!r.ok) throw new Error(r.error);
    expect(r.substitution.ingredientId).not.toBe("wheat_flour");
    expect(validateMeal({ lines: [{ ingredientId: r.substitution.ingredientId!, grams: 50 }], eaters: [eater], ingredients: db }).ok).toBe(true);
  });

  it("suggestSubstitution returns none when nothing is safe", async () => {
    const eater = { ...asha(), allergies: ["milk", "soy"].map((allergen) => ({ allergen, severity: "severe" as const })) };
    const r = parseSubstitutionOutput(await engine.suggestSubstitution({ ingredientId: "paneer", eaters: [eater] }));
    if (!r.ok) throw new Error(r.error);
    expect(r.substitution.ingredientId).toBeNull();
  });
});
