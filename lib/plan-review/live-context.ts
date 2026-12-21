import { requireCustomer } from "../auth/current-user";
import { RuleBasedEngine } from "../ai/rule-based/engine";
import { sampleIngredients } from "../domain/sample-ingredients";
import { adminClient } from "../supabase/admin";
import { userClient } from "../supabase/server";
import { createPlanActions } from "./plan-actions";
import { createSupabasePlanStore, planDbFrom, type StoreResult } from "./supabase-port";
import type { LoadedPlan } from "./from-rows";
import type { Pause } from "./types";

/**
 * The plan the signed-in customer is looking at, on the real database (spec 006 part 2b). Who they are comes from the
 * session, never from a form. Their plan is the latest one of their household that has left draft.
 *
 * The ingredient list is still the sample list in code: it is generated from migration 0003 and must match the database's ids.
 * The swap engine is the rule-based one (spec 001) until the language-model adapter exists.
 */
export interface LiveContext {
  actions: ReturnType<typeof createPlanActions>;
  /** Null when the household has no plan yet. */
  loaded: LoadedPlan | null;
  planId: string | null;
  householdId: string | null;
  pauses: Pause[];
  now: () => Date;
}

const OPEN = ["validated", "pending_dietitian_review", "confirmed", "in_progress", "completed"];

export async function liveContext(): Promise<LiveContext> {
  const me = await requireCustomer();
  const client = await userClient();
  const store = createSupabasePlanStore({ db: planDbFrom(client), ingredients: sampleIngredients, actorId: me.id });

  const admin = {
    offerSwaps: async (...args: Parameters<typeof store.offerSwaps>): Promise<StoreResult<{ offers: { index: number; offerId: string }[] }>> => {
      try {
        const s = createSupabasePlanStore({ db: planDbFrom(adminClient()), ingredients: sampleIngredients, actorId: me.id });
        return await s.offerSwaps(...args);
      } catch {
        // the server key is not set up: nothing is offered, and the customer is told to try again
        return { ok: false, error: "save_failed" };
      }
    },
  };
  const actions = createPlanActions({ store, admin, engine: new RuleBasedEngine(), ingredients: sampleIngredients });

  const { data: homes } = await client.from("households").select("id").eq("owner_id", me.id).limit(1);
  const householdId = (homes?.[0]?.id as string | undefined) ?? null;
  if (!householdId) return { actions, loaded: null, planId: null, householdId: null, pauses: [], now: () => new Date() };

  const { data: plans } = await client
    .from("meal_plans")
    .select("id, status")
    .eq("household_id", householdId)
    .in("status", OPEN)
    .order("created_at", { ascending: false })
    .limit(1);
  const planId = (plans?.[0]?.id as string | undefined) ?? null;
  const [loaded, pauses] = await Promise.all([planId ? store.load(planId) : null, store.pauses(householdId)]);
  return { actions, loaded, planId, householdId, pauses, now: () => new Date() };
}
