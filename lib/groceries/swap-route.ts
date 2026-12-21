import type { Ingredient } from "../domain/types";
import { proposeItemSwap, type Swap, type SwapMeal } from "./swap";

/**
 * The decision behind "suggest a swap for an unavailable item" (spec 011 AC-UNA-01, 02, 04). It takes its reads and its one write as
 * arguments so it can be tested without a database; the route supplies the real ones. The order matters: the item must be the caller's
 * and marked unavailable before any health data is read, and nothing is stored unless the safety check passed for everyone.
 */
export interface SwapDeps {
  /** The caller's own item, only if it is marked unavailable; null for anyone else's item or one that is not unavailable. */
  unavailableItem(itemId: string): Promise<{ ingredientId: string } | null>;
  /** Remaining, not-skipped meals that use the item, with their eaters. null when the plan cannot be read. */
  remainingMeals(itemId: string): Promise<SwapMeal[] | null>;
  ingredients: Record<string, Ingredient>;
  /** Stores the proposal with the server's key (the database refuses it unless the item is unavailable). */
  propose(itemId: string, swap: Swap): Promise<{ ok: true; swapId: string } | { ok: false }>;
}

export type SwapReply =
  | { status: "ok"; swap: { swapId: string; ingredientId: string; name: string; grams: number; reason: string } }
  | { status: "none"; message: string }
  | { status: "not_found" }
  | { status: "try_again" };

export async function proposeForItem(deps: SwapDeps, itemId: string): Promise<SwapReply> {
  try {
    const item = await deps.unavailableItem(itemId);
    if (!item) return { status: "not_found" };
    const meals = await deps.remainingMeals(itemId);
    if (!meals) return { status: "try_again" };
    const r = proposeItemSwap({ meals, unavailableId: item.ingredientId, ingredients: deps.ingredients });
    if (!r.ok) return { status: "none", message: r.message };
    const saved = await deps.propose(itemId, r.swap);
    if (!saved.ok) return { status: "try_again" };
    const { ingredientId, name, grams, reason } = r.swap;
    return { status: "ok", swap: { swapId: saved.swapId, ingredientId, name, grams, reason } };
  } catch {
    return { status: "try_again" };
  }
}
