import { calculateTargets } from "@core/domain/targets";
import { indiaToday } from "@core/plan-review/cutoff";
import { cookedOther, type Outcome } from "@core/consumption/confirm";
import type { LogRow } from "@core/consumption/intake";
import { weekDates, type DayFacts, type Goals } from "@core/consumption/nutrition";
import { loadPlan } from "./plan-data";
import { supabase } from "./supabase";

export interface NutritionPerson {
  personId: string;
  name: string;
  goals: Goals;
  /** The person's meals for each of the last `HISTORY_DAYS` days, oldest first. */
  days: DayFacts[];
}

export const HISTORY_DAYS = 28;
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/**
 * What the Nutrition and Meal history screens need: each person's goals and meals for the last 28 days, and every confirmation for those
 * meals (spec 009 part C). Read as the signed-in customer, so row-level security applies; nothing is written. A person's meals are the
 * slots they eat at home (their `member_meals`); a person with none listed is treated as eating all four.
 */
export async function loadNutrition() {
  const base = await loadPlan();
  const loaded = base.ctx.loaded;
  const householdId = base.ctx.householdId;
  const today = indiaToday(base.ctx.now());
  if (!loaded || !householdId) return { people: [] as NutritionPerson[], logs: [] as LogRow[], today };

  const dates = weekDates(today, HISTORY_DAYS);
  const plans = await supabase.from("meal_plans").select("id").eq("household_id", householdId)
    // drafts and replaced plans are not meals anyone was given, so they must not be counted
    .in("status", ["validated", "pending_dietitian_review", "confirmed", "in_progress", "completed"]);
  if (plans.error) throw new Error("plans_unavailable");
  const planIds = (plans.data ?? []).map((p: { id: string }) => p.id);

  const people = loaded.plan.people;
  const [mealsR, eatsR] = await Promise.all([
    planIds.length ? supabase.from("meals").select("id,slot,slot_date,recipe_id").in("plan_id", planIds).gte("slot_date", dates[0]).lte("slot_date", today) : Promise.resolve({ data: [], error: null }),
    supabase.from("member_meals").select("profile_id,meal_slot,eats_at_home").in("profile_id", people.map((p) => p.id)),
  ]);
  if (mealsR.error || eatsR.error) throw new Error("meals_unavailable");
  const meals = (mealsR.data ?? []) as { id: string; slot: string; slot_date: string; recipe_id: string | null }[];

  const recipeIds = [...new Set(meals.map((m) => m.recipe_id).filter((r): r is string => !!r))];
  const ids = meals.map((m) => m.id);
  const [recipesR, logsR, madeR] = await Promise.all([
    recipeIds.length ? supabase.from("recipes").select("id,name").in("id", recipeIds) : Promise.resolve({ data: [], error: null }),
    ids.length ? supabase.from("consumption_logs").select("meal_id,profile_id,outcome,source,kcal,protein_g,carbs_g,fat_g,logged_at").in("meal_id", ids) : Promise.resolve({ data: [], error: null }),
    ids.length ? supabase.from("visit_logs").select("meal_id,made:log->made").in("meal_id", ids) : Promise.resolve({ data: [], error: null }),
  ]);
  if (recipesR.error || logsR.error || madeR.error) throw new Error("confirmations_unavailable");
  const dish = new Map((recipesR.data ?? []).map((r: { id: string; name: string }) => [r.id, r.name]));
  const made = new Map(((madeR.data ?? []) as { meal_id: string; made: unknown }[]).map((l) => [l.meal_id, l.made]));
  // history names what was cooked, which can differ from the plan (AC-EAT-28)
  const dishOf = (m: { id: string; recipe_id: string | null }) => {
    const planned = m.recipe_id ? dish.get(m.recipe_id) ?? null : null;
    const other = cookedOther(made.get(m.id), planned ?? "");
    return other?.instead ? other.dishes.join(", ") : planned;
  };
  const eats = (eatsR.data ?? []) as { profile_id: string; meal_slot: string; eats_at_home: boolean }[];

  const logs: LogRow[] = (logsR.data ?? []).map((l: Record<string, unknown>) => ({
    mealId: String(l.meal_id), profileId: String(l.profile_id), outcome: l.outcome as Outcome, source: l.source as "verified" | "estimated",
    kcal: num(l.kcal), proteinG: num(l.protein_g), carbsG: num(l.carbs_g), fatG: num(l.fat_g), loggedAt: String(l.logged_at),
  }));

  const result: NutritionPerson[] = people.map((p) => {
    const mine = eats.filter((e) => e.profile_id === p.id);
    const eatsSlot = (slot: string) => (mine.length === 0 ? true : mine.some((e) => e.meal_slot === slot && e.eats_at_home));
    const t = calculateTargets(p);
    return {
      personId: p.id,
      name: p.name,
      goals: { kcal: Math.round(t.kcal), proteinG: Math.round(t.proteinG), carbsG: Math.round(t.carbsG), fatG: Math.round(t.fatG) },
      days: dates.map((date) => ({
        date,
        meals: meals.filter((m) => m.slot_date === date && eatsSlot(m.slot)).map((m) => ({ mealId: m.id, slot: m.slot, dish: dishOf(m) })),
      })),
    };
  });
  return { people: result, logs, today };
}

export type NutritionData = Awaited<ReturnType<typeof loadNutrition>>;
