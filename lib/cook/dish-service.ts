/** Spec 016 AC-CKR-11: what the dishes route does, with the database passed in. Server only. */
import { DISHES } from "../ai/rule-based/dishes";
import type { MealSlot } from "../ai/types";
import { computeNutrition } from "../domain/nutrition";
import { sampleIngredients } from "../domain/sample-ingredients";
import { checkDish, suggestDishes, type Eater } from "./dish-check";

export type DishRow = { dish: string; profileId: string; ok: boolean; reason: string | null };
export type Idea = { name: string; method: string; kcal: number; proteinG: number; carbsG: number; fatG: number; fibreG: number };
export type CookVisitFacts = { householdId: string; day: string; slot: MealSlot; planned: string | null };
export type DishPort = {
  /** null when the visit is not this cook's */
  visit(mealId: string): Promise<CookVisitFacts | null>;
  eaters(householdId: string, day: string, slot: string): Promise<Eater[]>;
  /** replaces what was recorded for these dishes of this meal */
  store(mealId: string, dishes: string[], rows: DishRow[]): Promise<void>;
};
export type DishReply =
  | { status: "ok"; suggestions?: Idea[]; results: { dish: string; profileId: string; ok: boolean | null; reason: string | null }[] }
  | { status: "bad_request" }
  | { status: "not_yours" };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function idea(name: string): Idea {
  const d = DISHES.find((x) => x.name === name)!;
  const n = computeNutrition(d.lines, sampleIngredients);
  return { name, method: d.method, kcal: Math.round(n.kcal), proteinG: Math.round(n.proteinG), carbsG: Math.round(n.carbsG), fatG: Math.round(n.fatG), fibreG: Math.round(n.fibreG) };
}

export async function cookDishes(port: DishPort, body: unknown): Promise<DishReply> {
  const b = (typeof body === "object" && body !== null ? body : {}) as { mealId?: unknown; turn?: unknown; check?: unknown };
  const check = b.check ?? [];
  if (typeof b.mealId !== "string" || !UUID.test(b.mealId) || !Array.isArray(check) || check.length > 40 || !check.every((d) => typeof d === "string" && d.length <= 80))
    return { status: "bad_request" };
  const turn = typeof b.turn === "number" && Number.isInteger(b.turn) && b.turn >= 0 ? b.turn : null;
  const visit = await port.visit(b.mealId);
  if (!visit) return { status: "not_yours" };
  const eaters = await port.eaters(visit.householdId, visit.day, visit.slot);
  const ideas = turn === null ? null : suggestDishes(visit.slot, eaters, { skip: visit.planned ?? undefined, turn });
  const dishes = [...new Set([...(check as string[]).map((d) => d.trim()), ...(ideas ?? [])])];
  // the planned dish was checked by its ingredients when the plan was made, so words in its name decide nothing
  const isPlanned = (dish: string) => dish.toLowerCase() === visit.planned?.toLowerCase();
  const results = dishes.flatMap((dish) => (checkDish(dish, eaters, isPlanned(dish)) ?? []).map((r) => ({ dish, ...r })));
  const rows = results.flatMap((r) => (r.ok === null ? [] : [{ ...r, dish: r.dish.toLowerCase(), ok: r.ok }]));
  await port.store(b.mealId, dishes.map((d) => d.toLowerCase()), rows);
  return { status: "ok", ...(ideas ? { suggestions: ideas.map(idea) } : {}), results };
}
