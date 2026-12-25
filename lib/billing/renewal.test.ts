import { describe, expect, it } from "vitest";
import { renewalFor, type RenewalInput } from "./renewal";
import type { PriceRow } from "./plans";

const PRICES: PriceRow[] = [{ kind: "daily", pricePaise: 25000, active: true }, { kind: "weekly", pricePaise: 150000, active: true }, { kind: "monthly", pricePaise: 500000, active: false }];
const plan = (o: Partial<RenewalInput> = {}): RenewalInput => ({ status: "active", isTrial: false, kind: "weekly", nextKind: null, periodEndsOn: "2026-12-25", graceUntil: null, ...o });
const on = (today: string, o: Partial<RenewalInput> = {}) => renewalFor(plan(o), PRICES, 3, today);

describe("AC-SUB-25 when a family can renew", () => {
  it("from 3 days before the last paid day until the grace days run out", () => {
    expect(["2026-12-21", "2026-12-22", "2026-12-25", "2026-12-28", "2026-12-29"].map((d) => on(d) !== null)).toEqual([false, true, true, true, false]);
  });
  it("not for a trial, a paused, cancelled or unpaid plan", () => {
    expect(on("2026-12-25", { isTrial: true })).toBeNull();
    for (const status of ["paused", "cancelled", "expired", "pending_payment"] as const) expect(on("2026-12-25", { status })).toBeNull();
  });
  it("a failed early try does not shorten the grace days", () => {
    expect(on("2026-12-24", { graceUntil: "2026-12-26" })?.payBy).toBe("2026-12-28");
  });
});

describe("AC-SUB-27 what a renewal gives", () => {
  it("adds the days after the last paid day, early or late", () => {
    expect(on("2026-12-23")).toEqual({ kind: "weekly", pricePaise: 150000, newEnd: "2027-01-01", payBy: "2026-12-28", late: false });
    expect(on("2026-12-28")).toMatchObject({ newEnd: "2027-01-01", late: true });
  });
  it("a late daily plan starts today when its new day has already passed", () => {
    expect(on("2026-12-26", { kind: "daily" })?.newEnd).toBe("2026-12-26");
    expect(on("2026-12-28", { kind: "daily" })?.newEnd).toBe("2026-12-29");
  });
  it("uses the plan they asked to change to, and says when it has no price", () => {
    expect(on("2026-12-25", { nextKind: "daily" })).toMatchObject({ kind: "daily", pricePaise: 25000 });
    expect(on("2026-12-25", { nextKind: "monthly" })?.pricePaise).toBeNull();
  });
});
