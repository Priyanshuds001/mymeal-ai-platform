import type { Ingredient, Nutrition, RecipeLine } from "./types";

/** SAF-04: nutrition is computed from ingredient quantities, never taken from AI text. */
export function computeNutrition(
  lines: RecipeLine[],
  db: Record<string, Ingredient>,
  servings = 1,
): Nutrition {
  const total: Nutrition = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fibreG: 0, source: "verified" };
  for (const line of lines) {
    const ing = db[line.ingredientId];
    if (!ing) throw new Error(`Ingredient not in verified database: ${line.ingredientId}`);
    if (!(line.grams > 0)) throw new Error(`Quantity must be positive: ${line.ingredientId}`);
    const f = (line.grams / 100) * servings;
    total.kcal += ing.kcalPer100g * f;
    total.proteinG += ing.proteinPer100g * f;
    total.carbsG += ing.carbsPer100g * f;
    total.fatG += ing.fatPer100g * f;
    total.fibreG += ing.fibrePer100g * f;
  }
  return total;
}
