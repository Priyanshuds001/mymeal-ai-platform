/**
 * What a paused day or a skipped day does to the bill (spec 010 AC-SUB-15, 16). The unit is one calendar day of service.
 * A daily plan simply does not bill that day. A weekly or monthly plan turns it into a credit day: the paid period is extended by
 * one day each. Credit is never paid back as money (refunds are P2, by an admin).
 */
import { addDays, daysBetween } from "./lifecycle";
import type { BillingKind } from "./plans";

export interface ServiceDay {
  date: string;
  /** The household or subscription was paused that day (006 pause or a subscription pause). */
  paused: boolean;
  /** Every meal of the day was skipped. A single skipped meal on a day with other meals still counts as service (no part-day credit). */
  allMealsSkipped: boolean;
  /** The change was made after the 6 pm cut-off the day before (006 AC-PLN-14), so it does not earn a credit. */
  afterCutoff: boolean;
}

/** Whether this day is not charged. A change after the cut-off is still cooked, so it is charged. */
export const isFreeDay = (d: ServiceDay): boolean => (d.paused || d.allMealsSkipped) && !d.afterCutoff;

/** Days on a daily plan that are billed. */
export const billedDays = (days: readonly ServiceDay[]): number => days.filter((d) => !isFreeDay(d)).length;

/** Credit days earned on a weekly or monthly plan; a daily plan earns none because it is simply not billed. */
export function creditDays(kind: BillingKind, days: readonly ServiceDay[]): number {
  if (kind === "daily") return 0;
  return days.filter(isFreeDay).length;
}

/** AC-SUB-16: credit from a pause can never be more than the days actually paused. */
export function pauseCredit(kind: BillingKind, pausedFromIso: string, resumedOnIso: string): number {
  if (kind === "daily") return 0;
  return Math.max(0, daysBetween(pausedFromIso, resumedOnIso));
}

/** The paid period is pushed back by one day for each credit day. */
export const extendedPeriodEnd = (periodEndIso: string, credit: number): string => addDays(periodEndIso, Math.max(0, Math.floor(credit)));
