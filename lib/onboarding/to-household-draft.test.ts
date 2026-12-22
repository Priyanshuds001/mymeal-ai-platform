import { describe, expect, it } from "vitest";
import { checkInputs } from "../ai/inputs";
import { child, holder, household, TODAY } from "./fixtures";
import { toHouseholdDraft } from "./to-household-draft";

const PLAN_START = "2026-12-21"; // a Monday

describe("answers become the planner's input (AC-ONB-07, 13, 17)", () => {
  it("a complete household is fully planned", () => {
    const draft = toHouseholdDraft(household([holder(), child()]), TODAY, PLAN_START);
    const check = checkInputs(draft);
    expect(check.missing).toEqual([]);
    expect(check.skipped).toEqual([]);
    expect(check.planned.map((m) => m.id)).toEqual(["asha", "aarav"]);
  });

  it("converts date of birth to age, pace to kg a week, and healthy growth to maintain", () => {
    const draft = toHouseholdDraft(household([holder(), child()]), TODAY, PLAN_START);
    const [asha, aarav] = draft.members;
    expect(asha).toMatchObject({ ageYears: 34, paceKgPerWeek: 0.5, goal: "lose", isAccountHolder: true });
    expect(aarav).toMatchObject({ ageYears: 8, goal: "maintain" });
  });

  it("a member with a missing detail is skipped, not blocking", () => {
    const check = checkInputs(toHouseholdDraft(household([holder(), child({ heightCm: undefined })]), TODAY, PLAN_START));
    expect(check.missing).toEqual([]);
    expect(check.skipped.map((s) => s.memberId)).toEqual(["aarav"]);
  });

  it("an account holder with a missing detail blocks everything", () => {
    const check = checkInputs(toHouseholdDraft(household([holder({ weightKg: undefined })]), TODAY, PLAN_START));
    expect(check.missing).toContain("asha.weightKg");
  });

  it("typed allergies and conditions go to the unmapped lists (AC-ONB-13, 14)", () => {
    const draft = toHouseholdDraft(household([holder({ typedAllergies: ["kiwi"], typedConditions: ["lupus"] })]), TODAY, PLAN_START);
    expect(draft.members[0]).toMatchObject({ unmappedAllergies: ["kiwi"], unmappedConditions: ["lupus"] });
  });

  it("withdrawn or missing consent leaves the person unplanned (AC-ONB-10)", () => {
    const check = checkInputs(toHouseholdDraft(household([holder({ consentGiven: false })]), TODAY, PLAN_START));
    expect(check.missing).toContain("asha.allergiesDeclared");
    expect(check.planned).toEqual([]);
  });

  it("carries meals, cuisines, packed lunches and the 005 defaults", () => {
    const draft = toHouseholdDraft(household([holder({ packedLunch: true }), child()], { spice: "hot" }), TODAY, PLAN_START);
    expect(draft.mealsWanted).toEqual(["breakfast", "lunch", "dinner"]);
    expect(draft.cuisines).toEqual(["north_indian"]);
    expect(draft.packedLunchMemberIds).toEqual(["asha"]);
    expect(draft.spice).toBe("hot");
  });
});

describe("fasting becomes plan days (AC-ONB-22)", () => {
  it("a weekday rule becomes the day of the plan week (Monday is 0)", () => {
    const m = holder({ fasting: [{ kind: "weekday", weekday: 3, type: "upvas_food" }] });
    expect(toHouseholdDraft(household([m]), TODAY, PLAN_START).fasting).toEqual([{ memberId: "asha", day: 3, type: "upvas_food" }]);
  });
  it("a date inside the plan week becomes its day, outside it is ignored", () => {
    const m = holder({ fasting: [{ kind: "date", onDate: "2026-12-24", type: "fruits_milk" }, { kind: "date", onDate: "2026-12-30", type: "fruits_milk" }] });
    expect(toHouseholdDraft(household([m]), TODAY, PLAN_START).fasting).toEqual([{ memberId: "asha", day: 3, type: "fruits_milk" }]);
  });
  it("a festival with no date yet adds nothing", () => {
    const m = holder({ fasting: [{ kind: "festival", festival: "ekadashi", type: "upvas_food" }] });
    const draft = toHouseholdDraft(household([m]), TODAY, PLAN_START);
    expect(draft.fasting).toEqual([]);
    expect(draft.festivalFasters).toEqual(["asha"]);
  });
});

describe("no consent, no health data reaches the planner (review)", () => {
  it("a member without consent carries only name and identity", () => {
    const draft = toHouseholdDraft(household([holder({ consentGiven: false, fasting: [{ kind: "weekday", weekday: 1, type: "upvas_food" }], pregnant: true })]), TODAY, PLAN_START);
    expect(draft.members[0]).toEqual({ id: "asha", name: "Asha", isAccountHolder: true, allergiesDeclared: false, conditionsDeclared: false });
    expect(draft.fasting).toEqual([]);
  });
  it("a member whose consent flag was never set is treated as not consented", () => {
    const m = holder();
    delete m.consentGiven;
    expect(toHouseholdDraft(household([m]), TODAY, PLAN_START).members[0]).not.toHaveProperty("heightCm");
  });
});
