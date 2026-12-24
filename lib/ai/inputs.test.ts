import { describe, expect, it } from "vitest";
import { household, member } from "./fixtures";
import { applyDefaults, checkInputs } from "./inputs";

describe("required-input gate (FR-AI-13)", () => {
  it("AC-AI-01 lists exactly the missing required inputs", () => {
    const r = checkInputs(household({ members: [member({ sex: undefined, diet: undefined })] }));
    expect(r.missing).toEqual(["asha.sex", "asha.diet"]);
  });

  it("AC-AI-01 household-level inputs are required too", () => {
    const r = checkInputs(household({ mealsWanted: [], cuisines: [] }));
    expect(r.missing).toEqual(["household.mealsWanted", "household.cuisines"]);
  });

  it("AC-AI-01 allergies and conditions must be declared, even when there are none", () => {
    const r = checkInputs(household({ members: [member({ allergiesDeclared: false, conditionsDeclared: undefined })] }));
    expect(r.missing).toEqual(["asha.allergiesDeclared", "asha.conditionsDeclared"]);
  });

  it("AC-AI-01 pace is required unless the goal is maintain", () => {
    expect(checkInputs(household({ members: [member({ goal: "lose", paceKgPerWeek: undefined })] })).missing).toEqual(["asha.paceKgPerWeek"]);
    expect(checkInputs(household({ members: [member({ goal: "maintain", paceKgPerWeek: undefined })] })).missing).toEqual([]);
  });

  it("AC-AI-01 a household needs an account holder", () => {
    const r = checkInputs(household({ members: [member({ isAccountHolder: false })] }));
    expect(r.missing).toContain("household.accountHolder");
  });

  it("AC-AI-01 a complete household has nothing missing", () => {
    expect(checkInputs(household()).missing).toEqual([]);
  });
});

describe("defaults (FR-AI-13)", () => {
  it("AC-AI-02 optional inputs fall back to the stated defaults", () => {
    expect(applyDefaults(household())).toEqual({
      spice: "medium",
      oil: "low",
      weeklyBudgetInr: null,
      equipment: ["gas_stove", "pressure_cooker"],
    });
  });

  it("AC-AI-02 values the customer gave are kept", () => {
    const d = applyDefaults(household({ spice: "hot", oil: "regular", weeklyBudgetInr: 2000, equipment: ["oven"] }));
    expect(d).toEqual({ spice: "hot", oil: "regular", weeklyBudgetInr: 2000, equipment: ["oven"] });
  });
});

describe("household members (FR-CUS-18)", () => {
  it("AC-AI-03 a member with missing details is skipped and named; others are planned", () => {
    const rohan = member({ id: "rohan", name: "Rohan", isAccountHolder: false, sex: undefined });
    const r = checkInputs(household({ members: [member(), rohan] }));
    expect(r.missing).toEqual([]);
    expect(r.skipped).toEqual([{ memberId: "rohan", name: "Rohan", missing: ["rohan.sex"] }]);
    expect(r.planned.map((m) => m.id)).toEqual(["asha"]);
  });

  it("AC-AI-30 a child under 2 is left out even with every detail; from 2 the child is planned", () => {
    const leo = (ageYears: number) => member({ id: "leo", name: "Leo", isAccountHolder: false, ageYears, goal: "maintain" });
    for (const age of [0, 1]) {
      const r = checkInputs(household({ members: [member(), leo(age)] }));
      expect(r.missing).toEqual([]);
      expect(r.skipped).toEqual([{ memberId: "leo", name: "Leo", missing: ["leo.under2"] }]);
      expect(r.planned.map((m) => m.id)).toEqual(["asha"]);
    }
    expect(checkInputs(household({ members: [member(), leo(2)] })).planned.map((m) => m.id)).toEqual(["asha", "leo"]);
  });
});
