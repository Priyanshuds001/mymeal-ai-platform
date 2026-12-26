import { afterEach, describe, expect, it } from "vitest";
import { calculateTargets, isMedicallyFlagged, planLimits, setPlanLimits } from "./targets";
import { requiresDietitianReview } from "./safety";
import type { Person } from "./types";
import { basePerson } from "./fixtures";

describe("calculateTargets (FR-AI-01)", () => {
  it("computes BMR with Mifflin-St Jeor and applies the activity factor", () => {
    // male 30y 175cm 75kg: BMR = 10*75 + 6.25*175 - 5*30 + 5 = 1698.75
    const t = calculateTargets({ ...basePerson, sex: "male", heightCm: 175, weightKg: 75, goal: "maintain", activity: "moderate" });
    expect(Math.round(t.kcal)).toBe(Math.round(1698.75 * 1.55));
  });

  it("applies a deficit for weight loss: 7700 kcal per kg", () => {
    const maintain = calculateTargets({ ...basePerson, goal: "maintain" });
    const lose = calculateTargets({ ...basePerson, goal: "lose", paceKgPerWeek: 0.5 });
    expect(maintain.kcal - lose.kcal).toBeCloseTo((0.5 * 7700) / 7, 0);
  });

  it("never goes below the configured calorie floor", () => {
    const t = calculateTargets({ ...basePerson, sex: "female", weightKg: 45, heightCm: 150, goal: "lose", paceKgPerWeek: 1 });
    expect(t.kcal).toBeGreaterThanOrEqual(1200);
    expect(t.flooredAtMinimum).toBe(true);
  });

  it("gives macros that add up to the calorie target", () => {
    const t = calculateTargets(basePerson);
    expect(t.proteinG * 4 + t.carbsG * 4 + t.fatG * 9).toBeCloseTo(t.kcal, -1);
  });

  it("sets the medical flag for a declared condition", () => {
    expect(calculateTargets({ ...basePerson, conditions: ["diabetes"] }).medicalFlag).toBe(true);
    expect(calculateTargets(basePerson).medicalFlag).toBe(false);
  });

  it("sends a typed condition to dietitian review (SAF-12)", () => {
    expect(calculateTargets({ ...basePerson, unmappedConditions: ["something odd"] }).medicalFlag).toBe(true);
  });

  it("flags pregnancy, breastfeeding, children and fast weight change for a dietitian", () => {
    expect(calculateTargets({ ...basePerson, pregnant: true }).medicalFlag).toBe(true);
    expect(calculateTargets({ ...basePerson, breastfeeding: true }).medicalFlag).toBe(true);
    expect(calculateTargets({ ...basePerson, ageYears: 12 }).medicalFlag).toBe(true);
    expect(calculateTargets({ ...basePerson, goal: "lose", paceKgPerWeek: 1 }).medicalFlag).toBe(true);
  });
});

describe("AC-ADX-16 limits set by the admin", () => {
  afterEach(() => setPlanLimits(undefined));
  const small: Person = { id: "a", name: "A", ageYears: 30, sex: "female", heightCm: 150, weightKg: 45, targetWeightKg: 42, goal: "lose", paceKgPerWeek: 0.5, activity: "sedentary", diet: "vegetarian", allergies: [], unmappedAllergies: [], conditions: [], unmappedConditions: [], medicines: [], pregnant: false, breastfeeding: false };

  it("raises the calorie floor and never lowers it", () => {
    setPlanLimits({ minKcalFemale: 1400 });
    expect(calculateTargets(small).kcal).toBe(1400);
    setPlanLimits({ minKcalFemale: 900, minKcalMale: 100 });
    expect(planLimits()).toMatchObject({ minKcalFemale: 1200, minKcalMale: 1500 });
  });
  it("caps the pace and still flags the pace that was asked for", () => {
    const fast = { ...small, weightKg: 90, heightCm: 170, paceKgPerWeek: 0.75 };
    const before = calculateTargets(fast).kcal;
    setPlanLimits({ maxPace: 0.25 });
    expect(calculateTargets(fast).kcal).toBeGreaterThan(before);
    expect(isMedicallyFlagged(fast)).toBe(true);
    setPlanLimits({ maxPace: 2, reviewAbove: 3 });
    expect(planLimits()).toMatchObject({ maxPace: 0.75, reviewAbove: 0.5 });
  });
  it("sends a slower pace to review when the threshold is lowered", () => {
    expect(isMedicallyFlagged(small)).toBe(false);
    setPlanLimits({ reviewAbove: 0.25 });
    expect(isMedicallyFlagged(small)).toBe(true);
  });
  it("uses the built-in values when the saved ones cannot be read", () => {
    setPlanLimits({ minKcalFemale: 1600 });
    setPlanLimits(null);
    expect(planLimits()).toEqual({ minKcalFemale: 1200, minKcalMale: 1500, maxPace: 0.75, reviewAbove: 0.5 });
    setPlanLimits({ minKcalFemale: "x" as unknown as number });
    expect(planLimits().minKcalFemale).toBe(1200);
  });
});

describe("an underweight adult asking to lose weight", () => {
  const thin = { ...basePerson, sex: "female" as const, heightCm: 170, weightKg: 50, goal: "lose" as const, paceKgPerWeek: 0.5 }; // BMI 17.3

  it("gets no calorie cut and is checked by a dietitian", () => {
    const t = calculateTargets(thin);
    expect(t.kcal).toBe(calculateTargets({ ...thin, goal: "maintain" }).kcal);
    expect(t.medicalFlag).toBe(true);
  });

  it("does not change anyone at BMI 18.5 or above", () => {
    expect(isMedicallyFlagged({ ...thin, weightKg: 54, targetWeightKg: 54 })).toBe(false); // BMI 18.7
  });

  it("MYAI-058 is checked by a dietitian whatever the goal, and the reason says why", () => {
    for (const goal of ["lose", "maintain", "gain"] as const) expect(requiresDietitianReview([{ ...thin, goal, paceKgPerWeek: 0.25 }])).toEqual({ required: true, reasons: ["underweight"] });
    expect(calculateTargets({ ...thin, goal: "gain" }).kcal).toBeGreaterThan(calculateTargets({ ...thin, goal: "maintain" }).kcal);
  });
});

describe("MYAI-059 a target weight below the healthy range", () => {
  const p = { ...basePerson, sex: "female" as const, heightCm: 170, weightKg: 60, goal: "lose" as const, paceKgPerWeek: 0.25, targetWeightKg: 45 }; // target BMI 15.6

  it("goes to a dietitian, with the reason", () => {
    expect(requiresDietitianReview([p])).toEqual({ required: true, reasons: ["target weight below the healthy range"] });
    expect(calculateTargets(p).medicalFlag).toBe(true);
  });
  it("does not stop a healthy target, or an old target the person is not working towards", () => {
    expect(requiresDietitianReview([{ ...p, targetWeightKg: 55 }]).required).toBe(false); // BMI 19
    expect(requiresDietitianReview([{ ...p, goal: "maintain" }]).required).toBe(false);
  });
});

describe("AC-TGT-06 the calorie minimum for a child", () => {
  afterEach(() => setPlanLimits(undefined));
  const child = (ageYears: number, sex: Person["sex"], heightCm: number, weightKg: number) =>
    calculateTargets({ ...basePerson, ageYears, sex, heightCm, weightKg, goal: "maintain", paceKgPerWeek: 0, activity: "light" });

  it("is the child's own, not the adult 1200 or 1500", () => {
    expect(child(3, "female", 95, 14)).toMatchObject({ kcal: 1000, flooredAtMinimum: true, medicalFlag: true });
    expect(child(3, "male", 95, 14).kcal).toBe(1200);
    expect(child(8, "female", 127, 25).kcal).toBe(1400);
    expect(child(17, "male", 170, 58).kcal).toBe(2400);
  });
  it("covers every age under 18 and never falls as a child grows", () => {
    for (const sex of ["female", "male", "other", "undisclosed"] as const) {
      const byAge = Array.from({ length: 18 }, (_, age) => child(age, sex, 50, 3).kcal);
      expect(byAge.every((k) => k >= 1000)).toBe(true);
      expect(byAge).toEqual([...byAge].sort((a, b) => a - b));
    }
  });
  it("takes the higher figure when the sex is not known", () => expect(child(3, "undisclosed", 95, 14).kcal).toBe(1200));
  it("leaves a child who needs more than the minimum alone", () => {
    const t = child(12, "female", 155, 60);
    expect(t.kcal).toBeGreaterThan(1600);
    expect(t.flooredAtMinimum).toBe(false);
  });
  it("stops at 18, and the admin's adult limits do not reach a child", () => {
    setPlanLimits({ minKcalFemale: 2000, minKcalMale: 2500 });
    expect(child(3, "female", 95, 14).kcal).toBe(1000);
    expect(child(18, "female", 150, 40).kcal).toBe(2000);
  });
});

describe("a child or teenager asking to lose weight", () => {
  const teen = { ...basePerson, ageYears: 14, heightCm: 160, weightKg: 70, goal: "lose" as const, paceKgPerWeek: 0.5 };

  it("gets no automatic calorie cut and is checked by a dietitian", () => {
    const t = calculateTargets(teen);
    expect(t.kcal).toBe(calculateTargets({ ...teen, goal: "maintain" }).kcal);
    expect(t.medicalFlag).toBe(true);
  });
});

describe("no calorie cut in pregnancy or breastfeeding (AC-SF2-01)", () => {
  it.each(["pregnant", "breastfeeding"] as const)("ignores a weight-loss goal when %s", (flag) => {
    const p = { ...basePerson, [flag]: true };
    expect(calculateTargets({ ...p, goal: "lose", paceKgPerWeek: 0.5 }).kcal).toBe(calculateTargets({ ...p, goal: "maintain" }).kcal);
  });
});

describe("kidney conditions and portions", () => {
  it("gives a kidney condition no raised protein target", () => {
    const p = { ...basePerson, weightKg: 80, activity: "active" as const };
    expect(calculateTargets({ ...p, conditions: ["kidney"] }).proteinG).toBeCloseTo(64);
    expect(calculateTargets(p).proteinG).toBeCloseTo(128);
  });
});
