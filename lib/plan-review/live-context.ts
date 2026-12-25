import { adminClient } from "../supabase/admin";
import type { OfferSwaps } from "./context-from-client";
import { createSupabasePlanStore, planDbFrom } from "./supabase-port";
import { sampleIngredients } from "../domain/sample-ingredients";

/** Writes swap offers with the server key. Used by the phone's server route; a missing key means "try again". */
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
