import { listedMedicines } from "../domain/medicines";
import { dayBefore, parseIsoDate } from "./dates";
import { ageOf, ADULT_AGE } from "./member";
import type { FastingRule, MemberAnswers } from "./types";

/** SRS FR-CUS-16 leaves the time open; the default is 6 pm the day before (spec 004, open questions). */
export const DEFAULT_CUTOFF_HOUR = 18;

export type FastingCheck = { ok: true } | { ok: false; error: string };

export function validateFasting(rule: FastingRule): FastingCheck {
  if (rule === null || typeof rule !== "object") return { ok: false, error: "Choose how the fast repeats" };
  if (rule.rockSalt !== undefined && typeof rule.rockSalt !== "boolean") return { ok: false, error: "Rock salt must be yes or no" };
  if (rule.type !== "upvas_food" && rule.type !== "fruits_milk") return { ok: false, error: "Choose upvas food or fruits and milk" };
  if (rule.kind === "date") return parseIsoDate(rule.onDate) ? { ok: true } : { ok: false, error: "Enter a valid date" };
  if (rule.kind === "weekday") {
    return Number.isInteger(rule.weekday) && rule.weekday >= 0 && rule.weekday <= 6 ? { ok: true } : { ok: false, error: "Choose a weekday" };
  }
  if (rule.kind === "festival") return typeof rule.festival === "string" && rule.festival.trim() !== "" ? { ok: true } : { ok: false, error: "Choose a festival" };
  return { ok: false, error: "Choose how the fast repeats" };
}

/**
 * AC-ONB-23: a change made before the cut-off the day before applies to that day;
 * after it, from the next occurrence. `nowLocal` is YYYY-MM-DDTHH:mm in the customer's time.
 */
export function changeAppliesFrom(nowLocal: string, fastingDate: string, cutoffHour = DEFAULT_CUTOFF_HOUR): "this_occurrence" | "next_occurrence" {
  const prev = dayBefore(fastingDate);
  if (!prev || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(nowLocal) || !Number.isInteger(cutoffHour) || cutoffHour < 0 || cutoffHour > 23) return "next_occurrence";
  const cutoff = `${prev}T${String(cutoffHour).padStart(2, "0")}:00`;
  return nowLocal.slice(0, 16) < cutoff ? "this_occurrence" : "next_occurrence";
}

/** AC-ONB-24: a fast for someone with a condition, a pregnancy or under 18 is checked by a dietitian. */
export function fastingNeedsReview(m: MemberAnswers, today: string): boolean {
  const age = ageOf(m, today);
  return (
    (m.conditions?.length ?? 0) > 0 ||
    (m.typedConditions?.length ?? 0) > 0 ||
    listedMedicines(m.medicines).length > 0 ||
    m.pregnant === true ||
    m.breastfeeding === true ||
    age === null ||
    age < ADULT_AGE
  );
}
