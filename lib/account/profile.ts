import { writtenAllergies } from "../onboarding/allergens";
import { ageOf } from "../onboarding/member";
import type { HouseholdAnswers } from "../onboarding/types";

/** One line on the Profile screen: a label and the answer in plain words. */
export interface ProfileRow {
  label: string;
  value: string;
}

export interface ProfileView {
  body: ProfileRow[];
  food: ProfileRow[];
  tastes: ProfileRow[];
}

export const GOAL: Record<string, string> = { lose: "Lose weight", maintain: "Keep my weight", gain: "Gain weight", healthy_growth: "Grow well" };
export const ACTIVITY: Record<string, string> = { sedentary: "Mostly sitting", light: "Lightly active", moderate: "Moderately active", active: "Very active", very_active: "Very active" };
export const DIET: Record<string, string> = { vegetarian: "Vegetarian", vegan: "Vegan", jain: "Jain", eggetarian: "Eggetarian", non_vegetarian: "Non-vegetarian" };
export const CONDITION: Record<string, string> = { kidney: "Kidney condition", hypertension: "High blood pressure", cholesterol: "High cholesterol", pcos: "PCOS" };

export const words = (s: string) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
export const title = (s: string) => s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
export const own = (map: Record<string, string>, k: string) => (Object.hasOwn(map, k) ? map[k] : words(k));
const NOT_SET = "Not set";
export const sexLabel = (s: string | undefined) => (s === "undisclosed" ? "Prefer not to say" : s ? words(s) : NOT_SET);
export const list = (items: string[] | undefined, none = NOT_SET) => (items && items.length ? items.join(", ") : none);

/**
 * What the Profile screen shows about the account holder, from the answers the customer already gave (FR-CUS-14).
 * Nothing is guessed: a missing answer reads "Not set". Without consent no health detail is shown (spec 004, AC-ONB-10).
 */
export function buildProfile(h: HouseholdAnswers, today: string): ProfileView {
  const m = h.members.find((x) => x.isAccountHolder);
  const age = m ? ageOf(m, today) : null;
  const shown = m?.consentGiven === true;
  const written = writtenAllergies(m ?? {}, h.dislikes);
  const allergies = shown
    ? [...(m?.allergies ?? []).map((a) => (a.severity === "severe" ? `${own({}, a.allergen)} (severe)` : own({}, a.allergen))), ...(m?.blocked ?? []).map((b) => b.words), ...(m?.typedAllergies ?? []), ...written.allergens.map((a) => own({}, a)), ...written.unknown]
    : [];
  const conditions = shown ? [...(m?.conditions ?? []).map((c) => own(CONDITION, c)), ...(m?.typedConditions ?? [])] : [];

  return {
    body: [
      { label: "Age", value: age === null ? NOT_SET : `${age} years` },
      { label: "Sex", value: sexLabel(m?.sex) },
      { label: "Activity", value: m?.activity ? own(ACTIVITY, m.activity) : NOT_SET },
      { label: "Height", value: m?.heightCm ? `${m.heightCm} cm` : NOT_SET },
      { label: "Weight", value: m?.weightKg ? `${m.weightKg} kg` : NOT_SET },
      { label: "Goal", value: m?.goal ? own(GOAL, m.goal) : NOT_SET },
    ],
    food: [
      { label: "Diet", value: shown && m?.diet ? own(DIET, m.diet) : NOT_SET },
      { label: "Allergies", value: list(allergies, "None declared") },
      { label: "Conditions", value: list(conditions, "None declared") },
    ],
    tastes: [
      { label: "Cuisines", value: list(h.cuisines.map(title)) },
      { label: "Dislikes", value: list(h.dislikes) },
      { label: "Spice and oil", value: h.spice && h.oil ? `${words(h.spice)} spice · ${h.oil} oil` : NOT_SET },
      { label: "Grocery budget", value: h.weeklyBudgetInr ? `₹${h.weeklyBudgetInr.toLocaleString("en-IN")} a week` : NOT_SET },
      { label: "Kitchen", value: list(h.equipment) },
    ],
  };
}

/**
 * Fields that change what is safe to cook. An edit to one of these waits for a person to check it before the plan is confirmed
 * (spec 013, AC-ACC-20); taste fields apply at once, from the next plan.
 */
const HEALTH_FIELDS: ReadonlySet<string> = new Set([
  "allergies", "typedAllergies", "conditions", "typedConditions", "medicines", "pregnant", "breastfeeding",
  "weightKg", "heightCm", "goal", "pace", "diet", "sex", "birthDate", "ageYears",
]);

export const needsDietitianReview = (field: string): boolean => HEALTH_FIELDS.has(field);

export const REVIEW_NOTE = "If you change these, we check your coming meals again before they are cooked.";
