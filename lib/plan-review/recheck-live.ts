import { sampleIngredients } from "../domain/sample-ingredients";
import { adminClient } from "../supabase/admin";
import { indiaToday } from "./cutoff";
import { recheckHeld } from "./recheck";
import { createSupabasePlanStore, planDbFrom } from "./supabase-port";

/**
 * Spec 029 on the real database, with the server key: only the server may mark a meal as checked. The caller passes a household it
 * has already proved the person may act for. Throws when the database cannot be read, and then nothing further is released.
 */
export async function recheckHousehold(householdId: string): Promise<{ released: number; held: number }> {
  const client = adminClient();
  const db = planDbFrom(client);
  const store = createSupabasePlanStore({ db, ingredients: sampleIngredients, actorId: "" });
  const rows = async (table: string, where: Record<string, string | string[]>) => {
    const { data, error } = await db.select(table, where);
    if (error) throw new Error("plan_unavailable");
    return data ?? [];
  };

  return recheckHeld(householdId, {
    ingredients: sampleIngredients,
    today: () => indiaToday(new Date()),
    stamp: async (id) => {
      const { data, error } = await client.rpc("household_health_stamp", { p_household: id });
      if (error || typeof data !== "string") throw new Error("plan_unavailable");
      return data;
    },
    flaggedPlans: async (id) =>
      (await rows("meal_plans", { household_id: id, status: ["confirmed", "in_progress"] })).filter((p) => Number(p.open_unsafe_flags) > 0).map((p) => p.id as string),
    load: (planId) => store.load(planId),
    closedMeals: async (planId) =>
      new Set((await rows("meals", { plan_id: planId, status: ["served", "confirmed_eaten", "partially_eaten", "unconfirmed", "skipped"] })).map((m) => m.id as string)),
    release: async (id, stamp, planId, meals) => {
      const { data, error } = await client.rpc("release_checked_meals", { p_household: id, p_stamp: stamp, p_plan: planId, p_meals: meals });
      if (error?.code === "23514") return "stale";
      if (error) throw new Error("save_failed");
      return Number(data);
    },
    // AC-RCK-11. A refusal is written once a day for a meal, not every time Home is opened.
    log: async (planId, entries) => {
      if (!entries.length) return;
      const since = `${indiaToday(new Date())}T00:00:00+05:30`;
      const seen = new Set(
        (await rows("validation_log", { plan_id: planId, outcome: "blocked" }))
          .filter((r) => Date.parse(r.created_at as string) >= Date.parse(since))
          .map((r) => (r.detail as { meal_id?: string } | null)?.meal_id),
      );
      const fresh = entries.filter((e) => e.outcome === "passed" || !seen.has(e.mealId));
      if (!fresh.length) return;
      const { error } = await db.insert("validation_log", fresh.map((e) => ({
        plan_id: planId, rule_id: e.rule, outcome: e.outcome, ingredient: e.ingredientId ?? null,
        detail: { meal_id: e.mealId, date: e.date, slot: e.slot, source: "recheck" },
      })));
      if (error) throw new Error("save_failed");
    },
  });
}
