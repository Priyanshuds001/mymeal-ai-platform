import { allergiesInText } from "../onboarding/allergens";
import { withWritten } from "../onboarding/conditions";
import { paceToKg } from "../onboarding/member";
import type { Pace } from "../onboarding/types";
import type { Defaults, FastingDay, InputCheck, MealSlot, OilLevel, Spice } from "../ai/types";
import { computeNutrition } from "../domain/nutrition";
import type { Activity, Diet, Ingredient, Person, RecipeLine, Severity, Sex } from "../domain/types";
import { ageFromBirthDate, toDomainGoal } from "../onboarding/member";
import { daysBetween, parseIsoDate } from "../onboarding/dates";
import { mealKey } from "./plan";
import type { PlanMeal, Review, ReviewDecision, ReviewPlan, ReviewStatus } from "./types";

/**
 * The rows the database holds for one plan (the columns this module reads, not the whole tables), and the rule that turns them into
 * a `ReviewPlan`. Pure: the adapter fetches the rows, this decides what they mean, so the screens and the database agree (AC-PLN-39).
 * Nutrition is never read from the database: it is recomputed from the ingredient lines (SAF-04).
 */
export interface PlanRows {
  plan: {
    id: string;
    household_id: string;
    start_date: string;
    status: string;
    medical_flag: boolean;
    last_change_at: string | null;
    confirmed_at: string | null;
    confirmed_by: string | null;
    held_from?: "confirmed" | "in_progress" | null;
    /** A count: the server sets it when a safety check failed and nobody has cleared it. */
    open_unsafe_flags: number;
    engine_version: string;
    prompt_version: string;
    defaults: Defaults;
    skipped_members: InputCheck["skipped"];
    reasons: string[];
    fasting: FastingDay[];
  };
  /** When each meal can last be swapped (`plan_swap_times`). A meal not listed uses the 6 pm cut-off. */
  swapTimes?: { meal_id: string; closes_at: string | null }[];
  meals: {
    id: string;
    recipe_id: string | null;
    slot_date: string;
    slot: MealSlot;
    status: string;
    skip_reason: "skipped" | "paused" | null;
    checked_at: string | null;
    changed_after_confirm: boolean;
    engine_version: string;
    prompt_version: string;
  }[];
  recipes: { id: string; name: string; method: string | null; prep_minutes: number | null; oil_level: OilLevel; spice: Spice; packed: boolean }[];
  recipeLines: { recipe_id: string; ingredient_id: string; grams: number }[];
  eaters: { meal_id: string; profile_id: string; portion: number }[];
  profiles: {
    id: string;
    name: string;
    sex: Sex | null;
    birth_date: string | null;
    age_years?: number | null;
    height_cm: number | null;
    weight_kg: number | null;
    target_weight_kg: number | null;
    goal: string | null;
    pace_kg_per_week: number | null;
    pace?: string | null;
    activity: Activity | null;
    diet: Diet | null;
    conditions: string[];
    unmapped_conditions: string[];
    dislikes?: string[] | null;
    medicines?: string[] | null;
    pregnant: boolean;
    breastfeeding: boolean;
    health_changed_at: string | null;
  }[];
  /** food_preferences: the household's dislikes, saved under the account holder. */
  preferences?: { profile_id: string; dislikes: string[] | null }[];
  allergies: { profile_id: string; allergen: string; severity: Severity; typed: boolean; confirmed: boolean }[];
  /** From `plan_check_result`: never the reviewer's note or name. */
  reviews: { decision: ReviewDecision; created_at: string; reviewed_change_at: string | null }[];
  /** Profile ids whose latest consent record is "given". */
  consentGiven: string[];
}

export interface LoadedPlan {
  plan: ReviewPlan;
  hasConsent: (profileId: string) => boolean;
  /** `mealKey` -> the meal's row id, so a screen's key finds the right row (and a changed plan finds none). */
  mealIds: Record<string, string>;
}

const STATUSES: ReviewStatus[] = ["validated", "pending_dietitian_review", "confirmed", "in_progress", "completed", "rejected"];

function person(p: PlanRows["profiles"][number], allergies: PlanRows["allergies"], startDate: string, preferences: NonNullable<PlanRows["preferences"]>): Person {
  if (!p.sex || (!p.birth_date && p.age_years == null) || p.height_cm === null || p.weight_kg === null || !p.goal || !p.activity || !p.diet) {
    throw new Error(`${p.name}'s profile is incomplete, so this plan cannot be read`);
  }
  // Onboarding accepts a birth date or an age in years (the phone asks for age), so a profile with only an age is complete.
  const age = p.birth_date ? ageFromBirthDate(p.birth_date, startDate) : (p.age_years ?? null);
  if (age === null) throw new Error(`${p.name}'s profile is incomplete, so this plan cannot be read`);
  const mine = allergies.filter((a) => a.profile_id === p.id);
  const homeDislikes = preferences.filter((x) => x.profile_id === p.id).flatMap((x) => x.dislikes ?? []);
  const written = allergiesInText([...new Set([...(p.unmapped_conditions ?? []), ...(p.dislikes ?? []), ...homeDislikes])]);
  return {
    id: p.id,
    name: p.name,
    sex: p.sex,
    ageYears: age,
    heightCm: p.height_cm,
    weightKg: p.weight_kg,
    targetWeightKg: p.target_weight_kg ?? p.weight_kg,
    goal: toDomainGoal(p.goal as Parameters<typeof toDomainGoal>[0]),
    paceKgPerWeek: paceOf(p),
    activity: p.activity,
    diet: p.diet,
    allergies: [...mine.filter((a) => a.confirmed).map((a) => ({ allergen: a.allergen, severity: a.severity })), ...written.allergens.map((allergen) => ({ allergen, severity: "severe" as const }))],
    unmappedAllergies: [...mine.filter((a) => !a.confirmed).map((a) => a.allergen), ...written.unknown],
    conditions: withWritten(p.conditions, p.unmapped_conditions ?? []),
    unmappedConditions: p.unmapped_conditions,
    medicines: p.medicines ?? [],
    pregnant: p.pregnant,
    breastfeeding: p.breastfeeding,
  };
}

export function fromRows(rows: PlanRows, ingredients: Record<string, Ingredient>): LoadedPlan {
  const { plan: row } = rows;
  if (!STATUSES.includes(row.status as ReviewStatus)) throw new Error(`A plan that is ${row.status} cannot be reviewed`);
  const start = parseIsoDate(row.start_date);
  if (!start) throw new Error("The plan has no valid start date");

  const recipes = new Map(rows.recipes.map((r) => [r.id, r]));
  const eatersByMeal = new Map<string, PlanRows["eaters"]>();
  for (const e of rows.eaters) eatersByMeal.set(e.meal_id, [...(eatersByMeal.get(e.meal_id) ?? []), e]);
  const profiles = new Map(rows.profiles.map((p) => [p.id, p]));

  const swapTimes = new Map((rows.swapTimes ?? []).map((t) => [t.meal_id, t.closes_at]));
  const mealIds: Record<string, string> = {};
  const meals: PlanMeal[] = rows.meals.map((m) => {
    const recipe = m.recipe_id ? recipes.get(m.recipe_id) : undefined;
    if (!recipe) throw new Error("A meal has no recipe, so this plan cannot be read");
    const lines: RecipeLine[] = rows.recipeLines.filter((l) => l.recipe_id === recipe.id).map((l) => ({ ingredientId: l.ingredient_id, grams: l.grams }));
    const eaters = eatersByMeal.get(m.id) ?? [];
    const portions = Object.fromEntries(eaters.map((e) => [e.profile_id, e.portion]));
    const total = eaters.reduce((s, e) => s + e.portion, 0);
    const date = parseIsoDate(m.slot_date);
    if (!date) throw new Error("A meal has no valid date");
    const meal: PlanMeal = {
      day: daysBetween(start, date),
      slot: m.slot,
      personIds: eaters.map((e) => e.profile_id),
      name: recipe.name,
      method: recipe.method ?? "",
      oilLevel: recipe.oil_level,
      spice: recipe.spice,
      prepMinutes: recipe.prep_minutes ?? 0,
      packed: recipe.packed,
      lines,
      portions,
      totalLines: lines.map((l) => ({ ingredientId: l.ingredientId, grams: l.grams * total })),
      nutritionPerPerson: Object.fromEntries(eaters.map((e) => [e.profile_id, computeNutrition(lines, ingredients, e.portion)])),
      engineVersion: m.engine_version,
      promptVersion: m.prompt_version,
      checked: m.checked_at !== null,
      ...(m.checked_at !== null ? { checkedAt: m.checked_at } : {}),
      ...(m.status === "skipped" ? { skip: { reason: m.skip_reason ?? "skipped" } } : {}),
      ...(m.changed_after_confirm ? { changedAfterConfirm: true } : {}),
      ...(["served", "confirmed_eaten", "partially_eaten"].includes(m.status) ? { served: true } : {}),
      ...(swapTimes.has(m.id) ? { swapClosesAt: swapTimes.get(m.id) } : {}),
    };
    mealIds[mealKey(meal)] = m.id;
    return meal;
  });

  const eating = new Set(rows.eaters.map((e) => e.profile_id));
  const people = [...eating].map((id) => {
    const p = profiles.get(id);
    if (!p) throw new Error("A meal names someone who is not in this household");
    return person(p, rows.allergies, row.start_date, rows.preferences ?? []);
  });

  const healthChangedAt: Record<string, string> = {};
  for (const id of eating) {
    const at = profiles.get(id)?.health_changed_at;
    if (at) healthChangedAt[id] = at;
  }

  const reviews: Review[] = rows.reviews.map((r) => ({
    decision: r.decision,
    at: r.created_at,
    reviewedChangeAt: r.reviewed_change_at,
  }));

  const consent = new Set(rows.consentGiven);
  return {
    plan: {
      id: row.id,
      householdId: row.household_id,
      startDate: row.start_date,
      status: row.status as ReviewStatus,
      medicalFlag: row.medical_flag,
      reasons: row.reasons,
      meals,
      people,
      fasting: row.fasting,
      skippedMembers: row.skipped_members,
      defaults: row.defaults,
      reviews,
      lastChangeAt: row.last_change_at,
      confirmedAt: row.confirmed_at,
      confirmedBy: row.confirmed_by,
      heldFrom: row.held_from ?? null,
      unsafeFlags: Array.from({ length: row.open_unsafe_flags }, () => "open safety flag"),
      healthChangedAt,
      engineVersion: row.engine_version,
      promptVersion: row.prompt_version,
    },
    hasConsent: (id) => consent.has(id),
    mealIds,
  };
}

/** Onboarding saves the pace as a word; only an admin edit writes the figure. */
export const paceOf = (p: { pace?: string | null; pace_kg_per_week: number | null }): number =>
  p.pace ? paceToKg(p.pace as Pace) : p.pace_kg_per_week ?? 0;
