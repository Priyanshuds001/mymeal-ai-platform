import type { MealSlot } from "../ai/types";

/** How much of a day's food each meal carries. */
export const SLOT_SHARE: Record<MealSlot, number> = { breakfast: 0.25, lunch: 0.3, dinner: 0.3, snack: 0.15 };

/** The part of a day's target the given meals should carry: a home that takes lunch and dinner only is not short of a breakfast it never asked for. */
export const shareOf = (slots: Iterable<string>) => [...new Set(slots)].reduce((sum, s) => sum + (SLOT_SHARE[s as MealSlot] ?? 0), 0);
