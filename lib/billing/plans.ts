/**
 * Plan kinds and prices (spec 010 AC-SUB-01, 08). Prices come from the `plan_prices` table, never from code or from the phone.
 * Money is whole paise; the screen turns it into rupees only to show it.
 */
export const KINDS = ["daily", "weekly", "monthly"] as const;
export type BillingKind = (typeof KINDS)[number];
export type Choice = "trial" | BillingKind;

export interface PriceRow {
  kind: BillingKind;
  pricePaise: number;
  active: boolean;
}

export const KIND_LABEL: Record<BillingKind, string> = { daily: "Daily", weekly: "Weekly", monthly: "Monthly" };
export const KIND_NOTE: Record<BillingKind, string> = { daily: "Pay as you go", weekly: "Billed weekly", monthly: "Billed monthly" };
/** Days one payment covers. A month is 30 service days so credit days and renewals stay simple. */
export const PERIOD_DAYS: Record<BillingKind, number> = { daily: 1, weekly: 7, monthly: 30 };

/** The price of a kind, or null when there is no active, positive price: the screen then says "Not available yet" (AC-SUB-01). */
export function priceFor(prices: readonly PriceRow[], kind: BillingKind): number | null {
  const row = prices.find((p) => p.kind === kind && p.active);
  if (!row || !Number.isInteger(row.pricePaise) || row.pricePaise <= 0) return null;
  return row.pricePaise;
}

const RUPEES = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2, minimumFractionDigits: 0 });
/** 150000 paise is "₹1,500"; 150050 is "₹1,500.50". */
export function formatRupees(paise: number): string {
  return `₹${RUPEES.format(paise / 100)}`;
}

export interface TotalToday {
  /** "Free", "₹1,500" or "Not available yet". */
  label: string;
  paise: number;
  /** True when the customer can go on: a trial, or a kind that has a price. */
  canContinue: boolean;
  /** The button text on the Choose a plan screen. */
  action: string;
}

export function totalToday(choice: Choice, prices: readonly PriceRow[]): TotalToday {
  if (choice === "trial") return { label: "Free", paise: 0, canContinue: true, action: "Start free trial" };
  const p = priceFor(prices, choice);
  if (p === null) return { label: "Not available yet", paise: 0, canContinue: false, action: "Not available yet" };
  return { label: formatRupees(p), paise: p, canContinue: true, action: `Pay ${formatRupees(p)}` };
}
