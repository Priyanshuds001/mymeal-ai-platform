import { parseIsoDate, weekdayIndex } from "../onboarding/dates";
import type { Assignment, Cook, MealSlot, Window } from "./types";
import { BOOKED, LIVE } from "./types";

/** Date ranges overlap when each starts on or before the other ends; an open end (null) never ends. */
export function datesOverlap(a: { start: string; end: string | null }, b: { start: string; end: string | null }): boolean {
  return (a.end === null || b.start <= a.end) && (b.end === null || a.start <= b.end);
}

export const windowsOverlap = (a: Window, b: Window): boolean => a.start < b.end && b.start < a.end;
export const windowCovers = (outer: Window, inner: Window): boolean => outer.start <= inner.start && inner.end <= outer.end;

const runsOn = (a: Assignment, date: string) => a.startDate <= date && (a.endDate === null || date <= a.endDate);

/** A live assignment that runs on `date`. */
export const isLiveOn = (a: Assignment, date: string): boolean => LIVE.includes(a.status) && runsOn(a, date);

/** The cook has been asked and has not accepted. The booking still blocks the time, but nobody is coming yet, even with a one-day change (0059). */
export const awaitingReply = (a: Assignment): boolean => a.status === "requested";

/** The booking to show for a meal on `date`: one a cook accepted, before one still waiting for a reply. */
export function bookingOn<T extends Assignment>(assignments: T[], householdId: string, meal: MealSlot, date: string): T | undefined {
  const live = assignments.filter((a) => a.householdId === householdId && a.meals.includes(meal) && isLiveOn(a, date));
  return live.find((a) => !awaitingReply(a)) ?? live[0];
}

/** Weekday 0 (Monday) to 6 for a YYYY-MM-DD date, or null for a bad date. */
export function weekdayOf(date: string): number | null {
  const d = parseIsoDate(date);
  return d ? weekdayIndex(d) : null;
}

/** Is the cook free for `window` on `date`: inside their availability, not on leave, and not already booked then, also by a paused home. */
export function cookFreeOn(cook: Cook, assignments: Assignment[], date: string, window: Window): boolean {
  const weekday = weekdayOf(date);
  if (weekday === null || cook.leaveDates.includes(date)) return false;
  if (!cook.availability.some((s) => s.weekday === weekday && windowCovers(s, window))) return false;
  return !assignments.some((a) => a.cookId === cook.id && BOOKED.includes(a.status) && runsOn(a, date) && windowsOverlap(a.window, window));
}
