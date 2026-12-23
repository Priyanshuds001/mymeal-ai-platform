import type { Activity, Diet, FastingType, Severity, Sex } from "../domain/types";
import type { MealSlot, OilLevel, Spice } from "../ai/types";

export type Relation = "self" | "spouse" | "child" | "parent" | "other";
/** `healthy_growth` is for people under 18 and is planned as "maintain" (AC-ONB-17). */
export type OnboardingGoal = "lose" | "maintain" | "gain" | "healthy_growth";
export type Pace = "gentle" | "steady" | "faster";
export type WorkType = "desk" | "on_feet" | "shift" | "home" | "not_working";
export type ExerciseTime = "none" | "morning" | "afternoon" | "evening";
export type VisitWindow = "morning" | "afternoon" | "evening" | "any";
/** `atNight`: the fast ends in the evening, so dinner that day is a normal meal; left out, the fast lasts all day. */
export type FastingRule =
  | { kind: "date"; onDate: string; type: FastingType; rockSalt?: boolean; atNight?: boolean }
  | { kind: "weekday"; weekday: number; type: FastingType; rockSalt?: boolean; atNight?: boolean }
  | { kind: "festival"; festival: string; type: FastingType; rockSalt?: boolean; atNight?: boolean };

/** Everything the customer has told us about one person. Only the first four fields are always present. */
export interface MemberAnswers {
  id: string;
  name: string;
  isAccountHolder: boolean;
  relation: Relation;
  sex?: Sex;
  /** YYYY-MM-DD. Age in years may be given instead. */
  birthDate?: string;
  ageYears?: number;
  heightCm?: number;
  weightKg?: number;
  targetWeightKg?: number;
  goal?: OnboardingGoal;
  pace?: Pace;
  activity?: Activity;
  /** Spec 015: saved and shown; the planner does not use these yet. */
  workType?: WorkType;
  exerciseTime?: ExerciseTime;
  cuisines?: string[];
  dislikes?: string[];
  spice?: Spice;
  mealsAtHome?: MealSlot[];
  diet?: Diet;
  allergiesDeclared?: boolean;
  allergies?: { allergen: string; severity: Severity }[];
  /** Typed allergies the lists could not map; an admin maps them (AC-ONB-13). */
  typedAllergies?: string[];
  /** Allergies a clinician matched to single ingredients (spec 021). Read only: no save writes or removes them. */
  blocked?: { allergen: string; severity: "mild" | "moderate" | "severe"; words: string }[];
  conditionsDeclared?: boolean;
  conditions?: string[];
  typedConditions?: string[];
  medicines?: string[];
  pregnant?: boolean;
  breastfeeding?: boolean;
  packedLunch?: boolean;
  fasting?: FastingRule[];
  /** Derived from the consent records on every read; never trusted from input. */
  consentGiven?: boolean;
}

export interface HouseholdAnswers {
  id: string;
  /** Which saved copy this is (the database's `answers_version`). A save made from an older copy is refused. Unset for the in-memory port. */
  version?: number;
  mealsWanted: MealSlot[];
  visitWindows: VisitWindow[];
  cuisines: string[];
  members: MemberAnswers[];
  dislikes?: string[];
  spice?: Spice;
  oil?: OilLevel;
  weeklyBudgetInr?: number | null;
  equipment?: string[];
}

export interface ConsentRecord {
  householdId: string;
  memberId: string;
  action: "given" | "withdrawn";
  version: string;
  purpose: "plan_meals";
  at: string;
}

/** A change log entry: which field changed, never its value (AC-ONB-27). */
export interface ChangeRecord {
  householdId: string;
  memberId: string;
  field: string;
  effect: "now" | "next_plan";
  kind: "health" | "profile";
  at: string;
}

export type StepResult = { ok: true } | { ok: false; errors: Record<string, string> };
