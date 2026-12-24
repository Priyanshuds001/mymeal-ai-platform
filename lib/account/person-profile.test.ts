import { describe, expect, it } from "vitest";
import { sexLabel } from "./profile";
import type { HouseholdAnswers, MemberAnswers } from "../onboarding/types";
import { buildPersonProfile } from "./person-profile";

const rohan: MemberAnswers = {
  id: "m2", name: "Rohan", isAccountHolder: false, relation: "spouse", sex: "male", ageYears: 37, heightCm: 178, weightKg: 82, targetWeightKg: 78,
  goal: "lose", pace: "steady", activity: "light", diet: "non_vegetarian", allergies: [], conditions: ["hypertension"], medicines: ["Blood pressure tablet"],
  packedLunch: true, consentGiven: true,
  fasting: [{ kind: "weekday", weekday: 3, type: "fruits_milk", rockSalt: true }],
};
const home = (m: MemberAnswers[]): HouseholdAnswers => ({
  id: "h1", mealsWanted: ["breakfast", "lunch", "dinner"], visitWindows: ["morning"], cuisines: ["punjabi", "north_indian"], members: m,
  dislikes: ["mushroom"], spice: "hot", oil: "low",
});

describe("buildPersonProfile", () => {
  it("AC-AI-30 a child under 2 has no plan and no meals, so nothing says a plan will be checked", () => {
    const of = (ageYears: number) => buildPersonProfile(home([{ ...rohan, relation: "child", ageYears, goal: "healthy_growth", conditions: [], medicines: [] }]), "m2", "2026-12-22")!;
    expect(of(1)).toMatchObject({ noPlan: true, checkNote: null });
    expect(of(1).meals.map((m) => m.value)).toEqual(["No", "No", "No", "No"]);
    expect(of(1).body.find((r) => r.label === "Daily target")?.value).toBe("No meal plan under age 2");
    expect(of(2)).toMatchObject({ noPlan: false, checkNote: "Plan has extra checks" });
  });

  it("AC-ONB-39 says when a child has only a typed age", () => {
    const of = (over: Partial<MemberAnswers>) => buildPersonProfile(home([{ ...rohan, relation: "child", goal: "healthy_growth", ...over }]), "m2", "2026-12-22")!.needsBirthDate;
    expect(of({ ageYears: 8 })).toBe(true);
    expect(of({ ageYears: undefined, birthDate: "2018-05-10" })).toBe(false);
  });

  // AC-NAT-07 and the Person profile board: one person's answers in the design's sections, in plain words
  it("shows body, food, tastes, meals at home and fasting in plain words", () => {
    const p = buildPersonProfile(home([rohan]), "m2", "2026-12-22")!;
    expect(p.name).toBe("Rohan");
    expect(p.subtitle).toBe("Partner · 37 · lives in this household");
    expect(p.checkNote).toBe("Plan has extra checks");
    expect(Object.fromEntries(p.body.map((r) => [r.label, r.value]))).toMatchObject({ Sex: "Male", Height: "178 cm", Weight: "82 kg", "Target weight": "78 kg", Activity: "Lightly active" });
    expect(Object.fromEntries(p.food.map((r) => [r.label, r.value]))).toMatchObject({ Allergies: "None", Conditions: "High blood pressure", Medicines: "Blood pressure tablet" });
    expect(Object.fromEntries(p.tastes.map((r) => [r.label, r.value]))).toMatchObject({ Cuisines: "Punjabi, North Indian", Dislikes: "mushroom", "Spice and oil": "Hot · low oil" });
    expect(Object.fromEntries(p.meals.map((r) => [r.label, r.value]))).toEqual({ Breakfast: "Yes", Lunch: "Packed tiffin on weekdays", Snack: "No", Dinner: "Yes" });
    expect(p.fasting).toMatchObject({ days: "Every Thursday", eats: "Fruits and milk only", rockSalt: "Yes", next: "Thu 24 Dec" });
  });

  // nothing is guessed
  it("says Not set for a missing answer and shows no fasting block when there is no rule", () => {
    const p = buildPersonProfile(home([{ id: "m3", name: "Aarav", isAccountHolder: false, relation: "child", consentGiven: true }]), "m3", "2026-12-22")!;
    expect(p.body.find((r) => r.label === "Height")?.value).toBe("Not set");
    expect(p.fasting).toBeNull();
  });

  // AC-ONB-10: no health detail without consent
  it("hides health details when consent is not given", () => {
    const p = buildPersonProfile(home([{ ...rohan, consentGiven: false }]), "m2", "2026-12-22")!;
    expect(p.food.map((r) => r.value).join(" ")).not.toContain("High blood pressure");
    expect(p.food.map((r) => r.value).join(" ")).not.toContain("Blood pressure tablet");
  });

  it("returns null for a person who is not in the household", () => {
    expect(buildPersonProfile(home([rohan]), "nobody", "2026-12-22")).toBeNull();
  });
});

describe("design gaps (spec 015)", () => {
  it("AC-GAP-03 reads undisclosed as Prefer not to say", () => {
    expect(sexLabel("undisclosed")).toBe("Prefer not to say");
    expect(sexLabel("female")).toBe("Female");
    expect(sexLabel(undefined)).toBe("Not set");
  });
});
