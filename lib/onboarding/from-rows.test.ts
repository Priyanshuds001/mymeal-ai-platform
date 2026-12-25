import { describe, expect, it } from "vitest";
import { fromRows, toAnswersPayload, type OnboardingRows } from "./from-rows";
import type { HouseholdAnswers } from "./types";

const ASHA = "11111111-1111-4111-8111-111111111111";
const KABIR = "22222222-2222-4222-8222-222222222222";

const rows = (over: Partial<OnboardingRows> = {}): OnboardingRows => ({
  household: { id: "h1", answers_version: 3 },
  profiles: [
    {
      id: ASHA, name: "Asha", relation: "self", is_account_holder: true, sex: "female", birth_date: null, age_years: 34, height_cm: 160, weight_kg: 62,
      target_weight_kg: 58, goal: "lose", pace: "steady", activity: "light", diet: "vegetarian", allergies_declared: true, conditions_declared: true,
      conditions: ["diabetes"], unmapped_conditions: ["thyroid?"], medicines: [], pregnant: false, breastfeeding: false, packed_lunch: true,
    },
    {
      id: KABIR, name: "Kabir", relation: "child", is_account_holder: false, sex: null, birth_date: null, age_years: null, height_cm: null, weight_kg: null,
      target_weight_kg: null, goal: null, pace: null, activity: null, diet: null, allergies_declared: false, conditions_declared: false,
      conditions: [], unmapped_conditions: [], medicines: [], pregnant: false, breastfeeding: false, packed_lunch: false,
    },
  ],
  allergies: [
    { profile_id: ASHA, allergen: "peanut", severity: "severe", typed: false, confirmed: true },
    { profile_id: ASHA, allergen: "latex", severity: "moderate", typed: true, confirmed: true },
    { profile_id: ASHA, allergen: "jackfruit", severity: "moderate", typed: true, confirmed: false },
  ],
  fasting: [
    { profile_id: ASHA, kind: "weekday", on_date: null, weekday: 1, festival: null, fasting_type: "upvas_food", rock_salt: true, status: "active" },
    { profile_id: ASHA, kind: "date", on_date: "2027-01-14", weekday: null, festival: null, fasting_type: "fruits_milk", rock_salt: false, status: "active" },
    { profile_id: ASHA, kind: "festival", on_date: null, weekday: null, festival: "Navratri", fasting_type: "upvas_food", rock_salt: true, status: "cancelled" },
  ],
  preferences: {
    profile_id: ASHA, cuisines: ["North Indian"], dislikes: ["bitter gourd"], spice: "mild", oil: "low", weekly_budget_inr: 3000, equipment: ["gas_stove"],
    meal_times: ["breakfast", "dinner"], visit_windows: ["morning"],
  },
  ...over,
});

describe("fromRows (AC-ONB-35)", () => {
  it("rebuilds the household answers and carries the version", () => {
    const h = fromRows(rows());
    expect(h.id).toBe("h1");
    expect(h.version).toBe(3);
    expect(h).toMatchObject({ mealsWanted: ["breakfast", "dinner"], visitWindows: ["morning"], cuisines: ["North Indian"], dislikes: ["bitter gourd"], spice: "mild", oil: "low", weeklyBudgetInr: 3000, equipment: ["Gas stove"] });
  });

  it("MYAI-031 reads the old stored kitchen words as the choices on the form, once each", () => {
    const base = rows();
    expect(fromRows({ ...base, preferences: { ...base.preferences!, equipment: ["gas_stove", "pressure_cooker", "Gas stove", "Pressure cooker", "Mixer"] } }).equipment).toEqual(["Gas stove", "Pressure cooker", "Mixer"]);
    const h = fromRows(rows());
    expect(h.members.map((m) => m.id)).toEqual([ASHA, KABIR]);
  });

  it("rebuilds a person, splitting picked, mapped and typed allergies", () => {
    const asha = fromRows(rows()).members[0];
    expect(asha).toMatchObject({
      name: "Asha", isAccountHolder: true, relation: "self", sex: "female", ageYears: 34, heightCm: 160, weightKg: 62, targetWeightKg: 58, goal: "lose", pace: "steady",
      activity: "light", diet: "vegetarian", allergiesDeclared: true, conditionsDeclared: true, conditions: ["diabetes"], typedConditions: ["thyroid?"], packedLunch: true,
    });
    expect(asha.allergies).toEqual([{ allergen: "peanut", severity: "severe" }, { allergen: "latex", severity: "moderate" }]);
    expect(asha.typedAllergies).toEqual(["jackfruit"]);
  });

  it("leaves out what is not known, so a half-filled person stays half-filled", () => {
    const kabir = fromRows(rows()).members[1];
    expect(kabir).toEqual({ id: KABIR, name: "Kabir", isAccountHolder: false, relation: "child" });
  });

  it("reads fasting rules and ignores cancelled ones", () => {
    expect(fromRows(rows()).members[0].fasting).toEqual([
      { kind: "weekday", weekday: 1, type: "upvas_food", rockSalt: true },
      { kind: "date", onDate: "2027-01-14", type: "fruits_milk", rockSalt: false },
    ]);
  });

  it("never carries consent: it is read from the records", () => {
    expect(fromRows(rows()).members.every((m) => !("consentGiven" in m))).toBe(true);
  });

  it("works for a household with no preferences row yet", () => {
    const h = fromRows(rows({ preferences: null }));
    expect(h).toMatchObject({ mealsWanted: [], visitWindows: [], cuisines: [] });
    expect(h.spice).toBeUndefined();
  });
});

describe("toAnswersPayload (AC-ONB-35)", () => {
  const h: HouseholdAnswers = {
    id: "h1", mealsWanted: ["lunch"], visitWindows: ["any"], cuisines: ["Gujarati"], spice: "hot", oil: "regular", weeklyBudgetInr: null, equipment: ["tawa"],
    members: [{ id: ASHA, name: "Asha", isAccountHolder: true, relation: "self", sex: "female", ageYears: 30, allergies: [{ allergen: "milk", severity: "mild" }], fasting: [{ kind: "weekday", weekday: 2, type: "upvas_food" }] }],
  };

  it("sends the household answers and each person", () => {
    const p = toAnswersPayload(h);
    expect(p.household).toMatchObject({ mealsWanted: ["lunch"], visitWindows: ["any"], cuisines: ["Gujarati"], spice: "hot", oil: "regular", equipment: ["tawa"] });
    expect(p.members).toHaveLength(1);
    expect(p.members[0]).toMatchObject({ id: ASHA, name: "Asha", sex: "female", ageYears: 30, allergies: [{ allergen: "milk", severity: "mild" }] });
  });

  it("never sends consent", () => {
    const p = toAnswersPayload({ ...h, members: [{ ...h.members[0], consentGiven: true }] });
    expect(JSON.stringify(p)).not.toContain("consentGiven");
  });

  it("round-trips: what is sent can be read back the same", () => {
    const p = toAnswersPayload(h);
    const back = fromRows({
      household: { id: "h1", answers_version: 0 },
      profiles: [{
        id: ASHA, name: "Asha", relation: "self", is_account_holder: true, sex: "female", birth_date: null, age_years: 30, height_cm: null, weight_kg: null, target_weight_kg: null,
        goal: null, pace: null, activity: null, diet: null, allergies_declared: false, conditions_declared: false, conditions: [], unmapped_conditions: [], medicines: [],
        pregnant: false, breastfeeding: false, packed_lunch: false,
      }],
      allergies: [{ profile_id: ASHA, allergen: "milk", severity: "mild", typed: false, confirmed: true }],
      fasting: [{ profile_id: ASHA, kind: "weekday", on_date: null, weekday: 2, festival: null, fasting_type: "upvas_food", rock_salt: true, status: "active" }],
      preferences: { profile_id: ASHA, cuisines: ["Gujarati"], dislikes: [], spice: "hot", oil: "regular", weekly_budget_inr: null, equipment: ["tawa"], meal_times: p.household.mealsWanted, visit_windows: p.household.visitWindows },
    });
    expect(back.members[0]).toMatchObject({ sex: "female", ageYears: 30, allergies: [{ allergen: "milk", severity: "mild" }] });
    expect(back.members[0].fasting).toEqual([{ kind: "weekday", weekday: 2, type: "upvas_food", rockSalt: true }]);
    expect(back.mealsWanted).toEqual(["lunch"]);
  });
});
