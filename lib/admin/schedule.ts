import { can } from "../auth/permissions";
import type { SessionUser } from "../auth/types";
import { cookFreeOn, isLiveOn, weekdayOf } from "./overlap";
import type { Assignment, Cook, MealSlot } from "./types";
import { LIVE } from "./types";

/** One cook for one day in place of the assignment's own cook (AC-ADM-16). */
export interface DayOverride {
  assignmentId: string;
  date: string;
  cookId: string;
}

export type OverrideResult =
  | { ok: true; override: DayOverride; overrideReason?: string }
  | { ok: false; error: string };

/**
 * Changes the cook for a single day without touching the assignment. The cook must be approved and free that day;
 * an admin can still save with a reason, which the caller audit-logs.
 */
export function changeForDay(user: SessionUser, a: Assignment, date: string, cook: Cook, assignments: Assignment[], reason?: string): OverrideResult {
  if (!can(user, "assign_cooks")) return { ok: false, error: "You cannot assign cooks" };
  if (weekdayOf(date) === null) return { ok: false, error: "Check the date" };
  if (!isLiveOn(a, date)) return { ok: false, error: "This home has no visit on that day" };
  if (cook.status !== "approved" || !cook.active || cook.suspended) return { ok: false, error: `${cook.name} cannot take visits` };
  const others = assignments.filter((o) => o.id !== a.id && LIVE.includes(o.status));
  if (!cookFreeOn(cook, others, date, a.window)) {
    const why = reason?.trim() ?? "";
    if (why === "") return { ok: false, error: `${cook.name} is not free that day. Give a reason to continue` };
    return { ok: true, override: { assignmentId: a.id, date, cookId: cook.id }, overrideReason: why };
  }
  return { ok: true, override: { assignmentId: a.id, date, cookId: cook.id } };
}

export type MealState = "logged" | "missed" | "upcoming" | "unassigned";

export interface ScheduleRow {
  date: string;
  householdId: string;
  assignmentId: string;
  meal: MealSlot;
  cookId: string | null;
  overridden: boolean;
  state: MealState;
}

const SLOT_ORDER: MealSlot[] = ["breakfast", "lunch", "snack", "dinner"];
const slotRank = (m: MealSlot) => {
  const i = SLOT_ORDER.indexOf(m);
  return i === -1 ? SLOT_ORDER.length : i;
};

function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/**
 * A week of every home and meal with its cook, from the Monday given (AC-ADM-18).
 * `logged` holds `householdId|date|meal` keys for meals the cook has logged. A past meal that was not logged is missed.
 * Homes still waiting for a cook show as unassigned so the screen can offer Assign.
 */
export function weekSchedule(assignments: Assignment[], overrides: DayOverride[], logged: Set<string>, weekStart: string, today: string): ScheduleRow[] {
  const rows: ScheduleRow[] = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(weekStart, i);
    for (const a of assignments) {
      const waiting = a.status === "needs_assignment";
      if (!waiting && !LIVE.includes(a.status)) continue;
      if (a.startDate > date || (a.endDate !== null && date > a.endDate)) continue;
      const day = overrides.find((o) => o.assignmentId === a.id && o.date === date);
      for (const meal of a.meals) {
        const cookId = waiting ? null : (day?.cookId ?? a.cookId);
        const state: MealState = cookId === null ? "unassigned" : logged.has(`${a.householdId}|${date}|${meal}`) ? "logged" : date < today ? "missed" : "upcoming";
        rows.push({ date, householdId: a.householdId, assignmentId: a.id, meal, cookId, overridden: day !== undefined && !waiting, state });
      }
    }
  }
  return rows.sort((x, y) => x.date.localeCompare(y.date) || x.householdId.localeCompare(y.householdId) || slotRank(x.meal) - slotRank(y.meal));
}

export interface AssignmentRow {
  householdId: string;
  assignmentId: string;
  meal: MealSlot;
  cookId: string | null;
  status: Assignment["status"];
  startDate: string;
  endDate: string | null;
}

/** Every home and meal with its cook and end date, by home then start date (the all assignments list). */
export function allAssignments(assignments: Assignment[]): AssignmentRow[] {
  const rows = assignments.flatMap((a) =>
    a.meals.map((meal) => ({ householdId: a.householdId, assignmentId: a.id, meal, cookId: a.cookId, status: a.status, startDate: a.startDate, endDate: a.endDate })),
  );
  return rows.sort((x, y) => x.householdId.localeCompare(y.householdId) || x.startDate.localeCompare(y.startDate) || slotRank(x.meal) - slotRank(y.meal));
}
