import { addDays, daysBetween, type SubStatus } from "./lifecycle";
import { PERIOD_DAYS, priceFor, type BillingKind, type PriceRow } from "./plans";

/** AC-SUB-25: a family may renew from this many days before the last paid day. The database repeats these rules (0109). */
export const RENEW_DAYS_BEFORE = 3;

export interface RenewalInput {
  status: SubStatus;
  isTrial: boolean;
  kind: BillingKind | null;
  nextKind: BillingKind | null;
  periodEndsOn: string | null;
  graceUntil: string | null;
}

export interface Renewal {
  kind: BillingKind;
  /** Null when this plan has no price: it cannot be renewed yet. */
  pricePaise: number | null;
  /** The last paid day after renewing. */
  newEnd: string;
  /** The last day to pay before the plan ends. */
  payBy: string;
  /** The paid days are over and the grace days are running. */
  late: boolean;
}

/** What the Renew button offers today, or null when there is nothing to renew. */
export function renewalFor(s: RenewalInput, prices: readonly PriceRow[], graceDays: number, today: string): Renewal | null {
  const kind = s.nextKind ?? s.kind;
  if (s.status !== "active" || s.isTrial || !kind || !s.periodEndsOn) return null;
  const graceEnd = addDays(s.periodEndsOn, graceDays);
  const payBy = s.graceUntil && s.graceUntil > graceEnd ? s.graceUntil : graceEnd;
  if (daysBetween(today, s.periodEndsOn) > RENEW_DAYS_BEFORE || today > payBy) return null;
  // new days follow the last paid day; only when they would all be over already do they start today (a late daily plan)
  const next = addDays(s.periodEndsOn, PERIOD_DAYS[kind]);
  return { kind, pricePaise: priceFor(prices, kind), newEnd: next < today ? addDays(today, PERIOD_DAYS[kind]) : next, payBy, late: s.periodEndsOn < today };
}
