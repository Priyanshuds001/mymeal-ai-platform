import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { canDo, planOffer, refusal } from "./access";
import { billedDays, creditDays, extendedPeriodEnd, isFreeDay, pauseCredit, type ServiceDay } from "./credit";
import { invoiceLines, invoiceNumber, invoiceRow, sequenceOf } from "./invoice";
import { addDays, canMove, graceDaysLeft, isOpen, pendingExpired, periodEndWords, statusLabel, trialEndsOn, trialNoticeDue, trialNoticeText } from "./lifecycle";
import { formatRupees, priceFor, totalToday, type PriceRow } from "./plans";

const PRICES: PriceRow[] = [
  { kind: "daily", pricePaise: 25000, active: true },
  { kind: "weekly", pricePaise: 150000, active: true },
  { kind: "monthly", pricePaise: 550050, active: false },
];

describe("AC-SUB-01 prices come from the table, never made up", () => {
  it("returns the active price and nothing for an inactive, missing or non-positive one", () => {
    expect(priceFor(PRICES, "daily")).toBe(25000);
    expect(priceFor(PRICES, "monthly")).toBeNull();
    expect(priceFor([], "weekly")).toBeNull();
    expect(priceFor([{ kind: "daily", pricePaise: 0, active: true }], "daily")).toBeNull();
    expect(priceFor([{ kind: "daily", pricePaise: 12.5, active: true }], "daily")).toBeNull();
  });
  it("formats rupees in Indian grouping", () => {
    expect(formatRupees(150000)).toBe("₹1,500");
    expect(formatRupees(150050)).toBe("₹1,500.5");
    expect(formatRupees(10000000)).toBe("₹1,00,000");
  });
  it("shows Total today: Free for a trial, the price for a plan, 'Not available yet' without one", () => {
    expect(totalToday("trial", PRICES)).toMatchObject({ label: "Free", paise: 0, canContinue: true, action: "Start free trial" });
    expect(totalToday("weekly", PRICES)).toMatchObject({ label: "₹1,500", paise: 150000, canContinue: true });
    expect(totalToday("monthly", PRICES)).toMatchObject({ label: "Not available yet", paise: 0, canContinue: false });
  });
});

describe("AC-SUB-02, 05, 06, 11, 20 lifecycle", () => {
  it("allows only the listed moves; a cancelled or expired subscription cannot be revived", () => {
    expect(canMove("pending_payment", "active")).toBe(true);
    expect(canMove("active", "paused")).toBe(true);
    expect(canMove("paused", "active")).toBe(true);
    expect(canMove("paused", "expired")).toBe(true);
    expect(canMove("cancelled", "active")).toBe(false);
    expect(canMove("expired", "active")).toBe(false);
    expect(canMove("pending_payment", "paused")).toBe(false);
  });
  it("counts pending, active and paused as open (one per household)", () => {
    expect(isOpen("pending_payment") && isOpen("active") && isOpen("paused")).toBe(true);
    expect(isOpen("cancelled")).toBe(false);
    expect(isOpen("expired")).toBe(false);
  });
  it("sets the trial end from the trial days and refuses a bad length", () => {
    expect(trialEndsOn("2026-12-22")).toBe("2026-12-29");
    expect(trialEndsOn("2026-12-28", 14)).toBe("2027-01-11");
    expect(() => trialEndsOn("2026-12-22", 0)).toThrow("trial_days_invalid");
    expect(() => trialEndsOn("2026-12-22", 1.5)).toThrow("trial_days_invalid");
  });
  it("writes a trial notice 3 days and 1 day before the end, and on no other day", () => {
    expect(trialNoticeDue("2026-12-26", "2026-12-29")).toBe(3);
    expect(trialNoticeDue("2026-12-28", "2026-12-29")).toBe(1);
    expect(trialNoticeDue("2026-12-27", "2026-12-29")).toBeNull();
    expect(trialNoticeDue("2026-12-29", "2026-12-29")).toBeNull();
    expect(trialNoticeText(1)).toMatch(/tomorrow/);
    expect(trialNoticeText(3)).toMatch(/3 days/);
  });
  it("expires a pending subscription after 24 hours", () => {
    const made = "2026-12-22T10:00:00Z";
    expect(pendingExpired(made, new Date("2026-12-23T09:59:00Z"))).toBe(false);
    expect(pendingExpired(made, new Date("2026-12-23T10:01:00Z"))).toBe(true);
  });
  it("counts grace days down after a failed renewal", () => {
    expect(graceDaysLeft("2026-12-22", "2026-12-22")).toBe(3);
    expect(graceDaysLeft("2026-12-22", "2026-12-24")).toBe(1);
    expect(graceDaysLeft("2026-12-22", "2026-12-25")).toBe(0);
    expect(graceDaysLeft("2026-12-22", "2026-12-26")).toBeLessThan(0);
  });
  it("labels the status in the design's words", () => {
    expect(statusLabel("active", "2026-12-29", "2026-12-25", false)).toBe("On trial");
    expect(statusLabel("active", "2026-12-29", "2026-12-25", true)).toBe("Active");
    expect(statusLabel("active", null, "2026-12-25", true)).toBe("Active");
    expect(statusLabel("paused", null, "2026-12-25", true)).toBe("Paused");
    expect(statusLabel("cancelled", null, "2026-12-25", true)).toBe("Cancelled");
    expect(statusLabel("pending_payment", null, "2026-12-25", false)).toBe("Waiting for payment");
    // a plan that is over never says "next payment"
    expect(periodEndWords("expired")).toBe("paid until");
    expect(periodEndWords("cancelled")).toBe("service until");
    expect(periodEndWords("active")).toBe("next payment");
    expect(periodEndWords("active", true)).toBe("paid until");
  });
  it("adds days across a year end", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
  });
});

const day = (date: string, o: Partial<ServiceDay> = {}): ServiceDay => ({ date, paused: false, allMealsSkipped: false, afterCutoff: false, ...o });

describe("AC-SUB-15, 16 credit and billed days", () => {
  const week = [
    day("2026-12-22"),
    day("2026-12-23", { paused: true }),
    day("2026-12-24", { allMealsSkipped: true }),
    day("2026-12-25", { allMealsSkipped: true, afterCutoff: true }),
    day("2026-12-26"),
  ];
  it("treats a paused day or an all-meals-skipped day as free, unless it was changed after the cut-off", () => {
    expect(week.map(isFreeDay)).toEqual([false, true, true, false, false]);
  });
  it("does not bill a free day on a daily plan and gives no credit", () => {
    expect(billedDays(week)).toBe(3);
    expect(creditDays("daily", week)).toBe(0);
  });
  it("turns free days into credit days on a weekly or monthly plan", () => {
    expect(creditDays("weekly", week)).toBe(2);
    expect(creditDays("monthly", week)).toBe(2);
  });
  it("gives no part-day credit for one skipped meal", () => {
    expect(isFreeDay(day("2026-12-22"))).toBe(false);
  });
  it("never gives more pause credit than the days paused, and none on daily", () => {
    expect(pauseCredit("weekly", "2026-12-22", "2026-12-29")).toBe(7);
    expect(pauseCredit("weekly", "2026-12-29", "2026-12-22")).toBe(0);
    expect(pauseCredit("daily", "2026-12-22", "2026-12-29")).toBe(0);
  });
  it("extends the paid period by the credit days", () => {
    expect(extendedPeriodEnd("2026-12-28", 2)).toBe("2026-12-30");
    expect(extendedPeriodEnd("2026-12-28", -3)).toBe("2026-12-28");
  });
});

describe("AC-SUB-19 what each state allows", () => {
  const today = "2026-12-22";
  const i = (status: Parameters<typeof canDo>[0]["status"], endsOn: string | null = null) => ({ status, endsOn, today });
  it("always lets a customer view and choose a plan", () => {
    for (const s of [null, "pending_payment", "active", "paused", "cancelled", "expired"] as const) {
      expect(canDo(i(s), "view")).toBe(true);
      expect(canDo(i(s), "choose_plan")).toBe(true);
    }
  });
  it("lets an active subscription confirm a week and generate a plan", () => {
    expect(canDo(i("active"), "confirm_week")).toBe(true);
    expect(canDo(i("active"), "generate_plan")).toBe(true);
  });
  it("refuses pending, paused, expired and no subscription, with a plain reason", () => {
    for (const s of ["pending_payment", "paused", "expired", null] as const) expect(canDo(i(s), "confirm_week")).toBe(false);
    expect(refusal(i("pending_payment"), "confirm_week")).toMatch(/payment/);
    expect(refusal(i("paused"), "confirm_week")).toMatch(/paused/);
    expect(refusal(i("expired"), "generate_plan")).toMatch(/Choose a plan/);
    expect(refusal(i("active"), "confirm_week")).toBeNull();
  });
  it("offers a plan until the household has one, and not when that could not be read (AC-SUB-04)", () => {
    const row = (status: "pending_payment" | "active" | "paused" | "cancelled" | "expired", ends: string | null = null) => [{ status, trial_ends_on: null, period_ends_on: ends }];
    expect(planOffer([], today)).toEqual({ ended: false });
    expect(planOffer(row("expired"), today)).toEqual({ ended: true });
    expect(planOffer(row("cancelled", "2026-12-21"), today)).toEqual({ ended: true });
    expect(planOffer(row("cancelled", "2026-12-25"), today)).toBeNull();
    for (const s of ["active", "paused", "pending_payment"] as const) expect(planOffer(row(s), today)).toBeNull();
    expect(planOffer(null, today)).toBeNull();
  });
  it("keeps a cancelled plan working to its end date, and not after", () => {
    expect(canDo(i("cancelled", "2026-12-25"), "confirm_week")).toBe(true);
    expect(canDo(i("cancelled", "2026-12-22"), "confirm_week")).toBe(true);
    expect(canDo(i("cancelled", "2026-12-21"), "confirm_week")).toBe(false);
    expect(canDo(i("cancelled", null), "confirm_week")).toBe(false);
  });
  it("does not offer to pay while paused", () => {
    expect(canDo(i("paused"), "pay")).toBe(false);
    expect(canDo(i("pending_payment"), "pay")).toBe(true);
  });
});

describe("AC-SUB-13 invoices", () => {
  it("writes a gap-free INV-nnnn number and reads it back", () => {
    expect(invoiceNumber(412)).toBe("INV-0412");
    expect(invoiceNumber(1)).toBe("INV-0001");
    expect(invoiceNumber(12345)).toBe("INV-12345");
    expect(sequenceOf("INV-0412")).toBe(412);
    expect(sequenceOf("INV-12")).toBeNull();
    expect(sequenceOf("X-0412")).toBeNull();
    expect(() => invoiceNumber(0)).toThrow("invoice_sequence_invalid");
    expect(() => invoiceNumber(2.5)).toThrow("invoice_sequence_invalid");
  });
  it("describes the period and the amount, and shows the row as the design does", () => {
    expect(invoiceLines("weekly", "2026-12-14", "2026-12-20", 150000)).toEqual([{ description: "MyMeal AI weekly plan, 2026-12-14 to 2026-12-20", amountPaise: 150000 }]);
    expect(invoiceRow("2026-12-14T09:00:00+00:00", 150000)).toBe("14 Dec · ₹1,500");
    // MYAI-085: paid at 1 am in India, still the evening before in UTC
    expect(invoiceRow("2026-12-14T19:30:00+00:00", 150000)).toBe("15 Dec · ₹1,500");
  });
});

describe("AC-SUB-07 the platform stores no card or UPI details", () => {
  const FORBIDDEN = /card_number|cardnumber|\bcvv\b|\bcvc\b|upi_id|upi_vpa|bank_account|account_number|ifsc|card_token|pan_number/i;
  const root = join(__dirname, "..", "..");
  const files = [
    ...readdirSync(__dirname).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts")).map((f) => join(__dirname, f)),
    ...readdirSync(join(root, "db", "migrations")).filter((f) => /billing|payment/i.test(f)).map((f) => join(root, "db", "migrations", f)),
  ];
  it("finds none of those column or field names in the billing code or the billing migration", () => {
    for (const f of files) expect(readFileSync(f, "utf8"), f).not.toMatch(FORBIDDEN);
  });
});
