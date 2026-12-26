import { listedMedicines } from "../domain/medicines";
import { calculateTargets, CONFIG } from "../domain/targets";
import type { FastingType } from "../domain/types";
import { writtenAllergies } from "./allergens";
import { withWritten } from "./conditions";
import { ADULT_AGE, ageOf, paceToKg, toDomainGoal } from "./member";
import { validateStep1, validateStep3 } from "./steps";
import type { FastingRule, HouseholdAnswers, MemberAnswers } from "./types";

/** Everything the Household screen shows about one person, already in plain words (spec 004, AC-ONB-19). */
export interface MemberRow {
  id: string;
  name: string;
  relationLabel: string;
  isAccountHolder: boolean;
  ageLabel: string;
  /** `on_hold`: complete, but a typed allergy waits for an admin to map it, and the planner refuses such a plan (AC-ONB-13). `no_plan`: under 2, never planned automatically (AC-AI-30). */
  status: "no_plan" | "ready" | "on_hold" | "needs_details" | "consent_needed";
  statusLabel: string;
  /** Null until the person is complete, and always null for under 18s (a dietitian sets those). */
  targets: { kcal: number; proteinG: number } | null;
  targetsNote?: string;
  /** The first thing that keeps the person at "Needs details", in the words their form uses (AC-ONB-19). */
  missing?: string;
  diet: string;
  allergies: string[];
  conditions: string[];
  fasting: string[];
  meals: string[];
  dietitianCheck: boolean;
  /** Under 18 with only a typed age, which never goes up: the screens ask for the date (AC-ONB-39). A reminder only; planning goes on. */
  needsBirthDate: boolean;
  canRemove: boolean;
}

export interface HouseholdView {
  rows: MemberRow[];
  canCreatePlan: boolean;
}

/** What the Household screens say next to a child who has only a typed age. */
export const BIRTH_DATE_ASK = "Add date of birth";
export const BIRTH_DATE_WHY = "We only have an age, which does not go up on its own. Their meals depend on it.";

const RELATION: Record<string, string> = { self: "You", spouse: "Partner", child: "Child", parent: "Parent", other: "Other" };
const DIET: Record<string, string> = { vegetarian: "Vegetarian", vegan: "Vegan", jain: "Jain", eggetarian: "Eggetarian", non_vegetarian: "Non-vegetarian" };
const ALLERGEN: Record<string, string> = { milk: "Dairy", tree_nut: "Tree nut" };
const CONDITION: Record<string, string> = { kidney: "Kidney condition", hypertension: "High blood pressure", cholesterol: "High cholesterol", pcos: "PCOS" };
const MEAL: Record<string, string> = { breakfast: "Breakfast", lunch: "Lunch", snack: "Snack", dinner: "Dinner" };
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const FAST: Record<FastingType, string> = { upvas_food: "upvas food only", fruits_milk: "fruits and milk only" };

const words = (s: string) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const own = (map: Record<string, string>, k: string) => (Object.hasOwn(map, k) ? map[k] : words(k));

function fastingLine(r: FastingRule): string {
  const what = `${FAST[r.type]}${r.rockSalt ? ", rock salt" : ""}`;
  if (r.kind === "weekday") return `Every ${DAYS[r.weekday] ?? "day"}: ${what}`;
  if (r.kind === "date") return `${r.onDate}: ${what}`;
  return `${r.festival}: ${what}`;
}

function row(m: MemberAnswers, h: HouseholdAnswers, today: string): MemberRow {
  const age = ageOf(m, today);
  const isChild = age !== null && age < ADULT_AGE;
  const tooYoung = age !== null && age < CONFIG.minPlanAge;
  const consented = m.consentGiven === true;
  const problems = [validateStep1(m, today), validateStep3(m)].flatMap((r) => (r.ok ? [] : Object.values(r.errors)));
  const missing = problems[0] ?? (m.activity === undefined ? "Choose how active they are" : undefined);
  const complete = consented && missing === undefined;
  const held = complete && (m.typedAllergies?.length ?? 0) > 0;
  const status: MemberRow["status"] = !consented ? "consent_needed" : tooYoung ? "no_plan" : !complete ? "needs_details" : held ? "on_hold" : "ready";

  let targets: MemberRow["targets"] = null;
  let targetsNote: string | undefined = status === "no_plan" ? "No meal plan under age 2" : undefined;
  if ((status === "ready" || status === "on_hold") && m.sex && age !== null && m.heightCm && m.weightKg && m.goal && m.activity && m.diet) {
    if (isChild) {
      targetsNote = "A dietitian will set this";
    } else {
      const t = calculateTargets({
        id: m.id, name: m.name, sex: m.sex, ageYears: age, heightCm: m.heightCm, weightKg: m.weightKg,
        targetWeightKg: m.targetWeightKg ?? m.weightKg, goal: toDomainGoal(m.goal), paceKgPerWeek: m.pace ? paceToKg(m.pace) : 0,
        activity: m.activity, diet: m.diet, allergies: [], unmappedAllergies: [], conditions: withWritten(m.conditions ?? [], m.typedConditions ?? []),
        unmappedConditions: m.typedConditions ?? [], medicines: m.medicines ?? [], pregnant: m.pregnant ?? false, breastfeeding: m.breastfeeding ?? false,
      });
      targets = { kcal: Math.round(t.kcal), proteinG: Math.round(t.proteinG) };
    }
  }

  // Without consent the screen shows who the person is and nothing about their health (AC-ONB-10).
  const shown = consented;
  const written = writtenAllergies(m, m.isAccountHolder ? h.dislikes : []);
  const meals = status === "no_plan" ? [] : h.mealsWanted.flatMap((s) => (s === "lunch" && m.packedLunch ? [] : [MEAL[s] ?? words(s)])).concat(m.packedLunch && h.mealsWanted.includes("lunch") ? ["Packed lunch"] : []);
  return {
    id: m.id,
    name: m.name,
    relationLabel: own(RELATION, m.relation),
    isAccountHolder: m.isAccountHolder,
    ageLabel: age === null ? "" : `Age ${age}`,
    status,
    statusLabel: { no_plan: "Ask your dietitian", ready: "Ready to plan", on_hold: "Allergy check pending", consent_needed: "Consent needed", needs_details: "Needs details" }[status],
    targets,
    ...(targetsNote ? { targetsNote } : {}),
    ...(status === "needs_details" && missing ? { missing } : {}),
    diet: shown && m.diet ? own(DIET, m.diet) : "",
    allergies: shown ? [...(m.allergies ?? []).map((a) => own(ALLERGEN, a.allergen)), ...(m.blocked ?? []).map((b) => b.words), ...(m.typedAllergies ?? []).map((t) => `${t} (we will check this with you)`), ...written.allergens.map((a) => own(ALLERGEN, a)), ...written.unknown] : [],
    conditions: shown ? [...(m.conditions ?? []).map((c) => own(CONDITION, c)), ...(m.typedConditions ?? []), ...(m.pregnant ? ["Pregnancy"] : []), ...(m.breastfeeding ? ["Breastfeeding"] : [])] : [],
    fasting: shown ? (m.fasting ?? []).map(fastingLine) : [],
    meals,
    dietitianCheck: shown && status !== "no_plan" && (isChild || (m.conditions?.length ?? 0) > 0 || (m.typedConditions?.length ?? 0) > 0 || listedMedicines(m.medicines).length > 0 || m.pregnant === true || m.breastfeeding === true || m.pace === "faster"),
    needsBirthDate: shown && isChild && m.birthDate === undefined && !m.isAccountHolder,
    canRemove: !m.isAccountHolder,
  };
}

/**
 * AC-ONB-41: a new account has a home but no answers. No plan can be made without a chosen meal, so it is sent to the household steps
 * before any plan screen. False when the answers could not be read: nobody is sent back to sign-up because of a bad connection.
 */
export const needsDetails = (h: HouseholdAnswers | null | undefined): boolean => !!h && h.mealsWanted.length === 0;

/** The Household screen's data. `h` must carry `consentGiven` read from the consent records, never from the form. */
export function buildHouseholdView(h: HouseholdAnswers, today: string): HouseholdView {
  const holder = h.members.find((m) => m.isAccountHolder);
  const holderOk = !!holder && holder.consentGiven === true && validateStep1(holder, today).ok && validateStep3(holder).ok && holder.activity !== undefined && h.mealsWanted.length > 0 && h.visitWindows.length > 0 && h.cuisines.length > 0;
  return { rows: h.members.map((m) => row(m, h, today)), canCreatePlan: holderOk };
}
