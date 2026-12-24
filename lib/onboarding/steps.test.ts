import { describe, expect, it } from "vitest";
import { child, holder, household, TODAY } from "./fixtures";
import { canCreatePlan, firstIncompleteStep, validateStep1, validateStep2, validateStep3, validateStep4 } from "./steps";

const errs = (r: ReturnType<typeof validateStep1>) => (r.ok ? {} : r.errors);

describe("step 1, about you (AC-ONB-01, 02)", () => {
  it("accepts a complete adult", () => {
    expect(validateStep1(holder(), TODAY)).toEqual({ ok: true });
  });
  it("names each missing field", () => {
    const e = errs(validateStep1(holder({ sex: undefined, heightCm: undefined, weightKg: undefined, goal: undefined, birthDate: undefined }), TODAY));
    expect(Object.keys(e).sort()).toEqual(["age", "goal", "heightCm", "sex", "weightKg"]);
  });
  it("takes age in years when there is no date of birth", () => {
    expect(validateStep1(holder({ birthDate: undefined, ageYears: 34 }), TODAY)).toEqual({ ok: true });
  });
  it("refuses heights and weights outside the ranges, and accepts the edges", () => {
    expect(errs(validateStep1(holder({ heightCm: 49 }), TODAY))).toHaveProperty("heightCm");
    expect(errs(validateStep1(holder({ heightCm: 251 }), TODAY))).toHaveProperty("heightCm");
    expect(errs(validateStep1(holder({ weightKg: 9 }), TODAY))).toHaveProperty("weightKg");
    expect(errs(validateStep1(holder({ weightKg: 301 }), TODAY))).toHaveProperty("weightKg");
    expect(validateStep1(holder({ heightCm: 50, weightKg: 300 }), TODAY)).toEqual({ ok: true });
    expect(validateStep1(holder({ heightCm: 250, weightKg: 10 }), TODAY)).toEqual({ ok: true });
  });
  it("AC-ONB-37 a child under 2 may weigh from 2 kg; everyone else from 10 kg", () => {
    const at = (ageYears: number | undefined, weightKg: number) => errs(validateStep1(child({ birthDate: undefined, ageYears, weightKg }), TODAY)).weightKg;
    expect(at(1, 9)).toBeUndefined();
    expect(at(0, 2)).toBeUndefined();
    expect(at(0, 1.9)).toBe("Weight must be between 2 and 300 kg");
    expect(at(2, 9)).toBe("Weight must be between 10 and 300 kg");
    expect(at(2, 10)).toBeUndefined();
    expect(at(undefined, 9)).toBe("Weight must be between 10 and 300 kg");
  });
  it("needs a pace for lose and gain, not for maintain", () => {
    expect(errs(validateStep1(holder({ pace: undefined }), TODAY))).toHaveProperty("pace");
    expect(errs(validateStep1(holder({ goal: "gain", pace: undefined }), TODAY))).toHaveProperty("pace");
    expect(validateStep1(holder({ goal: "maintain", pace: undefined }), TODAY)).toEqual({ ok: true });
  });
  it("target weight is optional but must be in range when given", () => {
    expect(validateStep1(holder({ targetWeightKg: undefined }), TODAY)).toEqual({ ok: true });
    expect(errs(validateStep1(holder({ targetWeightKg: 5 }), TODAY))).toHaveProperty("targetWeightKg");
  });
  it("the account holder must be 18 or older (AC-ONB-16)", () => {
    expect(errs(validateStep1(holder({ birthDate: "2012-01-01" }), TODAY))).toHaveProperty("age");
  });
  it("a child may only have healthy growth (AC-ONB-17)", () => {
    expect(validateStep1(child(), TODAY)).toEqual({ ok: true });
    expect(errs(validateStep1(child({ goal: "lose", pace: "gentle" }), TODAY))).toHaveProperty("goal");
    expect(errs(validateStep1(child({ goal: "gain", pace: "gentle" }), TODAY))).toHaveProperty("goal");
  });
  it("an adult may not pick healthy growth", () => {
    expect(errs(validateStep1(holder({ goal: "healthy_growth" }), TODAY))).toHaveProperty("goal");
  });
});

describe("AC-ONB-37 a small child who has turned 2", () => {
  const saved = child({ birthDate: "2023-10-01", ageYears: undefined, weightKg: 9.5 });
  const weight = (over: object, before = saved) => errs(validateStep1({ ...saved, ...over }, TODAY, before)).weightKg;
  it("keeps a saved weight under 10 kg while neither it nor the date of birth changes", () => {
    expect(weight({})).toBeUndefined();
    expect(weight({ heightCm: 84 })).toBeUndefined();
    expect(weight({ weightKg: 9.4 })).toBe("Weight must be between 10 and 300 kg");
    expect(weight({ birthDate: "2020-10-01" })).toBe("Weight must be between 10 and 300 kg");
    expect(errs(validateStep1(saved, TODAY)).weightKg).toBe("Weight must be between 10 and 300 kg");
  });
  it("never keeps a weight outside every range", () => {
    expect(weight({ weightKg: 1 }, { ...saved, weightKg: 1 })).toBeDefined();
    expect(weight({ weightKg: 301 }, { ...saved, weightKg: 301 })).toBeDefined();
  });
});

describe("step 2, your day (AC-ONB-03)", () => {
  it("needs activity, a meal and a visit window", () => {
    expect(validateStep2(household([holder()]))).toEqual({ ok: true });
    expect(errs(validateStep2(household([holder({ activity: undefined })])))).toHaveProperty("activity");
    expect(errs(validateStep2(household([holder()], { mealsWanted: [] })))).toHaveProperty("mealsWanted");
    expect(errs(validateStep2(household([holder()], { visitWindows: [] })))).toHaveProperty("visitWindows");
  });
});

describe("step 3, food and health (AC-ONB-04, 08)", () => {
  it("needs diet, both health answers and consent", () => {
    expect(validateStep3(holder())).toEqual({ ok: true });
    expect(errs(validateStep3(holder({ diet: undefined })))).toHaveProperty("diet");
    expect(errs(validateStep3(holder({ allergiesDeclared: false })))).toHaveProperty("allergies");
    expect(errs(validateStep3(holder({ conditionsDeclared: false })))).toHaveProperty("conditions");
    expect(errs(validateStep3(holder({ consentGiven: false })))).toHaveProperty("consent");
  });
  it('"none" is an answer: declared with an empty list passes', () => {
    expect(validateStep3(holder({ allergies: [], conditions: [] }))).toEqual({ ok: true });
  });
});

describe("step 4, tastes and kitchen (AC-ONB-05)", () => {
  it("needs a cuisine; the rest is optional", () => {
    expect(validateStep4(household([holder()]))).toEqual({ ok: true });
    expect(errs(validateStep4(household([holder()], { cuisines: [] })))).toHaveProperty("cuisines");
  });
  it("a budget, when given, must be positive", () => {
    expect(errs(validateStep4(household([holder()], { weeklyBudgetInr: 0 })))).toHaveProperty("weeklyBudgetInr");
    expect(validateStep4(household([holder()], { weeklyBudgetInr: 3000 }))).toEqual({ ok: true });
  });
});

describe("progress (AC-ONB-06, 07)", () => {
  it("opens the first incomplete step", () => {
    expect(firstIncompleteStep(household([holder({ heightCm: undefined })]), TODAY)).toBe(1);
    expect(firstIncompleteStep(household([holder()], { visitWindows: [] }), TODAY)).toBe(2);
    expect(firstIncompleteStep(household([holder({ diet: undefined })]), TODAY)).toBe(3);
    expect(firstIncompleteStep(household([holder()], { cuisines: [] }), TODAY)).toBe(4);
    expect(firstIncompleteStep(household([holder()]), TODAY)).toBeNull();
  });
  it("a household with no account holder starts at step 1", () => {
    expect(firstIncompleteStep(household([child()]), TODAY)).toBe(1);
  });
  it("create my plan needs all four steps for the holder, but not for other members", () => {
    expect(canCreatePlan(household([holder()]), TODAY)).toBe(true);
    expect(canCreatePlan(household([holder(), child({ heightCm: undefined })]), TODAY)).toBe(true);
    expect(canCreatePlan(household([holder({ consentGiven: false })]), TODAY)).toBe(false);
  });
});
