import { describe, expect, it } from "vitest";
import { buildHouseholdView, needsDetails } from "./household-view";
import { child, holder, household, TODAY } from "./fixtures";

const view = (members: ReturnType<typeof holder>[], over = {}) => buildHouseholdView(household(members, over), TODAY);

it("AC-ONB-41 only a home that has chosen no meals is sent to the household steps", () => {
  expect(needsDetails(household([holder()], { mealsWanted: [] }))).toBe(true);
  expect(needsDetails(household([holder()], { mealsWanted: ["dinner"] }))).toBe(false);
  expect(needsDetails(null)).toBe(false);
});

describe("buildHouseholdView (AC-ONB-19)", () => {
  it("shows an adult's targets, diet, allergies and conditions in plain words", () => {
    const [row] = view([holder({ conditions: ["diabetes"], allergies: [{ allergen: "tree_nut", severity: "severe" }] })]).rows;
    expect(row.name).toBe("Asha");
    expect(row.status).toBe("ready");
    expect(row.targets?.kcal).toBeGreaterThan(1000);
    expect(row.targets?.proteinG).toBeGreaterThan(40);
    expect(row.diet).toBe("Vegetarian");
    expect(row.allergies).toEqual(["Tree nut"]);
    expect(row.conditions).toEqual(["Diabetes"]);
    expect(row.dietitianCheck).toBe(true);
  });

  it("AC-AI-30 a child under 2 shows 'Ask your dietitian' and no meals, and the family can still plan", () => {
    const born = (birthDate: string) => view([holder(), child({ birthDate })]);
    const twoToday = `${Number(TODAY.slice(0, 4)) - 2}${TODAY.slice(4)}`;
    const baby = born(`${Number(TODAY.slice(0, 4)) - 1}${TODAY.slice(4)}`);
    expect(baby.rows[1]).toMatchObject({ status: "no_plan", statusLabel: "Ask your dietitian", targets: null, targetsNote: "No meal plan under age 2", meals: [], dietitianCheck: false });
    expect(baby.canCreatePlan).toBe(true);
    expect(born(twoToday).rows[1].status).toBe("ready");
    expect(view([holder(), child({ birthDate: TODAY, consentGiven: false })]).rows[1].status).toBe("consent_needed");
  });

  it("AC-ONB-39 asks for a date of birth only for an under-18 with a typed age, and planning goes on", () => {
    const row = (over: object) => view([holder(), child(over)]).rows[1];
    const typed = (ageYears: number, over = {}) => row({ birthDate: undefined, ageYears, ...over });
    expect(typed(8)).toMatchObject({ needsBirthDate: true, status: "ready" });
    expect(typed(1)).toMatchObject({ needsBirthDate: true, status: "no_plan" });
    expect(typed(17).needsBirthDate).toBe(true);
    expect(typed(18, { goal: "maintain" }).needsBirthDate).toBe(false);
    expect(row({}).needsBirthDate).toBe(false);
    expect(typed(8, { consentGiven: false }).needsBirthDate).toBe(false);
    expect(view([holder({ birthDate: undefined, ageYears: 34 })]).rows[0].needsBirthDate).toBe(false);
  });

  it("says 'None' by answer, not by silence: an answered empty list is an empty list", () => {
    const [row] = view([holder({ allergies: [], conditions: [] })]).rows;
    expect(row.allergies).toEqual([]);
    expect(row.conditions).toEqual([]);
    expect(row.dietitianCheck).toBe(false);
  });

  it("a person with missing details is 'Needs details' and has no targets (AC-ONB-18, 07)", () => {
    const [row] = view([holder(), child({ heightCm: undefined })]).rows.slice(1);
    expect(row.status).toBe("needs_details");
    expect(row.targets).toBeNull();
    expect(row.missing).toBe("Height must be between 50 and 250 cm");
    const reason = (over: object) => view([holder(), child(over)]).rows[1].missing;
    expect(reason({ weightKg: 8.5 })).toBe("Weight must be between 10 and 300 kg");
    expect(reason({ activity: undefined })).toBe("Choose how active they are");
    expect(reason({})).toBeUndefined();
    expect(reason({ weightKg: 8.5, consentGiven: false })).toBeUndefined();
  });

  it("a person without consent is 'Consent needed' and no health detail is shown (AC-ONB-10)", () => {
    const [row] = view([holder({ consentGiven: false })]).rows;
    expect(row.status).toBe("consent_needed");
    expect(row.targets).toBeNull();
    expect(row.allergies).toEqual([]);
    expect(row.conditions).toEqual([]);
    expect(row.diet).toBe("");
  });

  it("children get no targets yet and always a dietitian check (spec 004 follow-up)", () => {
    const [, row] = view([holder(), child()]).rows;
    expect(row.status).toBe("ready");
    expect(row.targets).toBeNull();
    expect(row.targetsNote).toMatch(/dietitian/i);
    expect(row.dietitianCheck).toBe(true);
  });

  it("lists typed allergies as 'to be checked' so the customer sees them", () => {
    const [row] = view([holder({ typedAllergies: ["kiwi"] })]).rows;
    expect(row.allergies).toContain("kiwi (we will check this with you)");
  });

  it("lists an allergy written as a condition or a dislike (AC-SF-03)", () => {
    const [row] = view([holder({ allergies: [], typedConditions: ["milk allergy"], dislikes: ["skin allergy from brinjal", "okra"] })]).rows;
    expect(row.allergies).toEqual(["Dairy", "skin allergy from brinjal"]);
  });

  it("a complete person with a typed allergy is on hold until an admin maps it (AC-ONB-13)", () => {
    const [row] = view([holder({ typedAllergies: ["kiwi"] })]).rows;
    expect(row.status).toBe("on_hold");
    expect(row.statusLabel).toBe("Allergy check pending");
    expect(row.targets).not.toBeNull();
  });

  it("describes fasting days, and a fast for a child needs a dietitian", () => {
    const [, row] = view([holder(), child({ fasting: [{ kind: "weekday", weekday: 3, type: "fruits_milk" }, { kind: "festival", festival: "Ekadashi", type: "upvas_food", rockSalt: true }] })]).rows;
    expect(row.fasting).toEqual(["Every Thursday: fruits and milk only", "Ekadashi: upvas food only, rock salt"]);
    expect(row.dietitianCheck).toBe(true);
  });

  it("shows who eats which meal at home, and the packed lunch (AC-ONB-19)", () => {
    const v = view([holder(), child({ packedLunch: true })], { mealsWanted: ["breakfast", "lunch", "dinner"] });
    expect(v.rows[0].meals).toEqual(["Breakfast", "Lunch", "Dinner"]);
    expect(v.rows[1].meals).toEqual(["Breakfast", "Dinner", "Packed lunch"]);
  });

  it("only the account holder can be kept, others can be removed", () => {
    const rows = view([holder(), child()]).rows;
    expect(rows.map((r) => r.canRemove)).toEqual([false, true]);
  });

  it("the plan can be created only when the account holder is complete (AC-ONB-07)", () => {
    expect(view([holder(), child({ heightCm: undefined })]).canCreatePlan).toBe(true);
    expect(view([holder({ heightCm: undefined })]).canCreatePlan).toBe(false);
  });
});
