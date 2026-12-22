"use server";

import { revalidatePath } from "next/cache";
import { loadPlanLimits } from "@/lib/domain/load-limits";
import { planContextFrom } from "@/lib/plan-review/context-from-client";
import { serverOfferSwaps } from "@/lib/plan-review/live-context";
import { planDbFrom } from "@/lib/plan-review/supabase-port";
import { swapOffers } from "@/lib/plan-review/swap-offers";
import { plainError } from "@/lib/admin/screens/port";
import { adminClient } from "@/lib/supabase/admin";
import { signedIn } from "./load";

export type ChoiceMeal = { mealId: string; planId: string; day: string; slot: string; dish: string; sent: string[] | null; chosen: string | null };
export type Dish = { offerId: string; name: string };

/**
 * AC-CHO-01 (spec 023): the other dishes this home could have for one meal, from the same safety rules the customer's "Change" uses.
 * The database says first whether this person may work on the home and whether the meal can still change. Only dish names and offer ids
 * leave the server.
 */
export async function findDishes(householdId: string, mealId: string): Promise<{ options?: Dish[]; error?: string }> {
  const s = await signedIn();
  const allowed = await s.db.rpc("admin_choice_meals", { p_household: householdId });
  if (allowed.error) return { error: plainError(allowed.error) };
  const meal = ((allowed.data ?? []) as ChoiceMeal[]).find((m) => m.mealId === mealId);
  if (!meal) return { error: "That meal can no longer be changed." };
  try {
    const db = adminClient();
    const home = await db.from("households").select("owner_id").eq("id", householdId).single();
    if (home.error) return { error: "The home could not be read." };
    await loadPlanLimits(db);
    const ctx = await planContextFrom({ db: planDbFrom(db), userId: home.data.owner_id as string, offerSwaps: serverOfferSwaps(s.me.id), planId: meal.planId });
    const key = ctx.planId === meal.planId && ctx.loaded ? Object.entries(ctx.loaded.mealIds).find(([, id]) => id === mealId)?.[0] : undefined;
    if (!key) return { error: "That meal can no longer be changed." };
    const found = await swapOffers(ctx, key);
    if (!found.ok) return { error: found.message };
    return { options: found.options.map((o) => ({ offerId: o.offerId, name: o.name })) };
  } catch {
    return { error: "The dishes could not be worked out. Please try again." };
  }
}

/** A person presses send: nothing goes to a family on its own. */
export async function sendDishes(mealId: string, offerIds: string[]): Promise<{ error?: string }> {
  const s = await signedIn();
  const { error } = await s.db.rpc("admin_send_dish_choices", { p_meal: mealId, p_offers: offerIds });
  if (error) return { error: error.message?.startsWith("choose ") ? error.message[0].toUpperCase() + error.message.slice(1) : plainError(error) };
  revalidatePath("/admin", "layout");
  return {};
}
