import type { AiEngine } from "../ai/engine";
import type { Ingredient } from "../domain/types";
import { confirmPlan, recordReview } from "./confirm";
import { indiaToday } from "./cutoff";
import type { DbErrorCode } from "./db-errors";
import type { LoadedPlan } from "./from-rows";
import { findMeal } from "./plan";
import { skipMeal, unskipMeal, validatePause } from "./skip-pause";
import type { SupabasePlanStore } from "./supabase-port";
import { changePortion, swapOptions, type PortionSize, type SwapError, type SwapOption } from "./swap";
import type { Review } from "./types";

/** What the actions need from storage: the Supabase store, or a fake in tests. */
export type ActionStore = Pick<
  SupabasePlanStore,
  "load" | "pauses" | "confirm" | "skipMeal" | "unskipMeal" | "pause" | "endPause" | "chooseSwap" | "setPortion" | "recordReview" | "offerSwaps"
>;

export interface PlanActionDeps {
  /** Acts as the signed-in person. */
  store: ActionStore;
  /** Acts as the server. Only `offerSwaps` is used: offers are written by the server so the customer cannot make one up. */
  admin: Pick<ActionStore, "offerSwaps">;
  engine: AiEngine;
  ingredients: Record<string, Ingredient>;
  now?: () => Date;
}

type Fail<E extends string> = { ok: false; error: E };
type Done = { ok: true } | Fail<string>;

export type OfferedOption = SwapOption & { offerId: string };

/**
 * The plan-review use cases on the real database (spec 006 part 2b). The TypeScript rules run first so the screen can say
 * why; then one database call does the work, and the database checks everything again (it is the final authority).
 */
export function createPlanActions(deps: PlanActionDeps) {
  const { store, admin, engine, ingredients } = deps;
  const now = deps.now ?? (() => new Date());

  const loaded = async (planId: string): Promise<LoadedPlan | null> => store.load(planId);
  const rowOf = (l: LoadedPlan, key: string) => (findMeal(l.plan, key) ? l.mealIds[key] : undefined);

  return {
    deps,

    async confirm(planId: string): Promise<{ ok: true } | { ok: false; error: DbErrorCode | "no_such_plan"; reasons?: string[] }> {
      const l = await loaded(planId);
      if (!l) return { ok: false, error: "no_such_plan" };
      const r = confirmPlan(l.plan, "me", now(), l.hasConsent);
      if (!r.ok) return { ok: false, error: "cannot_confirm", reasons: r.reasons };
      if (!r.record) return { ok: true };
      return store.confirm(planId);
    },

    async skip(planId: string, key: string): Promise<Done> {
      const l = await loaded(planId);
      if (!l) return { ok: false, error: "no_such_plan" };
      const r = skipMeal(l.plan, key, now());
      if (!r.ok) return r;
      const id = rowOf(l, key);
      if (!id) return { ok: false, error: "no_such_meal" };
      return store.skipMeal(id);
    },

    async unskip(planId: string, key: string): Promise<Done> {
      const l = await loaded(planId);
      if (!l) return { ok: false, error: "no_such_plan" };
      const r = unskipMeal(l.plan, key, now(), l.hasConsent);
      if (!r.ok) return r;
      const id = rowOf(l, key);
      if (!id) return { ok: false, error: "no_such_meal" };
      return store.unskipMeal(id);
    },

    async pause(planId: string, range: { start: string; end: string }): Promise<Done> {
      const l = await loaded(planId);
      if (!l) return { ok: false, error: "no_such_plan" };
      const existing = await store.pauses(l.plan.householdId);
      const check = validatePause({ ...range, today: indiaToday(now()), existing });
      if (!check.ok) return check;
      return store.pause(l.plan.householdId, range.start, range.end);
    },

    endPause: (pauseId: string, newEnd: string | null): Promise<Done> => store.endPause(pauseId, newEnd),

    async swapOptions(planId: string, key: string): Promise<{ ok: true; options: OfferedOption[] } | Fail<SwapError | DbErrorCode | "no_such_plan">> {
      const l = await loaded(planId);
      if (!l) return { ok: false, error: "no_such_plan" };
      const r = await swapOptions(l.plan, key, { engine, ingredients, now: now(), hasConsent: l.hasConsent });
      if (!r.ok) return r;
      const id = rowOf(l, key);
      if (!id) return { ok: false, error: "no_such_meal" };
      if (r.options.length === 0) return { ok: true, options: [] };
      const offered = await admin.offerSwaps(id, r.options);
      if (!offered.ok) return offered;
      return { ok: true, options: r.options.map((o, i) => ({ ...o, offerId: offered.offers.find((x) => x.index === i)!.offerId })) };
    },

    /** The database re-checks the offer against the plan as it is now (AC-PLN-38). */
    chooseSwap: (offerId: string): Promise<Done> => store.chooseSwap(offerId),

    async setPortion(planId: string, key: string, personId: string, size: PortionSize): Promise<Done> {
      const l = await loaded(planId);
      if (!l) return { ok: false, error: "no_such_plan" };
      const r = changePortion(l.plan, key, personId, size, { actorId: "me", now: now(), ingredients, hasConsent: l.hasConsent });
      if (!r.ok) return r;
      const id = rowOf(l, key);
      if (!id) return { ok: false, error: "no_such_meal" };
      const changed = findMeal(r.plan, key)!;
      return store.setPortion(id, personId, changed.portions[personId]);
    },

    async review(planId: string, review: Review, reviewerHouseholdId: string | null): Promise<Done> {
      const l = await loaded(planId);
      if (!l) return { ok: false, error: "no_such_plan" };
      const r = recordReview(l.plan, review, reviewerHouseholdId);
      if (!r.ok) return r;
      return store.recordReview(planId, { decision: review.decision, notes: review.notes, seenChangeAt: review.reviewedChangeAt ?? null });
    },
  };
}
