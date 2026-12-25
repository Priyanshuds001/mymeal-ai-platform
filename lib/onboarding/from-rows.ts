import { allergenName } from "../domain/safety";
import type { Activity, Diet, Severity, Sex } from "../domain/types";
import type { MealSlot, OilLevel, Spice } from "../ai/types";
import type { FastingRule, HouseholdAnswers, MemberAnswers, OnboardingGoal, Pace, Relation, VisitWindow, ExerciseTime, WorkType } from "./types";

/** The rows the adapter reads for one household (migrations 0001, 0008 and 0017). */
export interface OnboardingRows {
  household: { id: string; answers_version: number };
  profiles: {
    id: string;
    name: string;
    relation: string | null;
    is_account_holder: boolean;
    sex: string | null;
    birth_date: string | null;
    age_years: number | null;
    height_cm: number | null;
    weight_kg: number | null;
    target_weight_kg: number | null;
    goal: string | null;
    pace: string | null;
    activity: string | null;
    diet: string | null;
    allergies_declared: boolean;
    conditions_declared: boolean;
    conditions: string[];
    unmapped_conditions: string[];
    medicines: string[];
    pregnant: boolean;
    breastfeeding: boolean;
    packed_lunch: boolean;
    work_type?: string | null;
    exercise_time?: string | null;
    cuisines?: string[] | null;
    dislikes?: string[] | null;
    spice?: string | null;
    meals_at_home?: string[] | null;
  }[];
  allergies: { profile_id: string; allergen: string; severity: string; typed: boolean; confirmed: boolean; typed_text?: string | null }[];
  fasting: {
    profile_id: string;
    kind: string;
    on_date: string | null;
    weekday: number | null;
    festival: string | null;
    fasting_type: string;
    rock_salt: boolean;
    ends_at_night?: boolean;
    status: string;
  }[];
  /** The account holder's row: household-level answers live there. */
  preferences: {
    profile_id: string;
    cuisines: string[];
    dislikes: string[];
    spice: string;
    oil: string;
    weekly_budget_inr: number | null;
    equipment: string[];
    meal_times: unknown;
    visit_windows: unknown;
  } | null;
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

function fastingRule(f: OnboardingRows["fasting"][number]): FastingRule | null {
  const type = f.fasting_type as FastingRule["type"];
  const rockSalt = f.rock_salt;
  const night = f.ends_at_night ? { atNight: true } : {};
  if (f.kind === "date" && f.on_date) return { kind: "date", onDate: f.on_date, type, rockSalt, ...night };
  if (f.kind === "weekday" && f.weekday !== null) return { kind: "weekday", weekday: f.weekday, type, rockSalt, ...night };
  if (f.kind === "festival" && f.festival) return { kind: "festival", festival: f.festival, type, rockSalt, ...night };
  return null;
}

function member(p: OnboardingRows["profiles"][number], rows: OnboardingRows): MemberAnswers {
  const m: MemberAnswers = { id: p.id, name: p.name, isAccountHolder: p.is_account_holder, relation: (p.relation ?? "other") as Relation };
  if (p.sex) m.sex = p.sex as Sex;
  if (p.birth_date) m.birthDate = p.birth_date;
  if (p.age_years !== null) m.ageYears = p.age_years;
  if (p.height_cm !== null) m.heightCm = Number(p.height_cm);
  if (p.weight_kg !== null) m.weightKg = Number(p.weight_kg);
  if (p.target_weight_kg !== null) m.targetWeightKg = Number(p.target_weight_kg);
  if (p.goal) m.goal = p.goal as OnboardingGoal;
  if (p.pace) m.pace = p.pace as Pace;
  if (p.activity) m.activity = p.activity as Activity;
  if (p.diet) m.diet = p.diet as Diet;
  if (p.allergies_declared) m.allergiesDeclared = true;
  const mine = rows.allergies.filter((a) => a.profile_id === p.id);
  // spec 021: an ingredient match is kept apart from the picks, so a re-save neither refuses nor loses it
  const isIngredient = (a: { allergen: string }) => a.allergen.startsWith("ingredient:");
  const blocked = mine.filter((a) => a.confirmed && isIngredient(a)).map((a) => ({ allergen: a.allergen, severity: a.severity as Severity, words: a.typed_text ?? allergenName(a.allergen) }));
  if (blocked.length) m.blocked = blocked;
  const picked = mine.filter((a) => a.confirmed && !isIngredient(a)).map((a) => ({ allergen: a.allergen, severity: a.severity as Severity }));
  const typed = mine.filter((a) => !a.confirmed).map((a) => a.allergen);
  if (picked.length) m.allergies = picked;
  if (typed.length) m.typedAllergies = typed;
  if (p.conditions_declared) m.conditionsDeclared = true;
  if (p.conditions.length) m.conditions = p.conditions;
  if (p.unmapped_conditions.length) m.typedConditions = p.unmapped_conditions;
  if (p.medicines.length) m.medicines = p.medicines;
  if (p.pregnant) m.pregnant = true;
  if (p.breastfeeding) m.breastfeeding = true;
  if (p.packed_lunch) m.packedLunch = true;
  if (p.work_type) m.workType = p.work_type as WorkType;
  if (p.exercise_time) m.exerciseTime = p.exercise_time as ExerciseTime;
  if (p.cuisines?.length) m.cuisines = p.cuisines;
  if (p.dislikes?.length) m.dislikes = p.dislikes;
  if (p.spice) m.spice = p.spice as Spice;
  if (p.meals_at_home?.length) m.mealsAtHome = p.meals_at_home as MealSlot[];
  const rules = rows.fasting.filter((f) => f.profile_id === p.id && f.status === "active").map(fastingRule).filter((r): r is FastingRule => r !== null);
  if (rules.length) m.fasting = rules;
  return m;
}

/** Rebuilds what the customer entered. Consent is never part of it: it comes from the consent records. */
export function fromRows(rows: OnboardingRows): HouseholdAnswers & { version: number } {
  const pref = rows.preferences;
  const h: HouseholdAnswers & { version: number } = {
    id: rows.household.id,
    version: rows.household.answers_version,
    mealsWanted: strings(pref?.meal_times) as MealSlot[],
    visitWindows: strings(pref?.visit_windows) as VisitWindow[],
    cuisines: pref?.cuisines ?? [],
    members: rows.profiles.map((p) => member(p, rows)),
  };
  if (pref) {
    h.dislikes = pref.dislikes;
    h.spice = pref.spice as Spice;
    h.oil = pref.oil as OilLevel;
    h.weeklyBudgetInr = pref.weekly_budget_inr;
    // the database default is stored as gas_stove; the form says "Gas stove"
    h.equipment = [...new Set(pref.equipment.map((e) => (e.includes("_") ? `${e[0].toUpperCase()}${e.slice(1)}`.replaceAll("_", " ") : e)))];
  }
  return h;
}

/** The `p_answers` argument of `save_household_answers`. Only what the customer gave is sent; consent never is. */
export function toAnswersPayload(h: HouseholdAnswers): { household: Record<string, unknown>; members: Record<string, unknown>[] } {
  const household: Record<string, unknown> = { mealsWanted: h.mealsWanted, visitWindows: h.visitWindows, cuisines: h.cuisines };
  if (h.dislikes) household.dislikes = h.dislikes;
  if (h.spice) household.spice = h.spice;
  if (h.oil) household.oil = h.oil;
  if (h.weeklyBudgetInr !== undefined) household.weeklyBudgetInr = h.weeklyBudgetInr;
  if (h.equipment) household.equipment = h.equipment;
  const members = h.members.map((m) => {
    const { consentGiven: _consent, ...rest } = m;
    void _consent;
    // an unticked "rock salt only" is absent here, and the database reads absent as ticked, so say it outright
    if (rest.fasting) rest.fasting = rest.fasting.map((r) => ({ ...r, rockSalt: r.rockSalt === true }));
    return Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
  });
  return { household, members };
}
