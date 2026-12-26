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

  it("MYAI-057 a condition in the customer's own words counts, and the words are kept", () => {
    const draft = toHouseholdDraft(household([holder({ conditions: ["diabetes"], typedConditions: ["CKD stage 4"] })]), TODAY, PLAN_START);
    expect(draft.members[0]).toMatchObject({ conditions: ["diabetes", "kidney"], unmappedConditions: ["CKD stage 4"] });
  });

  const blocked = (over: Parameters<typeof holder>[0]) => {
    const m = toHouseholdDraft(household([holder(over)]), TODAY, PLAN_START).members[0];
    return { tags: (m.allergies ?? []).map((a) => a.allergen), unknown: m.unmappedAllergies };
  };

  it("an allergy written as a condition or a dislike blocks the food it names (AC-SF-03)", () => {
    for (const [text, tag] of [["peanut allergy", "peanut"], ["Coeliac disease", "gluten"], ["celiac", "gluten"], ["lactose intolerant", "milk"], ["allergic to tree nuts", "tree_nut"]] as const) {
      expect(blocked({ allergies: [], typedConditions: [text] })).toEqual({ tags: [tag], unknown: [] });
      expect(blocked({ allergies: [], dislikes: [text] })).toEqual({ tags: [tag], unknown: [] });
    }
  });

  it("an allergy to a food we do not know blocks every dish (AC-SF-03)", () => {
    expect(blocked({ allergies: [], typedConditions: ["kiwi allergy"] }).unknown).toEqual(["kiwi allergy"]);
    expect(blocked({ allergies: [], typedConditions: ["peanut and kiwi allergy"] })).toEqual({ tags: ["peanut"], unknown: ["peanut and kiwi allergy"] });
  });

  it("an ordinary condition, a plain dislike and a non-food allergy block nothing (AC-SF-03)", () => {
    expect(blocked({ allergies: [], typedConditions: ["lupus", "dust allergy", "no allergies"], dislikes: ["brinjal", "peanuts"] })).toEqual({ tags: [], unknown: [] });
  });

  it("a sentence that starts with no still names the allergy in it (AC-SF-03)", () => {
    for (const text of ["No peanuts - severe allergy", "No known allergies except peanut", "no peanuts, allergic", "None apart from a peanut allergy"]) {
      expect(blocked({ allergies: [], dislikes: [text] }), text).toEqual({ tags: ["peanut"], unknown: [] });
    }
    expect(blocked({ allergies: [], dislikes: ["No brinjal - allergy"] }).unknown).toEqual(["No brinjal - allergy"]);
  });

  it("a plain denial blocks nothing (AC-SF-03)", () => {
    const denials = ["no allergies", "No known allergies", "nil allergy", "None, no food allergies", "No allergies or intolerances",
      "no history of any allergy", "No allergies that I know of", "no allergies so far", "no drug allergies"];
    expect(blocked({ allergies: [], typedConditions: denials })).toEqual({ tags: [], unknown: [] });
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

describe("the account holder's dislikes are saved for the household (AC-SF-03)", () => {
  it("an allergy written there blocks the food for the account holder", () => {
    const draft = toHouseholdDraft(household([holder(), child()], { dislikes: ["sesame allergy"] }), TODAY, PLAN_START);
    expect(draft.members[0].allergies).toContainEqual({ allergen: "sesame", severity: "severe" });
    expect((draft.members[1].allergies ?? []).map((a) => a.allergen)).not.toContain("sesame");
  });

  it("one it cannot name blocks every dish, and a plain dislike is no allergy", () => {
    const draft = toHouseholdDraft(household([holder()], { dislikes: ["allergic to brinjal", "okra"] }), TODAY, PLAN_START);
    expect(draft.members[0].unmappedAllergies).toEqual(["allergic to brinjal"]);
    expect((draft.members[0].allergies ?? []).map((a) => a.allergen)).not.toContain("okra");
  });
});
