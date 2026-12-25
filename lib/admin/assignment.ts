import { can } from "../auth/permissions";
import type { SessionUser } from "../auth/types";
import { datesOverlap, isLiveOn, weekdayOf, windowCovers, windowsOverlap } from "./overlap";
import type { Assignment, AssignmentStatus, Cook, Household } from "./types";
import { BOOKED, LIVE } from "./types";

export type WarningKind = "cook_busy" | "home_covered" | "cook_on_leave" | "outside_availability" | "outside_area";
export interface Warning {
  kind: WarningKind;
  message: string;
}

export type AssignResult =
  | { ok: true; assignment: Assignment; warnings: Warning[]; overrideReason?: string }
  | { ok: false; error: string; warnings?: Warning[] };

export interface AssignContext {
  /** Every assignment in the system the rules need to compare with. */
  assignments: Assignment[];
  household: Household;
  /** An admin's reason for saving despite warnings (AC-ADM-14). It never overrides an unapproved cook. */
  override?: { reason: string };
}

const refuse = (error: string, warnings?: Warning[]): { ok: false; error: string; warnings?: Warning[] } => ({ ok: false, error, warnings });
const validDate = (d: string) => weekdayOf(d) !== null;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The day before a YYYY-MM-DD date. */
function dayBefore(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

/** The dates in the period whose weekday needs checking: the first seven days, or until the end if sooner. */
function firstWeek(a: Assignment): string[] {
  const out: string[] = [];
  const [y, m, d] = a.startDate.split("-").map(Number);
  for (let i = 0; i < 7; i++) {
    const day = new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10);
    if (a.endDate !== null && day > a.endDate) break;
    out.push(day);
  }
  return out;
}

function clashes(a: Assignment, cook: Cook, ctx: AssignContext): Warning[] {
  const others = ctx.assignments.filter((o) => o.id !== a.id && BOOKED.includes(o.status));
  const period = { start: a.startDate, end: a.endDate };
  const out: Warning[] = [];

  const busy = others.filter((o) => o.cookId === cook.id && datesOverlap(period, { start: o.startDate, end: o.endDate }) && windowsOverlap(o.window, a.window));
  if (busy.length) {
    const paused = busy.every((o) => o.status === "paused");
    out.push({ kind: "cook_busy", message: paused ? `${cook.name}'s time then is kept for a paused home` : `${cook.name} already has a home at that time` });
  }
  if (others.some((o) => o.householdId === a.householdId && o.cookId !== null && datesOverlap(period, { start: o.startDate, end: o.endDate }) && o.meals.some((m) => a.meals.includes(m)))) {
    out.push({ kind: "home_covered", message: "This home already has a cook for those meals and dates" });
  }
  if (cook.leaveDates.some((d) => d >= a.startDate && (a.endDate === null || d <= a.endDate))) {
    out.push({ kind: "cook_on_leave", message: `${cook.name} is on leave in this period` });
  }
  const outside = firstWeek(a).some((day) => {
    const weekday = weekdayOf(day);
    return !cook.availability.some((s) => s.weekday === weekday && windowCovers(s, a.window));
  });
  if (outside) out.push({ kind: "outside_availability", message: `The visit is outside ${cook.name}'s availability` });

  const area = ctx.household.area;
  // the database sends null for a home or cook with no area
  if (area && !((cook.area && same(cook.area, area)) || cook.travelAreas.some((t) => same(t, area)))) {
    out.push({ kind: "outside_area", message: `${cook.name} does not cook in ${area}` });
  }
  return out;
}

/**
 * Asks a cook to take a home (AC-ADM-11 to 14). The assignment becomes `requested`; the cook must accept.
 * A cook who is not approved, turned off or suspended is refused. Other clashes are warnings an admin can
 * save past by giving a reason. Nothing here picks or ranks a cook: the admin passes the cook in.
 */
export function assign(user: SessionUser, a: Assignment, cook: Cook, ctx: AssignContext): AssignResult {
  if (!can(user, "assign_cooks")) return refuse("You cannot assign cooks");
  if (a.status !== "needs_assignment") return refuse("This home already has a cook or is not waiting for one");
  if (cook.status !== "approved" || !cook.active || cook.suspended) return refuse(`${cook.name} cannot take new homes`);
  if (a.meals.length === 0) return refuse("Choose at least one meal");
  if (!validDate(a.startDate) || (a.endDate !== null && !validDate(a.endDate))) return refuse("Check the dates");
  if (a.endDate !== null && a.endDate < a.startDate) return refuse("The end date is before the start date");
  if (!(a.window.start < a.window.end)) return refuse("The visit must end after it starts");

  const warnings = clashes(a, cook, ctx);
  const assigned: Assignment = { ...a, status: "requested", cookId: cook.id, householdId: ctx.household.id };
  if (warnings.length === 0) return { ok: true, assignment: assigned, warnings };

  const reason = ctx.override?.reason?.trim() ?? "";
  if (reason === "") return refuse("Fix the warnings or give a reason to continue", warnings);
  return { ok: true, assignment: assigned, warnings, overrideReason: reason };
}

export type RespondResult =
  | { ok: true; assignment: Assignment; declinedBy?: string; reason?: string }
  | { ok: false; error: string };

/** The cook's answer to a request (AC-ADM-13). A decline sends the home back to the queue and keeps who declined and why. */
export function respond(a: Assignment, answer: "accept" | "decline", opts: { reason?: string } = {}): RespondResult {
  if (a.status !== "requested" || a.cookId === null) return { ok: false, error: "There is no request to answer" };
  if (answer === "accept") return { ok: true, assignment: { ...a, status: "accepted" } };
  const reason = opts.reason?.trim() ?? "";
  if (reason === "") return { ok: false, error: "Give a reason for declining" };
  return { ok: true, assignment: { ...a, status: "needs_assignment", cookId: null }, declinedBy: a.cookId, reason };
}

const PATH: Record<AssignmentStatus, AssignmentStatus[]> = {
  needs_assignment: ["requested", "cancelled"],
  requested: ["accepted", "needs_assignment", "cancelled"],
  accepted: ["active", "cancelled"],
  active: ["completed", "paused", "cancelled"],
  paused: ["active", "cancelled"],
  completed: [],
  cancelled: [],
};

/** The only moves the spec allows (AC-ADM-12). */
export const canMove = (from: AssignmentStatus, to: AssignmentStatus): boolean => PATH[from]?.includes(to) ?? false;

/** An admin moves an assignment along its path; an illegal step is refused with a message. */
export function moveAssignment(user: SessionUser, a: Assignment, to: AssignmentStatus): RespondResult {
  if (!can(user, "assign_cooks")) return { ok: false, error: "You cannot change assignments" };
  if (!canMove(a.status, to)) return { ok: false, error: `An assignment cannot go from ${a.status} to ${to}` };
  return { ok: true, assignment: { ...a, status: to } };
}

export type ReplaceResult =
  | { ok: true; ended: Assignment; created: Assignment; warnings: Warning[]; overrideReason?: string }
  | { ok: false; error: string; warnings?: Warning[] };

/**
 * Replaces a home's cook from `onDate` (AC-ADM-15). The old assignment ends the day before and a new request
 * starts on `onDate` for the same meals and window. Visits already logged stay with the old cook.
 */
export function replaceCook(user: SessionUser, current: Assignment, newCook: Cook, onDate: string, ctx: AssignContext & { newId: () => string }): ReplaceResult {
  if (!can(user, "assign_cooks")) return refuse("You cannot assign cooks");
  if (!LIVE.includes(current.status) || current.cookId === null) return refuse("This home has no cook to replace");
  if (current.cookId === newCook.id) return refuse("Choose a different cook");
  if (!validDate(onDate)) return refuse("Check the date");

  const next: Assignment = { ...current, id: ctx.newId(), cookId: null, status: "needs_assignment", startDate: onDate };
  const made = assign(user, next, newCook, { ...ctx, assignments: ctx.assignments.filter((o) => o.id !== current.id) });
  if (!made.ok) return made;

  const started = current.startDate <= dayBefore(onDate);
  const ended: Assignment = { ...current, endDate: dayBefore(onDate), status: started ? "completed" : "cancelled" };
  return { ok: true, ended, created: made.assignment, warnings: made.warnings, overrideReason: made.overrideReason };
}

export { isLiveOn };
