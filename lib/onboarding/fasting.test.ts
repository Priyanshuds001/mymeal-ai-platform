import { describe, expect, it } from "vitest";
import { child, holder } from "./fixtures";
import { changeAppliesFrom, fastingNeedsReview, validateFasting } from "./fasting";

describe("fasting rules (AC-ONB-22)", () => {
  it("accepts a date, a weekday and a festival", () => {
    expect(validateFasting({ kind: "date", onDate: "2026-12-24", type: "upvas_food" })).toEqual({ ok: true });
    expect(validateFasting({ kind: "weekday", weekday: 0, type: "fruits_milk", rockSalt: false })).toEqual({ ok: true });
    expect(validateFasting({ kind: "festival", festival: "ekadashi", type: "upvas_food" })).toEqual({ ok: true });
  });
  it("refuses bad weekdays, dates, empty festivals and unknown types", () => {
    expect(validateFasting({ kind: "weekday", weekday: 7, type: "upvas_food" }).ok).toBe(false);
    expect(validateFasting({ kind: "weekday", weekday: -1, type: "upvas_food" }).ok).toBe(false);
    expect(validateFasting({ kind: "date", onDate: "2026-02-30", type: "upvas_food" }).ok).toBe(false);
    expect(validateFasting({ kind: "festival", festival: " ", type: "upvas_food" }).ok).toBe(false);
    expect(validateFasting({ kind: "weekday", weekday: 1, type: "nothing" as never }).ok).toBe(false);
  });
});

describe("change cut-off (AC-ONB-23)", () => {
  it("a change before 6 pm the day before applies to that day", () => {
    expect(changeAppliesFrom("2026-12-20T17:59", "2026-12-21")).toBe("this_occurrence");
    expect(changeAppliesFrom("2026-12-19T23:00", "2026-12-21")).toBe("this_occurrence");
  });
  it("from 6 pm the day before it applies from the next occurrence", () => {
    expect(changeAppliesFrom("2026-12-20T18:00", "2026-12-21")).toBe("next_occurrence");
    expect(changeAppliesFrom("2026-12-21T09:00", "2026-12-21")).toBe("next_occurrence");
  });
  it("the cut-off hour can be changed", () => {
    expect(changeAppliesFrom("2026-12-20T20:00", "2026-12-21", 21)).toBe("this_occurrence");
  });
});

describe("dietitian review for fasting (AC-ONB-24)", () => {
  it("a medical condition, an unmapped condition, pregnancy or a child needs review", () => {
    expect(fastingNeedsReview(holder({ conditions: ["diabetes"] }), "2026-12-20")).toBe(true);
    expect(fastingNeedsReview(holder({ typedConditions: ["lupus"] }), "2026-12-20")).toBe(true);
    expect(fastingNeedsReview(holder({ pregnant: true }), "2026-12-20")).toBe(true);
    expect(fastingNeedsReview(child(), "2026-12-20")).toBe(true);
  });
  it("a healthy adult does not", () => {
    expect(fastingNeedsReview(holder(), "2026-12-20")).toBe(false);
  });
});
