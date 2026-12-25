import type { DayOverride } from "../schedule";
import type { Assignment, Cook, MealSlot } from "../types";

/** The six checks on the "Cooks and verification" board, in the order the design lists them. */
export const CHECKS = [
  { key: "photo_id", label: "Photo ID", hint: "Aadhaar or another photo ID" },
  { key: "address_proof", label: "Address proof", hint: "Matches the home area" },
  { key: "police", label: "Police verification", hint: "The background check result" },
  { key: "food_certificate", label: "Food handling certificate", hint: "Check the valid-to date" },
  { key: "hygiene", label: "Hygiene training", hint: "All modules done" },
  { key: "references", label: "Two references", hint: "Call both before approving" },
] as const;
export type CheckKey = (typeof CHECKS)[number]["key"];
export type CheckState = "done" | "in_progress" | "not_started";

export interface AdminCook extends Cook {
  phone?: string;
  cuisines: string[];
  languages: string[];
  experienceYears: number | null;
  specialDishes: string[];
  /** ISO time the application was made. */
  createdAt: string;
  removed: boolean;
  /** Applied through the app and has no cook account yet. */
  applicant?: boolean;
  checks: Partial<Record<CheckKey, CheckState>>;
}

export interface AdminHome {
  id: string;
  /** "H-2041", the same number the cook app shows. */
  code: string;
  name: string;
  area?: string;
  /** Whether an address is saved, never the address itself. Absent when it was not read. */
  hasAddress?: boolean;
  people: number;
  meals: MealSlot[];
  diets: string[];
  /** Allergy names only, never severity or conditions. */
  avoid: string[];
  startDate: string | null;
  /** The last day the customer asked for; absent or null when there is none. */
  endDate?: string | null;
  /** daily, weekly, monthly, or "trial" while the free trial runs. */
  planKind: string | null;
}

export interface AdminAssignment extends Assignment {
  declineReason: string | null;
}

export interface MealLog {
  householdId: string;
  date: string;
  meal: MealSlot;
  cookId: string;
  at: string;
  dishes: string[];
}

export interface AdminData {
  cooks: AdminCook[];
  homes: AdminHome[];
  assignments: AdminAssignment[];
  overrides: DayOverride[];
  logs: MealLog[];
  /** Meals with a dish to cook, for the days in `days`. A day that was not read counts as planned, so a missed visit is never hidden. */
  planned?: { days: string[]; meals: PlannedMeal[] };
}

export interface PlannedMeal {
  householdId: string;
  date: string;
  meal: string;
  dish: string;
  /** On hold for a safety check when the cook was due, so the cook's app did not show it. */
  held?: boolean;
  /** The cook has started. */
  cooking?: boolean;
}

/** The day was read and no confirmed week has a dish for this meal, so the cook had nothing to come for. */
export const nothingPlanned = (data: AdminData, householdId: string, meal: MealSlot, date: string): boolean =>
  !!data.planned?.days.includes(date) && !data.planned.meals.some((p) => p.householdId === householdId && p.meal === meal && p.date === date);

/** The meal was planned but on hold when the cook was due, so nobody was told to come. */
export const heldForCheck = (data: AdminData, householdId: string, meal: MealSlot, date: string): boolean =>
  !!data.planned?.meals.some((p) => p.householdId === householdId && p.meal === meal && p.date === date && p.held);

export const beingCooked = (data: AdminData, householdId: string, meal: MealSlot, date: string): boolean =>
  !!data.planned?.meals.some((p) => p.householdId === householdId && p.meal === meal && p.date === date && p.cooking);

export const MEAL_ORDER: MealSlot[] = ["breakfast", "lunch", "snack", "dinner"];

/** When a cook visits for each meal. The design gives no time field, so a home's visits use these. */
export const VISIT_WINDOWS: Record<MealSlot, { start: string; end: string }> = {
  breakfast: { start: "08:00", end: "09:00" },
  lunch: { start: "11:00", end: "12:00" },
  snack: { start: "16:00", end: "17:00" },
  dinner: { start: "18:30", end: "19:30" },
};
