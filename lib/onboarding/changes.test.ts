import { describe, expect, it } from "vitest";
import { affectsTargets, changeEffect, changedFields } from "./changes";
import { holder } from "./fixtures";

describe("which edits apply at once (AC-ONB-26)", () => {
  it("allergies, conditions, medicines, pregnancy, breastfeeding and consent apply to upcoming meals now", () => {
    for (const f of ["allergies", "typedAllergies", "conditions", "typedConditions", "medicines", "pregnant", "breastfeeding", "consentGiven"] as const) {
      expect(changeEffect(f)).toBe("now");
    }
  });
  it("everything else applies from the next plan", () => {
    for (const f of ["weightKg", "heightCm", "goal", "pace", "activity", "diet", "name"] as const) expect(changeEffect(f)).toBe("next_plan");
  });
});

describe("which edits change the targets (AC-ONB-20)", () => {
  it("body, goal, pace, activity and pregnancy do; diet and name do not", () => {
    for (const f of ["sex", "birthDate", "ageYears", "heightCm", "weightKg", "targetWeightKg", "goal", "pace", "activity", "pregnant", "breastfeeding", "conditions"] as const) {
      expect(affectsTargets(f)).toBe(true);
    }
    for (const f of ["diet", "name", "allergies"] as const) expect(affectsTargets(f)).toBe(false);
  });
});

describe("what changed between two versions of a person (AC-ONB-27)", () => {
  it("lists only the fields that differ, by name, with no values", () => {
    const before = holder();
    const after = holder({ weightKg: 66, allergies: [{ allergen: "milk", severity: "mild" }], name: "Asha V" });
    const diff = changedFields(before, after);
    expect(diff.map((d) => d.field).sort()).toEqual(["allergies", "name", "weightKg"]);
    expect(diff.find((d) => d.field === "allergies")).toEqual({ field: "allergies", effect: "now", kind: "health" });
    expect(diff.find((d) => d.field === "weightKg")).toEqual({ field: "weightKg", effect: "next_plan", kind: "health" });
    expect(diff.find((d) => d.field === "name")).toEqual({ field: "name", effect: "next_plan", kind: "profile" });
    expect(JSON.stringify(diff)).not.toMatch(/66|milk|Asha V/);
  });
  it("returns nothing when nothing changed, even for arrays rebuilt with the same content", () => {
    expect(changedFields(holder(), holder({ allergies: [{ allergen: "peanut", severity: "severe" }] }))).toEqual([]);
  });
});
