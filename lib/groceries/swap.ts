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

interface Candidate {
  swap: Swap;
  gap: number;
}

/** Every substitute that passes for everyone who eats the meal, or the reason there is none to look for. */
function candidatesFor(input: { lines: RecipeLine[]; unavailableId: string; eaters: Person[]; ingredients: Record<string, Ingredient> }): { error: string } | { list: Candidate[] } {
  const { lines, unavailableId, eaters, ingredients } = input;
  const old = ingredients[unavailableId];
  const oldLine = lines.find((l) => l.ingredientId === unavailableId);
  if (!old || !oldLine) return { error: "That item is not in this meal." };
  const oldProtein = (old.proteinPer100g * oldLine.grams) / 100;
  const oldKcal = (old.kcalPer100g * oldLine.grams) / 100;

  const list: Candidate[] = [];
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
    const protein = Math.round(computeNutrition(swapped, ingredients).proteinG);
    list.push({ gap, swap: { ingredientId: cand.id, name: cand.name, grams, reason: `Allergen check passed, protein ${protein} g per serving` } });
  }
  return { list };
}

/**
 * AC-UNA-02: a substitute for an unavailable ingredient, checked by the safety core (001) against every person who eats the meal.
 * This is a preview: the server re-checks the saved change (AC-UNA-04), and nothing here touches a plan.
 */
export function proposeSwap(input: { lines: RecipeLine[]; unavailableId: string; eaters: Person[]; ingredients: Record<string, Ingredient> }): SwapResult {
  const r = candidatesFor(input);
  if ("error" in r) return { ok: false, message: r.error };
  const best = r.list.reduce<Candidate | null>((b, c) => (!b || c.gap < b.gap ? c : b), null);
  return best ? { ok: true, swap: best.swap } : { ok: false, message: NONE };
}

/** One remaining meal that uses the item: its recipe lines per serving, everyone who eats it, and how many servings are cooked. */
export interface SwapMeal {
  lines: RecipeLine[];
  eaters: Person[];
  servings: number;
}

/**
 * A grocery item is bought once for the whole week, so its replacement must be safe in every remaining meal that uses it. The same
 * substitute has to pass in each meal for each person; the grams are the sum over the meals, scaled by servings. The server runs this
 * (it holds the health data) and the database re-checks the household's health details again when the swap is used.
 */
export function proposeItemSwap(input: { meals: SwapMeal[]; unavailableId: string; ingredients: Record<string, Ingredient> }): SwapResult {
  const { unavailableId, ingredients } = input;
  const meals = input.meals.filter((m) => m.lines.some((l) => l.ingredientId === unavailableId));
  if (meals.length === 0) return { ok: false, message: "That item is not in this week's remaining meals." };

  let common: Map<string, { grams: number; gap: number; swap: Swap }> | null = null;
  for (const m of meals) {
    const r = candidatesFor({ lines: m.lines, unavailableId, eaters: m.eaters, ingredients });
    if ("error" in r) return { ok: false, message: r.error };
    const here = new Map<string, { grams: number; gap: number; swap: Swap }>();
    for (const c of r.list) {
      const before = common?.get(c.swap.ingredientId);
      if (common && !before) continue;
      here.set(c.swap.ingredientId, { grams: (before?.grams ?? 0) + Math.ceil(c.swap.grams * m.servings), gap: (before?.gap ?? 0) + c.gap, swap: before?.swap ?? c.swap });
    }
    common = here;
    if (common.size === 0) return { ok: false, message: NONE };
  }
  const best = [...(common ?? new Map()).values()].reduce<{ grams: number; gap: number; swap: Swap } | null>((b, c) => (!b || c.gap < b.gap ? c : b), null);
  return best ? { ok: true, swap: { ...best.swap, grams: best.grams } } : { ok: false, message: NONE };
}
