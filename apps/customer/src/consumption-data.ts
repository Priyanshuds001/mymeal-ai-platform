import { todaysMeals, type MealCard } from "@core/plan-review/screen-view";
import { mealKey } from "@core/plan-review/plan";
import { calculateTargets } from "@core/domain/targets";
import { canConfirmMeal, cookedOther, eatenFigures, type Figures, type Outcome, type PartialShare } from "@core/consumption/confirm";
import { dayIntake, type DayIntake, type LogRow } from "@core/consumption/intake";
import { loadPlan } from "./plan-data";
import { supabase } from "./supabase";

/** One person's side of a meal: what was planned for them, and what they last said they ate. */
export interface EaterState {
  personId: string;
  name: string;
  planned: Figures | null;
  outcome: Outcome;
}

export interface MealState {
  card: MealCard;
  /** The database id of the meal; null when the plan is not saved as rows yet. */
  mealId: string | null;
  status: string;
  /** Null when the buttons may be used; otherwise the plain reason they are off (AC-EAT-01). */
  locked: string | null;
  rated: boolean;
  /** Dishes the cook made that were not planned; null when it was the planned dish or the cook has not logged it. */
  cooked: ReturnType<typeof cookedOther>;
  eaters: EaterState[];
}

export interface PersonDay {
  personId: string;
  name: string;
  goalKcal: number;
  /** The person's daily macro goals in grams, for the Home rings. */
  goals: { proteinG: number; carbsG: number; fatG: number };
  intake: DayIntake;
}

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/** Today's meals with what was served, confirmed and rated, read as the signed-in customer (row-level security applies). */
export async function loadDay() {
  const base = await loadPlan("current");
  const loaded = base.ctx.loaded;
  const now = base.ctx.now();
  if (!loaded || !base.ctx.planId) return { base, meals: [] as MealState[], people: [] as PersonDay[], date: null as string | null };

  const today = todaysMeals(loaded.plan, { now, hasConsent: loaded.hasConsent });
  const rows = await supabase.from("meals").select("id,slot,status").eq("plan_id", base.ctx.planId).eq("slot_date", today.date);
  if (rows.error) throw new Error("meals_unavailable");
  const dbMeals = (rows.data ?? []) as { id: string; slot: string; status: string }[];
  const ids = dbMeals.map((m) => m.id);

  const [logsR, ratingsR, servedR, madeR] = ids.length
    ? await Promise.all([
        supabase.from("consumption_logs").select("meal_id,profile_id,outcome,source,kcal,protein_g,carbs_g,fat_g,logged_at").in("meal_id", ids),
        supabase.from("meal_ratings").select("meal_id").in("meal_id", ids),
        supabase.from("meal_status_events").select("meal_id,created_at").eq("status", "served").in("meal_id", ids),
        supabase.from("visit_logs").select("meal_id,made:log->made").in("meal_id", ids),
      ])
    : [{ data: [], error: null }, { data: [], error: null }, { data: [], error: null }, { data: [], error: null }];
  if (logsR.error || ratingsR.error || servedR.error || madeR.error) throw new Error("confirmations_unavailable");

  const logs: LogRow[] = (logsR.data ?? []).map((l: Record<string, unknown>) => ({
    mealId: String(l.meal_id), profileId: String(l.profile_id), outcome: l.outcome as Outcome, source: l.source as "verified" | "estimated",
    kcal: num(l.kcal), proteinG: num(l.protein_g), carbsG: num(l.carbs_g), fatG: num(l.fat_g), loggedAt: String(l.logged_at),
  }));
  const rated = new Set((ratingsR.data ?? []).map((r: { meal_id: string }) => r.meal_id));
  const made = new Map(((madeR.data ?? []) as { meal_id: string; made: unknown }[]).map((l) => [l.meal_id, l.made]));
  const served = new Map<string, string>();
  for (const e of (servedR.data ?? []) as { meal_id: string; created_at: string }[]) {
    if (!served.has(e.meal_id) || e.created_at > served.get(e.meal_id)!) served.set(e.meal_id, e.created_at);
  }

  const meals: MealState[] = today.meals.map((card) => {
    const db = dbMeals.find((d) => d.slot === card.slot) ?? null;
    const planned = loaded.plan.meals.find((m) => mealKey(m) === card.key);
    const eaters: EaterState[] = card.eaters.map((e) => {
      const n = planned?.nutritionPerPerson[e.personId];
      const mine = logs.filter((l) => db && l.mealId === db.id && l.profileId === e.personId).sort((a, b) => Date.parse(b.loggedAt) - Date.parse(a.loggedAt))[0];
      return { personId: e.personId, name: e.name, planned: n ? { kcal: n.kcal, proteinG: n.proteinG, carbsG: n.carbsG, fatG: n.fatG } : null, outcome: mine?.outcome ?? "unconfirmed" };
    });
    let locked: string | null = null;
    if (eaters.some((e) => !e.planned)) locked = "Nutrition for this meal is not ready yet";
    else if (card.skipped) locked = card.skippedBecause === "paused" ? "Paused" : "Skipped";
    else if (!db) locked = "Your cook has not served this meal yet";
    else {
      const ok = canConfirmMeal(db.status, served.get(db.id) ?? null, now);
      if (!ok.ok) locked = ok.reason;
    }
    return { card, mealId: db?.id ?? null, status: db?.status ?? "scheduled", locked, rated: !!db && rated.has(db.id), cooked: db ? cookedOther(made.get(db.id), card.name) : null, eaters };
  });

  const people: PersonDay[] = loaded.plan.people.map((p) => ({
    personId: p.id,
    name: p.name,
    goalKcal: Math.round(calculateTargets(p).kcal),
    goals: { proteinG: Math.round(calculateTargets(p).proteinG), carbsG: Math.round(calculateTargets(p).carbsG), fatG: Math.round(calculateTargets(p).fatG) },
    intake: dayIntake(logs, p.id, meals.filter((m) => m.mealId && m.eaters.some((e) => e.personId === p.id)).map((m) => m.mealId!)),
  }));
  return { base, meals, people, date: today.date };
}

export type Day = Awaited<ReturnType<typeof loadDay>>;

/** Saves one person's answer through the database function, which repeats every check (AC-EAT-07). */
export async function confirmEater(mealId: string, e: EaterState, outcome: Exclude<Outcome, "unconfirmed">, share?: PartialShare): Promise<{ ok: true } | { ok: false; text: string }> {
  if (!e.planned) return { ok: false, text: "Nutrition for this meal is not ready yet" };
  const f = eatenFigures(e.planned, outcome, share);
  if (!f) return { ok: false, text: "Choose Ate it, Partly or Skipped" };
  const r = await supabase.rpc("confirm_meal", { p_meal: mealId, p_profile: e.personId, p_outcome: outcome, p_kcal: f.kcal, p_protein: f.proteinG, p_carbs: f.carbsG, p_fat: f.fatG });
  if (!r.error) return { ok: true };
  console.warn("confirm_meal failed", r.error.code);
  if (r.error.code === "23514") return { ok: false, text: "This meal cannot be confirmed now. Either your cook has not served it yet, or it was more than 48 hours ago. Ask support if it is wrong." };
  return { ok: false, text: "We could not save that. Nothing was changed. Please try again." };
}
