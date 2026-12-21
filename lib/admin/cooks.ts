import { can } from "../auth/permissions";
import { validatePin } from "../auth/pin";
import type { SessionUser } from "../auth/types";
import type { Assignment, Cook } from "./types";
import { LIVE } from "./types";

const NO_RIGHT = "You cannot manage cooks";

export type AddCookResult =
  | { ok: true; cook: Cook; /** The PIN, for showing the admin once. It is never stored or logged. */ showOnce: string; audit: { action: "add_cook"; subject: string } }
  | { ok: false; error: string };

/**
 * Adds a cook (AC-ADM-19). A new cook starts as `submitted`, so verification still has to approve them before
 * they can be assigned. The database function from spec 003 stores only a bcrypt hash of the PIN.
 */
export function addCook(user: SessionUser, input: { name: string; pin: string }, newId: () => string = () => crypto.randomUUID()): AddCookResult {
  if (!can(user, "manage_cooks")) return { ok: false, error: NO_RIGHT };
  const name = input.name.trim();
  if (name === "") return { ok: false, error: "Enter the cook's name" };
  const pin = validatePin(input.pin);
  if (!pin.ok) return { ok: false, error: pin.reason === "format" ? "The PIN must be 4 digits" : "Choose a PIN that is not easy to guess" };
  const cook: Cook = { id: newId(), name, status: "submitted", active: true, suspended: false, travelAreas: [], skills: [], availability: [], leaveDates: [] };
  return { ok: true, cook, showOnce: input.pin, audit: { action: "add_cook", subject: name } };
}

export type CookResult = { ok: true; cook: Cook } | { ok: false; error: string };

/** Turning a cook off stops sign-in and keeps their logs (AC-ADM-20). */
export function turnOff(user: SessionUser, cook: Cook): CookResult {
  if (!can(user, "manage_cooks")) return { ok: false, error: NO_RIGHT };
  return { ok: true, cook: { ...cook, active: false } };
}

const endsBefore = (a: Assignment, today: string) => a.endDate !== null && a.endDate < today;

/** The cook's assignments that still run today or later: these need a new cook before the cook can be deleted. */
export function upcomingFor(cookId: string, assignments: Assignment[], today: string): Assignment[] {
  return assignments.filter((a) => a.cookId === cookId && LIVE.includes(a.status) && !endsBefore(a, today));
}

export type DeleteResult =
  | { ok: true; moves: { assignmentId: string; toCookId: string }[] }
  | { ok: false; error: string; missing?: string[] };

/** Deleting a cook needs a replacement picked for every upcoming assignment first (AC-ADM-20). */
export function deleteCook(user: SessionUser, cook: Cook, assignments: Assignment[], replacements: Record<string, string>, today: string): DeleteResult {
  if (!can(user, "manage_cooks")) return { ok: false, error: NO_RIGHT };
  const upcoming = upcomingFor(cook.id, assignments, today);
  const missing = upcoming.filter((a) => !replacements[a.id]).map((a) => a.id);
  if (missing.length > 0) return { ok: false, error: "Choose a replacement cook for each upcoming meal first", missing };
  if (upcoming.some((a) => replacements[a.id] === cook.id)) return { ok: false, error: "The replacement must be a different cook" };
  return { ok: true, moves: upcoming.map((a) => ({ assignmentId: a.id, toCookId: replacements[a.id] })) };
}

function addDay(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

export type StopResult = { ok: true; ended: Assignment[]; queued: Assignment[] } | { ok: false; error: string };

/**
 * "Stop after today" (AC-ADM-21). Running assignments end today and a new request from tomorrow goes to the queue;
 * assignments that have not started go straight back to the queue with no cook.
 */
export function stopAfterToday(user: SessionUser, cookId: string, assignments: Assignment[], today: string, newId: () => string): StopResult {
  if (!can(user, "manage_cooks")) return { ok: false, error: NO_RIGHT };
  const ended: Assignment[] = [];
  const queued: Assignment[] = [];
  for (const a of assignments) {
    if (a.cookId !== cookId || !LIVE.includes(a.status)) continue;
    if (a.startDate > today) {
      queued.push({ ...a, cookId: null, status: "needs_assignment" });
    } else if (a.endDate === null || a.endDate > today) {
      ended.push({ ...a, endDate: today });
      queued.push({ ...a, id: newId(), cookId: null, status: "needs_assignment", startDate: addDay(today) });
    }
  }
  return { ok: true, ended, queued };
}
