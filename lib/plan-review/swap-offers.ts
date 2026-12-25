import { planWords } from "./error-words";
import type { LiveContext } from "./context-from-client";

/**
 * The checked alternatives for one meal, drawn for a screen (spec 006 part 2b, shared with the native apps by spec 012).
 * The server writes each offer and gives it an id; the customer sends that id back, so nothing else is trusted (AC-PLN-38).
 * The same function serves the web Meal page and the phone's server route, so both show the same choices in the same words.
 */
export type SwapContext = Pick<LiveContext, "planId" | "loaded" | "actions">;

export interface OptionView {
  offerId: string;
  name: string;
  /** Per eater: calories, and protein, carbs and fat in grams, all worked out from the ingredients (AC-PLN-08). */
  perPerson: { personId: string; name: string; kcal: number; proteinG: number; carbsG: number; fatG: number }[];
}

export type SwapOffersResult = { ok: true; options: OptionView[] } | { ok: false; message: string };

export async function swapOffers(ctx: SwapContext, key: string): Promise<SwapOffersResult> {
  if (!ctx.planId || !ctx.loaded) return { ok: false, message: "You do not have a plan yet." };
  const r = await ctx.actions.swapOptions(ctx.planId, key);
  if (!r.ok) return { ok: false, message: planWords(r.error) };
  const names = new Map(ctx.loaded.plan.people.map((p) => [p.id, p.name]));
  return {
    ok: true,
    options: r.options.map((o) => ({
      offerId: o.offerId,
      name: o.meal.name,
      perPerson: o.meal.personIds.map((id) => {
        const n = o.meal.nutritionPerPerson[id];
        return { personId: id, name: names.get(id) ?? id, kcal: Math.round(n.kcal), proteinG: Math.round(n.proteinG), carbsG: Math.round(n.carbsG), fatG: Math.round(n.fatG) };
      }),
    })),
  };
}
