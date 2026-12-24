import { describe, expect, it } from "vitest";
import type { HouseholdAnswers, MemberAnswers } from "../onboarding/types";
import { buildProfile, needsDietitianReview } from "./profile";

const me: MemberAnswers = {
  id: "m1", name: "Asha Verma", isAccountHolder: true, relation: "self", sex: "female", ageYears: 34, heightCm: 165, weightKg: 68,
  goal: "lose", activity: "moderate", diet: "vegetarian", allergies: [{ allergen: "peanut", severity: "severe" }, { allergen: "shellfish", severity: "mild" }],
  conditions: [], consentGiven: true,
};
const home = (m: MemberAnswers[] = [me]): HouseholdAnswers => ({
  id: "h1", mealsWanted: ["breakfast", "lunch"], visitWindows: ["morning"], cuisines: ["north_indian", "maharashtrian"], members: m,
  dislikes: ["bitter gourd", "mushroom"], spice: "medium", oil: "low", weeklyBudgetInr: 2500, equipment: ["gas stove", "pressure cooker"],
});

describe("buildProfile", () => {
  // AC-ACC-17: the profile shows the holder's own answers in the design's three sections, in plain words
  it("AC-ACC-17 shows body and goal, food and health, and tastes in plain words", () => {
    const p = buildProfile(home(), "2026-12-22");
    const body = Object.fromEntries(p.body.map((r) => [r.label, r.value]));
    expect(body).toMatchObject({ Age: "34 years", Sex: "Female", Height: "165 cm", Weight: "68 kg", Goal: "Lose weight" });
    const food = Object.fromEntries(p.food.map((r) => [r.label, r.value]));
    expect(food.Diet).toBe("Vegetarian");
    expect(food.Allergies).toBe("Peanut (severe), Shellfish");
    expect(food.Conditions).toBe("None declared");
    const taste = Object.fromEntries(p.tastes.map((r) => [r.label, r.value]));
    expect(taste).toMatchObject({ Cuisines: "North Indian, Maharashtrian", Dislikes: "bitter gourd, mushroom", "Spice and oil": "Medium spice · low oil", Kitchen: "gas stove, pressure cooker" });
  });

  it("lists an allergy written as a dislike or a condition, once (AC-SF-03)", () => {
    const h = { ...home([{ ...me, allergies: [{ allergen: "peanut", severity: "severe" }], typedConditions: ["milk allergy"] }]), dislikes: ["peanut allergy", "kiwi allergy", "okra"] };
    expect(buildProfile(h, "2026-12-22").food.find((r) => r.label === "Allergies")?.value).toBe("Peanut (severe), Milk, kiwi allergy");
    const hidden = buildProfile({ ...h, members: [{ ...h.members[0], consentGiven: false }] }, "2026-12-22");
    expect(hidden.food.find((r) => r.label === "Allergies")?.value).toBe("None declared");
  });

  // AC-ACC-18: nothing is guessed; a missing answer says so
  it("AC-ACC-18 says 'Not set' instead of inventing an answer", () => {
    const p = buildProfile(home([{ id: "m1", name: "A", isAccountHolder: true, relation: "self" }]), "2026-12-22");
    expect(p.body.find((r) => r.label === "Height")?.value).toBe("Not set");
    expect(p.food.find((r) => r.label === "Allergies")?.value).toBe("None declared");
  });

  // AC-ACC-19: no health detail is shown without consent (spec 004 AC-ONB-10)
  it("AC-ACC-19 hides health details when consent is not given", () => {
    const p = buildProfile(home([{ ...me, consentGiven: false }]), "2026-12-22");
    expect(p.food.map((r) => r.value).join(" ")).not.toContain("Peanut");
  });
});

describe("needsDietitianReview", () => {
  // AC-ACC-20: edits to health fields wait for a person to check; taste edits do not
  it("AC-ACC-20 flags health fields and not taste fields", () => {
    expect(needsDietitianReview("allergies")).toBe(true);
    expect(needsDietitianReview("conditions")).toBe(true);
    expect(needsDietitianReview("weightKg")).toBe(true);
    expect(needsDietitianReview("cuisines")).toBe(false);
    expect(needsDietitianReview("dislikes")).toBe(false);
  });
});
