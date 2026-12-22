import { describe, expect, it } from "vitest";
import { checkDish, suggestDishes, type Eater } from "./dish-check";

const eater = (over: Partial<Eater> = {}): Eater => ({ id: "p1", name: "Asha", diet: "non_vegetarian", allergies: [], unmappedAllergies: [], ...over });

describe("AC-CKR-11, AC-COOK-29 a library dish is checked for each person", () => {
  it("passes a dish with nothing against it", () => {
    expect(checkDish("Vegetable upma", [eater()])).toEqual([{ profileId: "p1", ok: true, reason: null }]);
  });
  it("names the food an allergy rules out, for that person only", () => {
    const results = checkDish("poha with PEANUTS", [eater({ allergies: ["peanut"] }), eater({ id: "p2", name: "Rohan" })]);
    expect(results).toEqual([
      { profileId: "p1", ok: false, reason: "contains peanut, which Asha avoids" },
      { profileId: "p2", ok: true, reason: null },
    ]);
  });
  it("keeps diet and fasting, and never says why a person fasts or eats that way", () => {
    expect(checkDish("Egg bhurji", [eater({ diet: "vegetarian" })])?.[0].reason).toBe("does not fit Asha's vegetarian food");
    expect(checkDish("Vegetable upma", [eater({ fastingToday: "upvas_food" })])?.[0].reason).toBe("is not allowed on Asha's fast today");
  });
  it("cannot clear a dish for an allergy it does not know", () => {
    expect(checkDish("Vegetable upma", [eater({ unmappedAllergies: ["drumstick"] })])?.[0]).toMatchObject({ ok: false, reason: "cannot be checked for Asha's allergy" });
  });
  it("does not clear a person the rules cannot judge, but still refuses their allergy", () => {
    expect(checkDish("Vegetable upma", [eater({ needsReview: true })])?.[0]).toMatchObject({ ok: null, reason: null });
    expect(checkDish("Vegetable upma", [eater({ diet: null })])?.[0].ok).toBeNull();
    expect(checkDish("Poha with peanuts", [eater({ needsReview: true, allergies: ["peanut"] })])?.[0].ok).toBe(false);
    expect(suggestDishes("breakfast", [eater(), eater({ id: "p2", needsReview: true })], { turn: 0 })).toEqual([]);
  });
  it("never shows which person has a health reason: one unclear person makes nobody cleared (AC-SF2-05)", () => {
    const results = checkDish("Vegetable upma", [eater(), eater({ id: "p2", name: "Rohan", needsReview: true })]);
    expect(results?.map((r) => r.ok)).toEqual([null, null]);
  });
  it("knows nothing about a typed dish", () => {
    expect(checkDish("Aunty's special", [eater()])).toBeNull();
  });
});

describe("AC-CKR-11 up to three suggestions", () => {
  it("offers only dishes safe for everyone, of that meal, without the planned one", () => {
    const names = suggestDishes("breakfast", [eater({ allergies: ["peanut"] }), eater({ id: "p2", name: "Rohan", diet: "vegetarian" })], { skip: "Vegetable upma", turn: 0 });
    expect(names.length).toBeLessThanOrEqual(3);
    expect(names.length).toBeGreaterThan(0);
    expect(names).not.toContain("Vegetable upma");
    expect(names).not.toContain("Poha with peanuts");
    expect(names).not.toContain("Egg bhurji");
  });
  it("turns through the list, and offers nothing when there is nobody to check for", () => {
    const all = [eater()];
    expect(suggestDishes("breakfast", all, { turn: 1 })).not.toEqual(suggestDishes("breakfast", all, { turn: 0 }));
    expect(suggestDishes("breakfast", [], { turn: 0 })).toEqual([]);
  });
});
