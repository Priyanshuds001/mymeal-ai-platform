import type { Activity, Diet, FastingType, Goal, Nutrition, Person, RecipeLine, Sex } from "../domain/types";

export type { FastingType, Nutrition, Person, RecipeLine };

export type MealSlot = "breakfast" | "lunch" | "dinner" | "snack";
export type Spice = "mild" | "medium" | "hot";
export type OilLevel = "low" | "regular";

/** What the customer has told us so far. Required fields may still be missing (undefined). */
export interface MemberDraft {
  id: string;
  name: string;
  isAccountHolder: boolean;
  sex?: Sex;
  ageYears?: number;
  heightCm?: number;
  weightKg?: number;
  targetWeightKg?: number;
  goal?: Goal;
  paceKgPerWeek?: number;
  activity?: Activity;
  diet?: Diet;
  /** True once the customer has answered the allergy question, even with "none". */
  allergiesDeclared?: boolean;
  allergies?: { allergen: string; severity: "mild" | "moderate" | "severe" }[];
  unmappedAllergies?: string[];
  /** True once the customer has answered the conditions question, even with "none". */
  conditionsDeclared?: boolean;
  conditions?: string[];
  unmappedConditions?: string[];
  medicines?: string[];
  pregnant?: boolean;
  breastfeeding?: boolean;
  /** Foods this person would rather not eat, as chosen or typed. A wish, never a safety rule. */
  dislikes?: string[];
}

/** A fasting day for one member. `day` is 0..6 from the plan's start date. */
export interface FastingDay {
  memberId: string;
  day: number;
  type: FastingType;
  /** The fast ends in the evening, so dinner is not held to the fasting food. */
  atNight?: boolean;
}

export interface HouseholdDraft {
  id: string;
  members: MemberDraft[];
  mealsWanted: MealSlot[];
  cuisines: string[];
  fasting?: FastingDay[];
  /** Members who fast on festivals. No dates are known, so their plan waits for a dietitian. */
  festivalFasters?: string[];
  /** Members whose lunch is eaten away from home (member_meals.packed_lunch). */
  packedLunchMemberIds?: string[];
  spice?: Spice;
  oil?: OilLevel;
  weeklyBudgetInr?: number | null;
  equipment?: string[];
}

export interface Defaults {
  spice: Spice;
  oil: OilLevel;
  weeklyBudgetInr: number | null;
  equipment: string[];
}

export interface InputCheck {
  /** Household-level or account-holder gaps. If non-empty, nothing is planned. */
  missing: string[];
  /** Other household members left out of the plan, with what each lacks. */
  skipped: { memberId: string; name: string; missing: string[] }[];
  planned: MemberDraft[];
}

/** One thing the orchestrator asks the engine to plan: one slot on one day for one group of eaters. */
export interface SlotRequest {
  day: number;
  slot: MealSlot;
  /** Everyone who would eat this dish. fastingToday is already set for that day. */
  eaters: Person[];
  packed: boolean;
  /** Dish names the engine must not use (failed here before, or already used by these people). */
  avoidDishNames: string[];
  preferHighProtein: boolean;
  /** Foods someone eating would rather not have (MYAI-022). Typed words, so they are never sent to an outside model. */
  dislikes?: string[];
  /** What these people already eat at their other meals that day, so one food is not served all day (AC-AI-31). */
  sameDayIngredients?: string[];
}

export interface PlanRequest {
  householdId: string;
  startDate: string;
  defaults: Defaults;
  slots: SlotRequest[];
}

export type PlanStatus = "validated" | "pending_dietitian_review" | "rejected";

export interface StoredMeal {
  day: number;
  slot: MealSlot;
  personIds: string[];
  name: string;
  method: string;
  oilLevel: OilLevel;
  spice: Spice;
  prepMinutes: number;
  packed: boolean;
  /** Ingredients for ONE reference serving, as the engine stated them. */
  lines: RecipeLine[];
  /** Portion multiplier per person, from that person's own calorie target. */
  portions: Record<string, number>;
  /** What the cook buys and cooks: lines scaled by the sum of portions. */
  totalLines: RecipeLine[];
  /** Always recomputed from ingredients (SAF-04); never the engine's own figures. */
  nutritionPerPerson: Record<string, Nutrition>;
  engineVersion: string;
  promptVersion: string;
}

export interface StoredPlan {
  id: string;
  householdId: string;
  startDate: string;
  status: PlanStatus;
  engineVersion: string;
  promptVersion: string;
  meals: StoredMeal[];
  notes: string[];
  reviewReasons: string[];
  skipped: InputCheck["skipped"];
  defaults: Defaults;
}

export interface ValidationLogEntry {
  planId: string;
  rule: string;
  personId: string;
  ingredientId?: string;
  day: number;
  slot: MealSlot;
  detail: string;
  outcome: "blocked";
}
