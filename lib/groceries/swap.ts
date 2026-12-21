import { computeNutrition } from "../domain/nutrition";
import { validateMeal } from "../domain/safety";
import type { Ingredient, Person, RecipeLine } from "../domain/types";
import { categoryOf } from "./list";

export interface Swap {
  ingredientId: string;
  name: string;
  grams: number;
  /** The line the customer sees under the offer. */
  reason: string;
}

export type SwapResult = { ok: true; swap: Swap } | { ok: false; message: string };

const NONE = "No safe swap found. Your cook and our team will be told.";
/** A swap must keep at least this share of the line's protein, and may use at most this many times the quantity. */
const KEEP_PROTEIN = 0.85;
const MAX_SCALE = 2;

/**
 * AC-UNA-02: a substitute for an unavailable ingredient, checked by the safety core (001) against every person who eats the meal.
 * This is a preview: the server re-checks the saved change (AC-UNA-04), and nothing here touches a plan.
 */
export function proposeSwap(input: { lines: RecipeLine[]; unavailableId: string; eaters: Person[]; ingredients: Record<string, Ingredient> }): SwapResult {
  const { lines, unavailableId, eaters, ingredients } = input;
  const old = ingredients[unavailableId];
  const oldLine = lines.find((l) => l.ingredientId === unavailableId);
  if (!old || !oldLine) return { ok: false, message: "That item is not in this meal." };
  const oldProtein = (old.proteinPer100g * oldLine.grams) / 100;
  const oldKcal = (old.kcalPer100g * oldLine.grams) / 100;

  let best: { swap: Swap; gap: number } | null = null;
  for (const cand of Object.values(ingredients)) {
    if (cand.id === unavailableId || categoryOf(cand) !== categoryOf(old)) continue;
    let grams = oldLine.grams;
    if (oldProtein >= 1) {
      if (cand.proteinPer100g <= 0) continue;
      grams = Math.min(Math.ceil((oldLine.grams * old.proteinPer100g) / cand.proteinPer100g / 10) * 10, oldLine.grams * MAX_SCALE);
      if ((cand.proteinPer100g * grams) / 100 < KEEP_PROTEIN * oldProtein) continue;
    }
    const swapped = lines.map((l) => (l.ingredientId === unavailableId ? { ingredientId: cand.id, grams } : l));
    if (!validateMeal({ lines: swapped, eaters, ingredients }).ok) continue;
    const gap = Math.abs((cand.kcalPer100g * grams) / 100 - oldKcal);
    if (!best || gap < best.gap) {
      const protein = Math.round(computeNutrition(swapped, ingredients).proteinG);
      best = { gap, swap: { ingredientId: cand.id, name: cand.name, grams, reason: `Allergen check passed, protein ${protein} g per serving` } };
    }
  }
  return best ? { ok: true, swap: best.swap } : { ok: false, message: NONE };
}
