import { loadPlanLimits } from "../domain/load-limits";
import { requireCustomer } from "../auth/current-user";
import { adminClient } from "../supabase/admin";
import { userClient } from "../supabase/server";
import { planContextFrom, type LiveContext, type OfferSwaps } from "./context-from-client";
import { createSupabasePlanStore, planDbFrom } from "./supabase-port";
import { sampleIngredients } from "../domain/sample-ingredients";

export type { LiveContext } from "./context-from-client";

/**
 * The plan the signed-in customer is looking at, for the web app (spec 006 part 2b). The person comes from the session cookie.
 * Swap offers are written with the server key; if it is not set up, nothing is offered and the customer is told to try again.
 */
export async function liveContext(): Promise<LiveContext> {
  const me = await requireCustomer();
  const client = await userClient();
  await loadPlanLimits(client);
  return planContextFrom({ db: planDbFrom(client), userId: me.id, offerSwaps: serverOfferSwaps(me.id) });
}

/** Writes swap offers with the server key. Used by the web pages and by the phone's server route; a missing key means "try again". */
export function serverOfferSwaps(userId: string): OfferSwaps {
  return async (...args) => {
    try {
      const s = createSupabasePlanStore({ db: planDbFrom(adminClient()), ingredients: sampleIngredients, actorId: userId });
      return await s.offerSwaps(...args);
    } catch {
      return { ok: false, error: "save_failed" };
    }
  };
}
