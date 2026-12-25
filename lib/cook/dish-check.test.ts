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

describe("AC-COOK-28 a typed dish is still checked by its name", () => {
  const of = (name: string, over: Partial<Eater>) => checkDish(name, [eater(over)])?.[0] ?? null;
  it("refuses a food word the person is allergic to, in English or Hindi", () => {
    expect(of("Peanut chikki", { allergies: ["peanut"] })).toEqual({ profileId: "p1", ok: false, reason: "contains peanut, which Asha avoids" });
    for (const [dish, allergen] of [["Kaju katli", "tree_nut"], ["Prawns masala", "shellfish"], ["Kheer", "milk"], ["Shrikhand", "milk"], ["Paneer bhurji", "milk"], ["Garlic naan", "gluten"], ["Rohu curry", "fish"], ["Cheese omelette", "egg"]])
      expect(of(dish, { allergies: [allergen] })?.ok, dish).toBe(false);
  });
  it("refuses food outside the person's diet", () => {
    expect(of("Chicken biryani", { diet: "vegetarian" })?.reason).toBe("does not fit Asha's vegetarian food");
    expect(of("Egg curry special", { diet: "vegetarian" })?.ok).toBe(false);
    expect(of("Egg curry special", { diet: "eggetarian" })).toBeNull();
    expect(of("Paneer bhurji", { diet: "vegan" })?.ok).toBe(false);
    expect(of("Aloo sabzi", { diet: "jain" })?.ok).toBe(false);
  });
  it("cannot clear a typed dish for an allergy it does not know", () => {
    expect(of("Aunty's special", { unmappedAllergies: ["drumstick"] })?.reason).toBe("cannot be checked for Asha's allergy");
  });
  it("is not fooled by plant milks, nut butters and millet rotis", () => {
    expect(of("Coconut milk curry", { allergies: ["milk"] })).toBeNull();
    expect(of("Jowar roti", { allergies: ["gluten"] })).toBeNull();
    expect(of("Peanut butter toast", { allergies: ["milk"] })).toBeNull();
    expect(of("Peanut butter toast", { allergies: ["peanut"] })?.ok).toBe(false);
  });
  it("refuses only the person concerned and clears nobody", () => {
    expect(checkDish("Peanut chikki", [eater({ allergies: ["peanut"] }), eater({ id: "p2", name: "Rohan" })])?.map((r) => r.ok)).toEqual([false, null]);
  });
});
