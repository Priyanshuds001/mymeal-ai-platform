import { describe, expect, it } from "vitest";
import { calculateTargets } from "./targets";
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
