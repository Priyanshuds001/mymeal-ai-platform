import type { MealSlot } from "../ai/types";
import type { CookStatus } from "./verification";

export type { MealSlot };

/** A visit window in the cook's day, "HH:MM" to "HH:MM". */
export interface Window {
  start: string;
  end: string;
}

export interface Cook {
  id: string;
  name: string;
  status: CookStatus;
  /** False once an admin has turned the cook off: sign-in stops, logs stay (AC-ADM-20). */
  active: boolean;
  /** True while a complaint review is pending (AC-ADM-30). */
  suspended: boolean;
  area?: string;
  travelAreas: string[];
  skills: string[];
  /** Weekday 0 is Monday, as in 004. */
  availability: (Window & { weekday: number })[];
  /** Dates (YYYY-MM-DD) the cook is on leave. */
  leaveDates: string[];
}

export type AssignmentStatus = "needs_assignment" | "requested" | "accepted" | "active" | "completed" | "paused" | "cancelled";

export interface Assignment {
  id: string;
  householdId: string;
  cookId: string | null;
  status: AssignmentStatus;
  meals: MealSlot[];
  /** YYYY-MM-DD. */
  startDate: string;
  /** YYYY-MM-DD, or null while open-ended. */
  endDate: string | null;
  window: Window;
}

export interface Household {
  id: string;
  area?: string;
}

/** Assignments that take up a cook's and a home's time. */
export const LIVE: readonly AssignmentStatus[] = ["requested", "accepted", "active"];
/** Assignments that keep the cook's hour. A paused home has no visits, but keeps its cook for when it resumes (AC-ADM-14). */
export const BOOKED: readonly AssignmentStatus[] = [...LIVE, "paused"];
