import { describe, expect, it } from "vitest";
import { validateMeal, requiresDietitianReview, maxPortion } from "./safety";
import { basePerson, ingredientDb } from "./fixtures";
import type { Person } from "./types";

const peanutAllergic: Person = { ...basePerson, allergies: [{ allergen: "peanut", severity: "severe" }] };
const khichdi = [{ ingredientId: "sabudana", grams: 100 }, { ingredientId: "peanut", grams: 20 }, { ingredientId: "potato", grams: 50 }];

describe("allergen hard constraints", () => {
  it("SAF-01: blocks a meal that contains a declared allergen", () => {
    const r = validateMeal({ lines: khichdi, eaters: [peanutAllergic], ingredients: ingredientDb });
    expect(r.ok).toBe(false);
    expect(r.violations).toContainEqual(expect.objectContaining({ rule: "SAF-01", ingredientId: "peanut", personId: "p1" }));
  });

  it("SAF-02: an ingredient with no allergen declaration is blocked for an allergic person", () => {
    const r = validateMeal({ lines: [{ ingredientId: "masala_mix", grams: 5 }], eaters: [peanutAllergic], ingredients: ingredientDb });
    expect(r.violations).toContainEqual(expect.objectContaining({ rule: "SAF-02", ingredientId: "masala_mix" }));
  });

  it("SAF-02: an undeclared ingredient is fine for a person with no allergies", () => {
    const r = validateMeal({ lines: [{ ingredientId: "masala_mix", grams: 5 }], eaters: [basePerson], ingredients: ingredientDb });
    expect(r.ok).toBe(true);
  });

  it("SAF-02: an ingredient missing from the database is blocked for an allergic person", () => {
    const r = validateMeal({ lines: [{ ingredientId: "unknown", grams: 5 }], eaters: [peanutAllergic], ingredients: ingredientDb });
    expect(r.ok).toBe(false);
  });

  it("SAF-12: a typed allergy that cannot be mapped blocks until confirmed", () => {
    const p = { ...basePerson, unmappedAllergies: ["kiwi"] };
    const r = validateMeal({ lines: [{ ingredientId: "potato", grams: 50 }], eaters: [p], ingredients: ingredientDb });
    expect(r.violations).toContainEqual(expect.objectContaining({ rule: "SAF-12" }));
  });
});

describe("shared meals (SAF-14, FR-AI-15)", () => {
  it("blocks a shared dish if any eater's allergen is in it", () => {
    const other: Person = { ...basePerson, id: "p2", name: "Ravi" };
    const r = validateMeal({ lines: khichdi, eaters: [other, peanutAllergic], ingredients: ingredientDb });
    expect(r.ok).toBe(false);
    expect(r.violations.every((v) => v.personId === "p1")).toBe(true);
  });

  it("blocks a dish that breaks any eater's diet", () => {
    const veg = { ...basePerson, diet: "vegetarian" as const };
    const r = validateMeal({ lines: [{ ingredientId: "chicken", grams: 100 }], eaters: [veg], ingredients: ingredientDb });
    expect(r.violations).toContainEqual(expect.objectContaining({ rule: "DIET", ingredientId: "chicken" }));
  });

  it("allows eggs for eggetarian but not for vegetarian", () => {
    const line = [{ ingredientId: "egg", grams: 50 }];
    expect(validateMeal({ lines: line, eaters: [{ ...basePerson, diet: "eggetarian" }], ingredients: ingredientDb }).ok).toBe(true);
    expect(validateMeal({ lines: line, eaters: [basePerson], ingredients: ingredientDb }).ok).toBe(false);
  });

  it("jain diet excludes root vegetables and onion/garlic", () => {
    const jain = { ...basePerson, diet: "jain" as const };
    expect(validateMeal({ lines: [{ ingredientId: "potato", grams: 50 }], eaters: [jain], ingredients: ingredientDb }).ok).toBe(false);
    expect(validateMeal({ lines: [{ ingredientId: "onion", grams: 50 }], eaters: [jain], ingredients: ingredientDb }).ok).toBe(false);
  });
});

describe("fasting day (FR-AI-14, SAF-13)", () => {
  const fasting = { ...basePerson, fastingToday: "upvas_food" as const };

  it("blocks grains and onion/garlic on an upvas day", () => {
    const r = validateMeal({ lines: [{ ingredientId: "wheat_flour", grams: 50 }], eaters: [fasting], ingredients: ingredientDb });
    expect(r.violations).toContainEqual(expect.objectContaining({ rule: "FAST", ingredientId: "wheat_flour" }));
  });

  it("allows sabudana khichdi without peanuts", () => {
    const r = validateMeal({
      lines: [{ ingredientId: "sabudana", grams: 100 }, { ingredientId: "potato", grams: 50 }, { ingredientId: "rock_salt", grams: 2 }],
      eaters: [fasting],
      ingredients: ingredientDb,
    });
    expect(r.ok).toBe(true);
  });

  it("SAF-13: fasting does not relax a peanut allergy", () => {
    const r = validateMeal({ lines: khichdi, eaters: [{ ...peanutAllergic, fastingToday: "upvas_food" }], ingredients: ingredientDb });
    expect(r.violations.map((v) => v.rule)).toContain("SAF-01");
  });

  it("fruits-and-milk fasting allows only fruit and milk groups", () => {
    const f = { ...basePerson, fastingToday: "fruits_milk" as const };
    expect(validateMeal({ lines: [{ ingredientId: "milk", grams: 200 }], eaters: [f], ingredients: ingredientDb }).ok).toBe(true);
    expect(validateMeal({ lines: [{ ingredientId: "potato", grams: 50 }], eaters: [f], ingredients: ingredientDb }).ok).toBe(false);
  });
});

describe("dietitian gate (SAF-05, SAF-06, SAF-13, SAF-14)", () => {
  it("is not required for a healthy adult", () => {
    expect(requiresDietitianReview([basePerson]).required).toBe(false);
  });
  it("is required for a declared condition", () => {
    expect(requiresDietitianReview([{ ...basePerson, conditions: ["diabetes"] }]).required).toBe(true);
  });
  it("is required if any household member is a child", () => {
    expect(requiresDietitianReview([basePerson, { ...basePerson, id: "c", ageYears: 8 }]).required).toBe(true);
  });
  it("is required for a fasting plan of a person with a condition or a child", () => {
    const r = requiresDietitianReview([{ ...basePerson, conditions: ["pcos"], fastingToday: "upvas_food" }]);
    expect(r.required).toBe(true);
  });
  it("lists the reasons", () => {
    expect(requiresDietitianReview([{ ...basePerson, pregnant: true }]).reasons).toContain("pregnancy");
  });
});

describe("amount limits (AC-SF-04)", () => {
  const amounts = (lines: { ingredientId: string; grams: number }[]) =>
    validateMeal({ lines, eaters: [basePerson], ingredients: ingredientDb }).violations.filter((v) => v.rule === "AMOUNT").map((v) => v.ingredientId);

  it("refuses more of an ingredient in one serving than its limit", () => {
    expect(amounts([{ ingredientId: "rock_salt", grams: 50 }, { ingredientId: "potato", grams: 100 }])).toEqual(["rock_salt"]);
    expect(amounts([{ ingredientId: "potato", grams: 401 }])).toEqual(["potato"]);
  });

  it("allows ordinary amounts", () => {
    expect(amounts([{ ingredientId: "rock_salt", grams: 1 }, { ingredientId: "potato", grams: 400 }])).toEqual([]);
  });
});

describe("the biggest portion a dish may be scaled to", () => {
  it("keeps each ingredient inside its limit for one serving", () => {
    expect(maxPortion([{ ingredientId: "salt", grams: 4 }, { ingredientId: "rice", grams: 80 }])).toBe(1.25);
  });
});
