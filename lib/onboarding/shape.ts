import { KNOWN_ALLERGENS } from "./allergens";
import { flagsOffered } from "./conditions";
import { validateFasting } from "./fasting";
import { ageOf } from "./member";
import type { HouseholdAnswers, MemberAnswers } from "./types";

/** The only fields a caller may send for a person. Anything else is refused, never stored. */
export const MEMBER_KEYS: ReadonlySet<string> = new Set([
  "id", "name", "isAccountHolder", "relation", "sex", "birthDate", "ageYears", "heightCm", "weightKg", "targetWeightKg", "goal", "pace",
  "activity", "diet", "allergiesDeclared", "allergies", "typedAllergies", "blocked", "conditionsDeclared", "conditions", "typedConditions",
  "medicines", "pregnant", "breastfeeding", "packedLunch", "fasting", "consentGiven",
  "workType", "exerciseTime", "cuisines", "dislikes", "spice", "mealsAtHome",
]);

/** The only household fields a caller may patch. `members` and `id` are not among them. */
export const HOUSEHOLD_KEYS: ReadonlySet<string> = new Set(["mealsWanted", "visitWindows", "cuisines", "dislikes", "spice", "oil", "weeklyBudgetInr", "equipment"]);

const RELATIONS = ["self", "spouse", "child", "parent", "other"];
const SEVERITIES = ["mild", "moderate", "severe"];
const MEALS = ["breakfast", "lunch", "snack", "dinner"];
const WINDOWS = ["morning", "afternoon", "evening", "any"];
const SPICE = ["mild", "medium", "hot"];
const OIL = ["low", "regular"];

const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string" && x.trim() !== "");
const isBool = (v: unknown) => typeof v === "boolean";
const isPlainObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

/** Refuses unknown keys and wrong types in what a caller sends for a person. Returns field to message. */
export function checkMemberShape(input: unknown): Record<string, string> {
  const e: Record<string, string> = {};
  if (!isPlainObject(input)) return { member: "Expected an object" };
  for (const k of Object.keys(input)) if (!MEMBER_KEYS.has(k)) e[`unknown:${k}`] = "Unknown field";
  const v = input as Partial<Record<keyof MemberAnswers, unknown>>;
  if (typeof v.id !== "string" || v.id.trim() === "") e.id = "Missing id";
  if (typeof v.name !== "string" || v.name.trim() === "") e.name = "Enter a name";
  if (!isBool(v.isAccountHolder)) e.isAccountHolder = "Must be yes or no";
  if (typeof v.relation !== "string" || !RELATIONS.includes(v.relation)) e.relation = "Choose a relation";
  for (const k of ["allergiesDeclared", "conditionsDeclared", "pregnant", "breastfeeding", "packedLunch"] as const) {
    if (v[k] !== undefined && !isBool(v[k])) e[k] = "Must be yes or no";
  }
  for (const k of ["typedAllergies", "conditions", "typedConditions", "medicines"] as const) {
    if (v[k] !== undefined && !isStrings(v[k])) e[k] = "Must be a list of text";
  }
  if (v.workType !== undefined && !["desk", "on_feet", "shift", "home", "not_working"].includes(v.workType as string)) e.workType = "Choose your work from the list";
  if (v.exerciseTime !== undefined && !["none", "morning", "afternoon", "evening"].includes(v.exerciseTime as string)) e.exerciseTime = "Choose when you exercise from the list";
  for (const k of ["cuisines", "dislikes"] as const) {
    if (v[k] !== undefined && !isStrings(v[k])) e[k] = "Must be a list of text";
  }
  if (v.spice !== undefined && !SPICE.includes(v.spice as string)) e.spice = "Choose mild, medium or hot";
  if (v.mealsAtHome !== undefined && !(isStrings(v.mealsAtHome) && v.mealsAtHome.every((x) => MEALS.includes(x)))) e.mealsAtHome = "Choose from breakfast, lunch, snack, dinner";
  if (v.allergies !== undefined) {
    const ok =
      Array.isArray(v.allergies) &&
      v.allergies.every(
        (a) => isPlainObject(a) && typeof a.allergen === "string" && KNOWN_ALLERGENS.has(a.allergen) && typeof a.severity === "string" && SEVERITIES.includes(a.severity),
      );
    if (!ok) e.allergies = "Each allergy needs a known allergen and a severity";
  }
  if (v.fasting !== undefined) {
    if (!Array.isArray(v.fasting)) e.fasting = "Must be a list";
    else {
      for (const rule of v.fasting) {
        const check = validateFasting(rule as never);
        if (!check.ok) {
          e.fasting = check.error;
          break;
        }
      }
    }
  }
  return e;
}

/** Pregnancy and breastfeeding only where the person's sex and age allow (AC-ONB-15). */
export function checkFlags(m: MemberAnswers, today: string): Record<string, string> {
  const e: Record<string, string> = {};
  if (m.pregnant !== true && m.breastfeeding !== true) return e;
  const age = ageOf(m, today);
  const offered = m.sex && age !== null ? flagsOffered(m.sex, age) : [];
  if (m.pregnant === true && !offered.includes("pregnant")) e.pregnant = "Not available for this person";
  if (m.breastfeeding === true && !offered.includes("breastfeeding")) e.breastfeeding = "Not available for this person";
  return e;
}

/** Refuses unknown keys and wrong types in a household patch. */
export function checkHouseholdShape(patch: unknown): Record<string, string> {
  const e: Record<string, string> = {};
  if (!isPlainObject(patch)) return { household: "Expected an object" };
  for (const k of Object.keys(patch)) if (!HOUSEHOLD_KEYS.has(k)) e[`unknown:${k}`] = "Unknown field";
  const p = patch as Partial<Record<keyof HouseholdAnswers, unknown>>;
  const oneOf = (list: unknown, allowed: string[]) => isStrings(list) && list.every((x) => allowed.includes(x));
  if (p.mealsWanted !== undefined && !oneOf(p.mealsWanted, MEALS)) e.mealsWanted = "Choose from breakfast, lunch, snack, dinner";
  if (p.visitWindows !== undefined && !oneOf(p.visitWindows, WINDOWS)) e.visitWindows = "Choose from morning, afternoon, evening, any time";
  for (const k of ["cuisines", "dislikes", "equipment"] as const) {
    if (p[k] !== undefined && !isStrings(p[k])) e[k] = "Must be a list of text";
  }
  if (p.spice !== undefined && !SPICE.includes(p.spice as string)) e.spice = "Choose mild, medium or hot";
  if (p.oil !== undefined && !OIL.includes(p.oil as string)) e.oil = "Choose low or regular";
  if (p.weeklyBudgetInr !== undefined && p.weeklyBudgetInr !== null && typeof p.weeklyBudgetInr !== "number") e.weeklyBudgetInr = "Must be a number";
  return e;
}
