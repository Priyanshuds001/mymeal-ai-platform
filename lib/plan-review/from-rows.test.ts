import { describe, expect, it } from "vitest";
import { paceOf as PACE_FROM_ROW } from "./from-rows";
import { sampleIngredients } from "../domain/sample-ingredients";
import { canConfirm } from "./confirm";
import { fromRows, type PlanRows } from "./from-rows";
import { mealIsStale, mealKey } from "./plan";

const ASHA = "11111111-1111-1111-1111-111111111111";
const ROHAN = "22222222-2222-2222-2222-222222222222";
const PLAN = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const M1 = "m1";
const M2 = "m2";

function rows(over: Partial<PlanRows> = {}): PlanRows {
  return {
    plan: {
      id: PLAN, household_id: "h1", start_date: "2026-12-21", status: "validated", medical_flag: false, last_change_at: null,
      confirmed_at: null, confirmed_by: null, open_unsafe_flags: 0, engine_version: "e1", prompt_version: "p1",
      defaults: { spice: "medium", oil: "low", weeklyBudgetInr: null, equipment: ["gas_stove"] },
      skipped_members: [], reasons: [], fasting: [{ memberId: ASHA, day: 1, type: "upvas_food" }],
    },
    meals: [
      { id: M1, recipe_id: "r1", slot_date: "2026-12-21", slot: "breakfast", status: "scheduled", skip_reason: null, checked_at: "2026-12-19T10:00:00.000Z", changed_after_confirm: false, engine_version: "e1", prompt_version: "p1" },
      { id: M2, recipe_id: "r2", slot_date: "2026-12-22", slot: "lunch", status: "skipped", skip_reason: "paused", checked_at: "2026-12-19T10:00:00.000Z", changed_after_confirm: false, engine_version: "e1", prompt_version: "p1" },
    ],
    recipes: [
      { id: "r1", name: "Poha", method: "Steam", prep_minutes: 20, oil_level: "low", spice: "mild", packed: false },
      { id: "r2", name: "Rice bowl", method: "Boil", prep_minutes: 25, oil_level: "regular", spice: "medium", packed: true },
    ],
    recipeLines: [
      { recipe_id: "r1", ingredient_id: "poha", grams: 60 },
      { recipe_id: "r2", ingredient_id: "rice_white", grams: 80 },
    ],
    eaters: [
      { meal_id: M1, profile_id: ASHA, portion: 1 },
      { meal_id: M1, profile_id: ROHAN, portion: 1.5 },
      { meal_id: M2, profile_id: ASHA, portion: 1 },
    ],
    profiles: [
      { id: ASHA, name: "Asha", sex: "female", birth_date: "1996-05-10", height_cm: 165, weight_kg: 65, target_weight_kg: 60, goal: "lose", pace_kg_per_week: 0.25, activity: "light", diet: "vegetarian", conditions: [], unmapped_conditions: [], pregnant: false, breastfeeding: false, health_changed_at: null },
      { id: ROHAN, name: "Rohan", sex: "male", birth_date: "1992-01-01", height_cm: 178, weight_kg: 80, target_weight_kg: null, goal: "healthy_growth", pace_kg_per_week: null, activity: "moderate", diet: "non_vegetarian", conditions: ["diabetes"], unmapped_conditions: [], pregnant: false, breastfeeding: false, health_changed_at: null },
    ],
    allergies: [
      { profile_id: ASHA, allergen: "peanut", severity: "severe", typed: false, confirmed: true },
      { profile_id: ASHA, allergen: "jackfruit", severity: "mild", typed: true, confirmed: false },
    ],
    reviews: [],
    consentGiven: [ASHA, ROHAN],
    ...over,
  };
}

const load = (r: PlanRows) => fromRows(r, sampleIngredients);

describe("rows to ReviewPlan (AC-PLN-39)", () => {
  it("builds meals with day, people, portions and the recipe", () => {
    const { plan } = load(rows());
    const m = plan.meals.find((x) => x.name === "Poha")!;
    expect(m.day).toBe(0);
    expect(m.slot).toBe("breakfast");
    expect(m.personIds.sort()).toEqual([ASHA, ROHAN]);
    expect(m.portions).toEqual({ [ASHA]: 1, [ROHAN]: 1.5 });
    expect(m.lines).toEqual([{ ingredientId: "poha", grams: 60 }]);
    expect(m.totalLines).toEqual([{ ingredientId: "poha", grams: 150 }]);
    expect(m.prepMinutes).toBe(20);
    expect(m.oilLevel).toBe("low");
    expect(m.spice).toBe("mild");
    expect(plan.meals.find((x) => x.name === "Rice bowl")!.day).toBe(1);
    expect(plan.meals.find((x) => x.name === "Rice bowl")!.packed).toBe(true);
  });

  it("recomputes nutrition from the ingredient lines, scaled by each person's portion (SAF-04)", () => {
    const { plan } = load(rows());
    const m = plan.meals.find((x) => x.name === "Poha")!;
    const one = m.nutritionPerPerson[ASHA].kcal;
    expect(one).toBeGreaterThan(0);
    expect(m.nutritionPerPerson[ROHAN].kcal).toBeCloseTo(one * 1.5, 6);
    expect(m.nutritionPerPerson[ASHA].source).toBe("verified");
  });

  it("an unknown ingredient is refused, not guessed", () => {
    const r = rows({ recipeLines: [{ recipe_id: "r1", ingredient_id: "mystery", grams: 10 }, { recipe_id: "r2", ingredient_id: "rice_white", grams: 80 }] });
    expect(() => load(r)).toThrow(/mystery/);
  });

  it("keeps skipped meals and the reason", () => {
    const { plan } = load(rows());
    expect(plan.meals.find((x) => x.name === "Rice bowl")!.skip).toEqual({ reason: "paused" });
    expect(plan.meals.find((x) => x.name === "Poha")!.skip).toBeUndefined();
  });

  it("maps people: age on the start date, goal, pace, typed allergies kept apart", () => {
    const { plan } = load(rows());
    const asha = plan.people.find((p) => p.id === ASHA)!;
    expect(asha.ageYears).toBe(30);
    expect(asha.goal).toBe("lose");
    expect(asha.paceKgPerWeek).toBe(0.25);
    expect(asha.allergies).toEqual([{ allergen: "peanut", severity: "severe" }]);
    expect(asha.unmappedAllergies).toEqual(["jackfruit"]);
    const rohan = plan.people.find((p) => p.id === ROHAN)!;
    expect(rohan.goal).toBe("maintain");
    expect(rohan.targetWeightKg).toBe(80);
    expect(rohan.paceKgPerWeek).toBe(0);
    expect(rohan.conditions).toEqual(["diabetes"]);
  });

  it("MYAI-057 reads a condition written in the customer's own words, for people saved before too", () => {
    const r = rows();
    r.profiles[0] = { ...r.profiles[0], conditions: [], unmapped_conditions: ["CKD stage 4"] };
    expect(load(r).plan.people.find((p) => p.id === ASHA)).toMatchObject({ conditions: ["kidney"], unmappedConditions: ["CKD stage 4"] });
  });

  it("a person who eats a meal but lacks required health fields is refused loudly", () => {
    const r = rows();
    r.profiles[0] = { ...r.profiles[0], height_cm: null };
    expect(() => load(r)).toThrow(/Asha|incomplete/);
  });

  it("a profile saved with an age in years and no birth date (what the phone asks for) is complete", () => {
    const r = rows();
    r.profiles[0] = { ...r.profiles[0], birth_date: null, age_years: 34 };
    expect(() => load(r)).not.toThrow();
  });

  it("a profile with neither a birth date nor an age is still refused", () => {
    const r = rows();
    r.profiles[0] = { ...r.profiles[0], birth_date: null, age_years: null };
    expect(() => load(r)).toThrow(/incomplete/);
  });

  it("carries the plan fields: status, flags, defaults, fasting, reasons", () => {
    const { plan } = load(rows({ plan: { ...rows().plan, medical_flag: true, status: "pending_dietitian_review", reasons: ["diabetes"], open_unsafe_flags: 2 } }));
    expect(plan.status).toBe("pending_dietitian_review");
    expect(plan.medicalFlag).toBe(true);
    expect(plan.reasons).toEqual(["diabetes"]);
    expect(plan.unsafeFlags).toHaveLength(2);
    expect(plan.defaults.equipment).toEqual(["gas_stove"]);
    expect(plan.fasting).toEqual([{ memberId: ASHA, day: 1, type: "upvas_food" }]);
  });

  it("a draft plan cannot be reviewed", () => {
    expect(() => load(rows({ plan: { ...rows().plan, status: "draft" } }))).toThrow(/draft/);
  });

  it("knows a week paused for the dietitian from one never confirmed", () => {
    const paused = rows({});
    paused.plan = { ...paused.plan, held_from: "in_progress" };
    expect(load(paused).plan.heldFrom).toBe("in_progress");
    expect(load(rows({})).plan.heldFrom).toBeNull();
  });

  it("maps reviews with the server's times", () => {
    const { plan } = load(rows({ reviews: [{ decision: "approved", created_at: "2026-12-19T11:00:00.000Z", reviewed_change_at: null }] }));
    expect(plan.reviews).toEqual([{ decision: "approved", at: "2026-12-19T11:00:00.000Z", reviewedChangeAt: null }]);
  });

  it("returns who has consent and the meal id behind each key", () => {
    const out = load(rows({ consentGiven: [ASHA] }));
    expect(out.hasConsent(ASHA)).toBe(true);
    expect(out.hasConsent(ROHAN)).toBe(false);
    const poha = out.plan.meals.find((x) => x.name === "Poha")!;
    expect(out.mealIds[mealKey(poha)]).toBe(M1);
  });

  it("health-change times and check times feed the same stale rule as the database (AC-PLN-39)", () => {
    const r = rows();
    r.profiles[0] = { ...r.profiles[0], health_changed_at: "2026-12-20T09:00:00.000Z" };
    const { plan, hasConsent } = load(r);
    const poha = plan.meals.find((x) => x.name === "Poha")!;
    expect(plan.healthChangedAt?.[ASHA]).toBe("2026-12-20T09:00:00.000Z");
    expect(poha.checked).toBe(true);
    expect(mealIsStale(plan, poha, hasConsent)).toBe(true);
    expect(canConfirm(plan, hasConsent).ok).toBe(false);
  });

  it("a meal never checked is not checked", () => {
    const r = rows();
    r.meals[0] = { ...r.meals[0], checked_at: null };
    const { plan } = load(r);
    expect(plan.meals.find((x) => x.name === "Poha")!.checked).toBe(false);
  });

  it("a clean, approved-free plan with consent can be confirmed", () => {
    const { plan, hasConsent } = load(rows());
    expect(canConfirm(plan, hasConsent)).toEqual({ ok: true, reasons: [] });
  });
});

describe("audit fixes: pace (AC-PLN-06)", () => {
  it("reads the pace the app saves, so a weight-loss target is not lost", () => {
    expect(PACE_FROM_ROW({ pace: "steady", pace_kg_per_week: null })).toBe(0.5);
    expect(PACE_FROM_ROW({ pace: null, pace_kg_per_week: 0.25 })).toBe(0.25);
  });
});

describe("AC-SF-03 an allergy in the household's dislikes", () => {
  it("is part of that person when a saved plan is read back", () => {
    const { plan } = load(rows({ preferences: [{ profile_id: ASHA, dislikes: ["sesame allergy"] }] }));
    expect(plan.people.find((x) => x.id === ASHA)?.allergies).toContainEqual({ allergen: "sesame", severity: "severe" });
  });
});
