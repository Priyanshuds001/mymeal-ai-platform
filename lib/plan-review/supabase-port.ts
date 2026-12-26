import type { Ingredient } from "../domain/types";
import { mapDbError, type DbErrorCode } from "./db-errors";
import { fromRows, type LoadedPlan, type PlanRows } from "./from-rows";
import type { SwapOption } from "./swap";
import type { Pause, ReviewDecision } from "./types";

/**
 * Plan review on Supabase (spec 006 part 2b). One method is one database call; the database functions (migrations 0010-0012)
 * stay the final authority and refuse what the rules refuse. A refusal comes back as an error code, never as database text.
 *
 * `PlanDb` is the small slice of the Supabase client this needs, so tests can fake it and the real client is wrapped in `planDbFrom`.
 */
type Row = Record<string, unknown>;
type Result<T> = Promise<{ data: T | null; error: { message: string } | null }>;

export interface PlanDb {
  rpc(fn: string, args: Record<string, unknown>): Result<unknown>;
  /** `where`: a value means equals, an array means "is one of". */
  select(table: string, where?: Record<string, string | string[]>, order?: { column: string; ascending: boolean }): Result<Row[]>;
  insert(table: string, rows: Row[]): Result<Row[]>;
}

/**
 * The slice of a Supabase client this needs. It is written by shape, not borrowed from the library's own types, because the web app and
 * the native apps each install their own copy of the library and the two copies' types do not match each other.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
export interface PlanClient {
  from(table: string): any;
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: any; error: any }>;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export function planDbFrom(client: PlanClient): PlanDb {
  return {
    rpc: async (fn, args) => {
      const r = await client.rpc(fn, args);
      return { data: r.data, error: r.error };
    },
    select: async (table, where = {}, order) => {
      let q = client.from(table).select("*");
      for (const [k, v] of Object.entries(where)) q = Array.isArray(v) ? q.in(k, v) : q.eq(k, v);
      if (order) q = q.order(order.column, { ascending: order.ascending });
      const r = await q;
      return { data: r.data as Row[] | null, error: r.error };
    },
    insert: async (table, rows) => {
      const r = await client.from(table).insert(rows).select();
      return { data: r.data as Row[] | null, error: r.error };
    },
  };
}

export type StoreResult<T = object> = ({ ok: true } & T) | { ok: false; error: DbErrorCode };

export interface PlanStoreDeps {
  db: PlanDb;
  ingredients: Record<string, Ingredient>;
  /** The signed-in person (from the session, never from a form). */
  actorId: string;
}

export function createSupabasePlanStore({ db, ingredients, actorId }: PlanStoreDeps) {
  async function call(fn: string, args: Record<string, unknown>): Promise<StoreResult> {
    try {
      const { error } = await db.rpc(fn, args);
      return error ? { ok: false, error: mapDbError(error) } : { ok: true };
    } catch {
      return { ok: false, error: "save_failed" };
    }
  }

  const rows = async (table: string, where: Record<string, string | string[]>, order?: { column: string; ascending: boolean }): Promise<Row[]> => {
    if (Object.values(where).some((v) => Array.isArray(v) && v.length === 0)) return [];
    const { data, error } = await db.select(table, where, order);
    if (error) throw new Error("plan_unavailable");
    return data ?? [];
  };

  /** AC-PLN-22: the latest check's result, without the note or who made it. Only staff may read the checks themselves. */
  const checkResult = async (planId: string): Promise<Row[]> => {
    const { data, error } = await db.rpc("plan_check_result", { p_plan: planId });
    if (error) throw new Error("plan_unavailable");
    return Array.isArray(data) ? data : [];
  };

  /** AC-PLN-51. A database without 0130 cannot say, and then the earlier 6 pm cut-off is used. */
  const swapTimes = async (planId: string): Promise<PlanRows["swapTimes"]> => {
    const { data, error } = await db.rpc("plan_swap_times", { p_plan: planId });
    return !error && Array.isArray(data) ? data : [];
  };

  return {
    /**
     * null: no such plan, not yours (row-level security shows nothing), or a plan that cannot be read safely (an incomplete profile).
     * Throws `plan_unavailable` when the database itself could not be read, so an outage is never shown as "not found".
     */
    async load(planId: string): Promise<LoadedPlan | null> {
      const [plan] = await rows("meal_plans", { id: planId });
      if (!plan) return null;
      const meals = await rows("meals", { plan_id: planId });
      const recipeIds = [...new Set(meals.map((m) => m.recipe_id as string | null).filter((x): x is string => !!x))];
      const eaters = await rows("meal_eaters", { meal_id: meals.map((m) => m.id as string) });
      const profileIds = [...new Set(eaters.map((e) => e.profile_id as string))];
      const [recipes, recipeLines, profiles, preferences, allergies, reviews, consent, times] = await Promise.all([
        rows("recipes", { id: recipeIds }),
        rows("recipe_ingredients", { recipe_id: recipeIds }),
        rows("health_profiles", { id: profileIds }),
        rows("food_preferences", { profile_id: profileIds }),
        rows("allergies", { profile_id: profileIds }),
        checkResult(planId),
        rows("consent_records", { profile_id: profileIds }),
        swapTimes(planId),
      ]);
      const latest = new Map<string, { seq: number; action: string }>();
      for (const c of consent) {
        const id = c.profile_id as string;
        const seq = Number(c.seq);
        if (!latest.has(id) || latest.get(id)!.seq < seq) latest.set(id, { seq, action: c.action as string });
      }
      const found: PlanRows = {
        plan: plan as unknown as PlanRows["plan"],
        meals: meals as unknown as PlanRows["meals"],
        recipes: recipes as unknown as PlanRows["recipes"],
        recipeLines: recipeLines as unknown as PlanRows["recipeLines"],
        eaters: eaters as unknown as PlanRows["eaters"],
        profiles: profiles as unknown as PlanRows["profiles"],
        preferences: preferences as unknown as PlanRows["preferences"],
        allergies: allergies as unknown as PlanRows["allergies"],
        reviews: reviews as unknown as PlanRows["reviews"],
        swapTimes: times,
        consentGiven: [...latest].filter(([, v]) => v.action === "given").map(([id]) => id),
      };
      try {
        return fromRows(found, ingredients);
      } catch {
        return null;
      }
    },

    async pauses(householdId: string): Promise<Pause[]> {
      const list = await rows("service_pauses", { household_id: householdId });
      return list.filter((p) => !p.cancelled_at).map((p) => ({ id: p.id as string, start: p.start_date as string, end: p.end_date as string }));
    },

    confirm: (planId: string) => call("confirm_plan", { p_plan: planId }),
    skipMeal: (mealId: string) => call("skip_meal", { p_meal: mealId }),
    unskipMeal: (mealId: string) => call("unskip_meal", { p_meal: mealId }),
    pause: (householdId: string, start: string, end: string) => call("pause_service", { p_household: householdId, p_start: start, p_end: end }),
    endPause: (pauseId: string, newEnd: string | null) => call("end_pause", { p_pause: pauseId, p_new_end: newEnd }),
    /** The database uses one sentence for every "too late"; a swap closes later than the rest (AC-PLN-51), so it gets its own words. */
    async chooseSwap(offerId: string): Promise<StoreResult> {
      const r = await call("choose_swap", { p_offer: offerId });
      return !r.ok && r.error === "after_cutoff" ? { ok: false, error: "too_late_to_swap" } : r;
    },
    setPortion: (mealId: string, profileId: string, portion: number) => call("set_portion", { p_meal: mealId, p_profile: profileId, p_portion: portion }),

    /** AC-PLN-36: one row. The reviewer's time is set by the database (migration 0012); the plan version they saw is checked there. */
    async recordReview(planId: string, review: { decision: ReviewDecision; notes?: string; seenChangeAt: string | null }): Promise<StoreResult> {
      try {
        const { error } = await db.insert("dietitian_reviews", [
          { plan_id: planId, reviewer_id: actorId, decision: review.decision, notes: review.notes ?? null, reviewed_change_at: review.seenChangeAt },
        ]);
        return error ? { ok: false, error: mapDbError(error) } : { ok: true };
      } catch {
        return { ok: false, error: "save_failed" };
      }
    },

    /**
     * AC-PLN-38. Server side, with the admin client: each option the safety core already passed is sent in ONE call
     * (`offer_swaps`), which writes the recipes, their ingredient lines and the offers in one transaction. The customer gets only
     * offer ids back, and `choose_swap` accepts nothing else.
     */
    async offerSwaps(mealId: string, options: Pick<SwapOption, "meal">[]): Promise<StoreResult<{ offers: { index: number; offerId: string }[] }>> {
      if (options.length === 0) return { ok: true, offers: [] };
      try {
        const { data, error } = await db.rpc("offer_swaps", {
          p_meal: mealId,
          p_options: options.map(({ meal }) => ({
            portions: meal.portions,
            recipe: {
              name: meal.name, method: meal.method, prep_minutes: meal.prepMinutes, oil_level: meal.oilLevel, spice: meal.spice,
              packed: meal.packed, engine_version: meal.engineVersion, prompt_version: meal.promptVersion,
              lines: meal.lines.map((l) => ({ ingredient_id: l.ingredientId, grams: l.grams })),
            },
          })),
        });
        if (error) return { ok: false, error: mapDbError(error) };
        if (!Array.isArray(data) || data.length !== options.length || data.some((id) => typeof id !== "string")) return { ok: false, error: "save_failed" };
        return { ok: true, offers: (data as string[]).map((offerId, index) => ({ index, offerId })) };
      } catch {
        return { ok: false, error: "save_failed" };
      }
    },

    /**
     * AC-PLN-40. Server side, with the admin client: the plan the safety core passed (see `toSavePayload`), saved in ONE call and
     * one transaction. The database stamps each meal's `checked_at` itself.
     */
    async savePlan(payload: Record<string, unknown>): Promise<StoreResult<{ planId: string }>> {
      try {
        const { data, error } = await db.rpc("save_generated_plan", { p: payload });
        if (error) return { ok: false, error: mapDbError(error) };
        return typeof data === "string" ? { ok: true, planId: data } : { ok: false, error: "save_failed" };
      } catch {
        return { ok: false, error: "save_failed" };
      }
    },
  };
}

export type SupabasePlanStore = ReturnType<typeof createSupabasePlanStore>;
