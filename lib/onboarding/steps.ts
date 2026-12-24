import { CONFIG } from "../domain/targets";
import { ageOf, ADULT_AGE, allowedGoals } from "./member";
import type { HouseholdAnswers, MemberAnswers, StepResult } from "./types";

const GOALS = ["lose", "maintain", "gain", "healthy_growth"];
const DIETS = ["vegetarian", "vegan", "jain", "eggetarian", "non_vegetarian"];
const ACTIVITIES = ["sedentary", "light", "moderate", "active", "very_active"];
const inRange = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;

const done = (errors: Record<string, string>): StepResult => (Object.keys(errors).length ? { ok: false, errors } : { ok: true });

/** Nothing the weight rule reads has changed since the last save. The database lets the same weight stay (0099). */
const sameWeightAndAge = (m: MemberAnswers, saved: MemberAnswers): boolean =>
  m.weightKg === saved.weightKg && m.birthDate === saved.birthDate && (m.birthDate !== undefined || m.ageYears === saved.ageYears);

/**
 * Step 1, about you (AC-ONB-01, 02, 16, 17). `saved` is the person as stored: a child who has turned 2 and still weighs under 10 kg
 * keeps that weight, so a parent can save anything else about them, above all an allergy (AC-ONB-37).
 */
export function validateStep1(m: MemberAnswers, today: string, saved?: MemberAnswers): StepResult {
  const e: Record<string, string> = {};
  if (!["female", "male", "other", "undisclosed"].includes(m.sex ?? "")) e.sex = "Choose the sex used for calorie calculation";
  const age = ageOf(m, today);
  if (age === null) e.age = "Enter a valid date of birth or age";
  else if (m.isAccountHolder && age < ADULT_AGE) e.age = "The account holder must be 18 or older";
  if (!inRange(m.heightCm, 50, 250)) e.heightCm = "Height must be between 50 and 250 cm";
  // AC-ONB-37: many babies weigh less than 10 kg; the database repeats this rule (0099)
  const minKg = age !== null && age < CONFIG.minPlanAge ? 2 : 10;
  const keepsWeight = saved !== undefined && inRange(m.weightKg, 2, 10) && sameWeightAndAge(m, saved);
  if (!keepsWeight && !inRange(m.weightKg, minKg, 300)) e.weightKg = `Weight must be between ${minKg} and 300 kg`;
  if (m.targetWeightKg !== undefined && !inRange(m.targetWeightKg, 10, 300)) e.targetWeightKg = "Target weight must be between 10 and 300 kg";
  if (m.goal === undefined || !GOALS.includes(m.goal)) e.goal = "Choose a goal";
  else if (age !== null && !allowedGoals(age).includes(m.goal)) {
    e.goal = age >= ADULT_AGE ? "Healthy growth is for people under 18" : "People under 18 can only choose healthy growth";
  }
  if ((m.goal === "lose" || m.goal === "gain") && !["gentle", "steady", "faster"].includes(m.pace as string)) e.pace = "Choose how fast";
  return done(e);
}

/** Step 2, your day. Activity belongs to the account holder; meals and visits to the household (AC-ONB-03). */
export function validateStep2(h: HouseholdAnswers): StepResult {
  const e: Record<string, string> = {};
  const holder = h.members.find((m) => m.isAccountHolder);
  if (!holder || !ACTIVITIES.includes(holder.activity as string)) e.activity = "Choose how active you are";
  if (h.mealsWanted.length === 0) e.mealsWanted = "Choose at least one meal";
  if (h.visitWindows.length === 0) e.visitWindows = "Choose when a cook can visit";
  return done(e);
}

/** Step 3, food and health. "None" counts as an answer; an untouched question does not (AC-ONB-04, 08). */
export function validateStep3(m: MemberAnswers): StepResult {
  const e: Record<string, string> = {};
  if (!DIETS.includes(m.diet as string)) e.diet = "Choose a diet";
  if (m.allergiesDeclared !== true) e.allergies = "Tell us about allergies, or choose none";
  if (m.conditionsDeclared !== true) e.conditions = "Tell us about medical conditions, or choose none";
  if (m.consentGiven !== true) e.consent = "We need your permission to use your health data";
  return done(e);
}

/** Step 4, tastes and kitchen (AC-ONB-05). */
export function validateStep4(h: HouseholdAnswers): StepResult {
  const e: Record<string, string> = {};
  if (h.cuisines.length === 0) e.cuisines = "Choose at least one cuisine";
  if (h.weeklyBudgetInr !== undefined && h.weeklyBudgetInr !== null && !(Number.isFinite(h.weeklyBudgetInr) && h.weeklyBudgetInr > 0)) {
    e.weeklyBudgetInr = "Budget must be more than zero";
  }
  return done(e);
}

/** The step to reopen when the customer returns, or null when all four are complete for the account holder. */
export function firstIncompleteStep(h: HouseholdAnswers, today: string): 1 | 2 | 3 | 4 | null {
  const holder = h.members.find((m) => m.isAccountHolder);
  if (!holder || !validateStep1(holder, today).ok) return 1;
  if (!validateStep2(h).ok) return 2;
  if (!validateStep3(holder).ok) return 3;
  if (!validateStep4(h).ok) return 4;
  return null;
}

export const canCreatePlan = (h: HouseholdAnswers, today: string): boolean => firstIncompleteStep(h, today) === null;
