import { daysBetween, parseIsoDate } from "../onboarding/dates";
import { isBeforeCutoff, mealDate } from "./cutoff";
import { findMeal, mealIsStale, mealKey } from "./plan";
import type { Pause, ReviewPlan } from "./types";

export const MAX_PAUSE_DAYS = 30;

export type SkipResult =
  | { ok: true; plan: ReviewPlan; notifyCook: boolean }
  | { ok: false; error: "no_such_meal" | "after_cutoff" | "already_skipped" | "plan_closed" };

/** AC-PLN-15: skipping removes a meal. It never adds one, so an approved plan stays approved (AC-PLN-23). */
export function skipMeal(plan: ReviewPlan, key: string, now: Date, reason: "skipped" | "paused" = "skipped"): SkipResult {
  if (plan.status === "rejected") return { ok: false, error: "plan_closed" };
  const meal = findMeal(plan, key);
  if (!meal) return { ok: false, error: "no_such_meal" };
  if (meal.skip) return { ok: false, error: "already_skipped" };
  if (!isBeforeCutoff(mealDate(plan.startDate, meal.day), now)) return { ok: false, error: "after_cutoff" };
  return { ok: true, plan: { ...plan, meals: plan.meals.map((m) => (mealKey(m) === key ? { ...m, skip: { reason } } : m)) }, notifyCook: true };
}

export type UnskipResult = { ok: true; plan: ReviewPlan; notifyCook: boolean } | { ok: false; error: "no_such_meal" | "after_cutoff" | "not_skipped" | "plan_closed" | "needs_check" };

/**
 * AC-PLN-15: puts back a meal the customer skipped, until its cut-off. A paused meal comes back with its pause, not here. The database
 * also refuses one that breaks a fast, falls in a pause, or was left out of a dietitian's check (migration 0098).
 */
export function unskipMeal(plan: ReviewPlan, key: string, now: Date, hasConsent: (personId: string) => boolean): UnskipResult {
  if (plan.status === "rejected" || plan.status === "completed") return { ok: false, error: "plan_closed" };
  const meal = findMeal(plan, key);
  if (!meal) return { ok: false, error: "no_such_meal" };
  if (meal.skip?.reason !== "skipped") return { ok: false, error: "not_skipped" };
  if (!isBeforeCutoff(mealDate(plan.startDate, meal.day), now)) return { ok: false, error: "after_cutoff" };
  if (mealIsStale(plan, meal, hasConsent)) return { ok: false, error: "needs_check" };
  const { skip: _skip, ...rest } = meal;
  return { ok: true, plan: { ...plan, meals: plan.meals.map((m) => (mealKey(m) === key ? rest : m)) }, notifyCook: true };
}

export type PauseCheck = { ok: true } | { ok: false; error: "bad_date" | "end_before_start" | "start_in_past" | "too_long" | "overlaps" };

export function validatePause(input: { start: string; end: string; today: string; existing: Pause[] }): PauseCheck {
  const s = parseIsoDate(input.start);
  const e = parseIsoDate(input.end);
  const t = parseIsoDate(input.today);
  if (!s || !e || !t) return { ok: false, error: "bad_date" };
  if (daysBetween(s, e) < 0) return { ok: false, error: "end_before_start" };
  if (daysBetween(t, s) < 0) return { ok: false, error: "start_in_past" };
  if (daysBetween(s, e) + 1 > MAX_PAUSE_DAYS) return { ok: false, error: "too_long" };
  if (input.existing.some((p) => input.start <= p.end && input.end >= p.start)) return { ok: false, error: "overlaps" };
  return { ok: true };
}

const inRange = (date: string, start: string, end: string) => date >= start && date <= end;

/** AC-PLN-16: every meal in the range that is still before its cut-off is skipped as "paused"; the cook hears once. */
export function applyPause(plan: ReviewPlan, pause: Pause, now: Date): { plan: ReviewPlan; skippedCount: number; notifyCook: boolean } {
  let count = 0;
  const meals = plan.meals.map((m) => {
    const date = mealDate(plan.startDate, m.day);
    if (m.skip || !inRange(date, pause.start, pause.end) || !isBeforeCutoff(date, now)) return m;
    count++;
    return { ...m, skip: { reason: "paused" as const } };
  });
  return { plan: { ...plan, meals }, skippedCount: count, notifyCook: count > 0 };
}

/**
 * AC-PLN-17: shorten (give the new last day) or cancel (null) a pause. Only meals skipped *because of the pause*,
 * still before their cut-off and whose safety check is still good come back (everyone eating it has consent and nobody's health
 * data changed since it was checked). A meal the customer skipped herself stays skipped, a closed plan is left alone, and on a
 * confirmed plan a returning meal is marked changed so the cook is told.
 */
export function endPause(
  plan: ReviewPlan,
  pause: Pause,
  newEnd: string | null,
  now: Date,
  hasConsent: (personId: string) => boolean,
): { plan: ReviewPlan; resumedCount: number } {
  if (plan.status === "rejected" || plan.status === "completed") return { plan, resumedCount: 0 };
  let count = 0;
  const from = newEnd === null ? pause.start : nextDay(newEnd);
  const told = plan.status === "confirmed" || plan.status === "in_progress";
  const meals = plan.meals.map((m) => {
    const date = mealDate(plan.startDate, m.day);
    if (m.skip?.reason !== "paused" || !inRange(date, from, pause.end) || !isBeforeCutoff(date, now)) return m;
    if (mealIsStale(plan, m, hasConsent)) return m;
    count++;
    const { skip: _skip, ...rest } = m;
    return told ? { ...rest, changedAfterConfirm: true } : rest;
  });
  return { plan: { ...plan, meals }, resumedCount: count };
}

function nextDay(date: string): string {
  const p = parseIsoDate(date)!;
  return new Date(Date.UTC(p.y, p.m - 1, p.d + 1)).toISOString().slice(0, 10);
}
