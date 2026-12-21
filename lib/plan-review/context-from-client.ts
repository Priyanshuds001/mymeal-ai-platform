import { RuleBasedEngine } from "../ai/rule-based/engine";
import { sampleIngredients } from "../domain/sample-ingredients";
import { createPlanActions } from "./plan-actions";
import { createSupabasePlanStore, type PlanDb, type StoreResult } from "./supabase-port";
import type { LoadedPlan } from "./from-rows";
import type { Pause } from "./types";

/**
 * The plan the signed-in customer is looking at (spec 006 part 2b, shared with the native apps by spec 012). Who they are comes from the
 * session behind `db`, never from a form. Their plan is the latest one of their household that has left draft.
 *
 * The ingredient list is still the sample list in code: it is generated from migration 0003 and must match the database's ids.
 * The swap engine is the rule-based one (spec 001) until the language-model adapter exists.
 *
 * `offerSwaps` is how swap choices get written. Writing them needs the server key, which only the server holds, so the web app passes
 * a function that uses it directly and a phone passes one that asks the server.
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

export type OfferSwaps = (...args: Parameters<ReturnType<typeof createSupabasePlanStore>["offerSwaps"]>) => Promise<StoreResult<{ offers: { index: number; offerId: string }[] }>>;

const OPEN = ["validated", "pending_dietitian_review", "confirmed", "in_progress", "completed"];

export async function planContextFrom({ db, userId, offerSwaps }: { db: PlanDb; userId: string; offerSwaps: OfferSwaps }): Promise<LiveContext> {
  const store = createSupabasePlanStore({ db, ingredients: sampleIngredients, actorId: userId });
  const actions = createPlanActions({ store, admin: { offerSwaps }, engine: new RuleBasedEngine(), ingredients: sampleIngredients });
  const now = () => new Date();

  const homes = await db.select("households", { owner_id: userId });
  const householdId = (homes.data?.[0]?.id as string | undefined) ?? null;
  if (!householdId) return { actions, loaded: null, planId: null, householdId: null, pauses: [], now };

  const plans = await db.select("meal_plans", { household_id: householdId, status: OPEN }, { column: "created_at", ascending: false });
  const planId = (plans.data?.[0]?.id as string | undefined) ?? null;
  const [loaded, pauses] = await Promise.all([planId ? store.load(planId) : null, store.pauses(householdId)]);
  return { actions, loaded, planId, householdId, pauses, now };
}
