import { describe, expect, it } from "vitest";
import { computeNutrition } from "./nutrition";
import { ingredientDb } from "./fixtures";

describe("computeNutrition (SAF-04, FR-AI-04, FR-NUT-05)", () => {
  it("sums ingredient quantities against the verified database", () => {
    const n = computeNutrition(
      [{ ingredientId: "sabudana", grams: 100 }, { ingredientId: "peanut", grams: 20 }],
      ingredientDb,
    );
    expect(n.kcal).toBeCloseTo(350 + 567 * 0.2, 5);
    expect(n.proteinG).toBeCloseTo(0.2 + 26 * 0.2, 5);
  });

  it("labels the result as verified", () => {
    expect(computeNutrition([{ ingredientId: "potato", grams: 50 }], ingredientDb).source).toBe("verified");
  });

  it("refuses an ingredient that is not in the verified database", () => {
    expect(() => computeNutrition([{ ingredientId: "mystery", grams: 10 }], ingredientDb)).toThrow(/mystery/);
  });

  it("refuses non-positive quantities", () => {
    expect(() => computeNutrition([{ ingredientId: "potato", grams: 0 }], ingredientDb)).toThrow();
  });

  it("scales to servings", () => {
    const one = computeNutrition([{ ingredientId: "potato", grams: 100 }], ingredientDb);
    const four = computeNutrition([{ ingredientId: "potato", grams: 100 }], ingredientDb, 4);
    expect(four.kcal).toBeCloseTo(one.kcal * 4, 5);
  });
});
