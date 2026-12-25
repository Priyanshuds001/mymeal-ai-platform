import { describe, expect, it } from "vitest";
import { nextWeek, type WeekRow } from "./next-week";

const week = (status: string, start_date: string, end_date: string): WeekRow => ({ id: start_date, status, start_date, end_date });
const running = week("confirmed", "2026-12-25", "2026-12-31");

describe("nextWeek", () => {
  it("says nothing before the last two days, or when no week was ever confirmed", () => {
    expect(nextWeek([running], "2026-12-29")).toBeNull();
    expect(nextWeek([], "2026-12-29")).toBeNull();
    expect(nextWeek([week("validated", "2026-12-25", "2026-12-31")], "2026-12-29")).toBeNull();
  });
  it("asks for the next week from the day before the last one, starting right after it", () => {
    expect(nextWeek([running], "2026-12-30")).toEqual({ todo: "make", from: "2027-01-01", ended: false });
    expect(nextWeek([running], "2026-12-31")).toEqual({ todo: "make", from: "2027-01-01", ended: false });
  });
  it("still asks after the week is over, starting today", () => {
    expect(nextWeek([running], "2027-01-06")).toEqual({ todo: "make", from: "2027-01-06", ended: true });
  });
  it("asks to confirm a next week that is waiting, but not one a person is checking", () => {
    expect(nextWeek([running, week("validated", "2027-01-01", "2027-01-07")], "2026-12-31")?.todo).toBe("confirm");
    expect(nextWeek([running, week("pending_dietitian_review", "2027-01-01", "2027-01-07")], "2026-12-31")).toBeNull();
  });
  it("is quiet once the next week is confirmed, and ignores a draft that is over", () => {
    expect(nextWeek([running, week("confirmed", "2027-01-01", "2027-01-07")], "2026-12-31")).toBeNull();
    expect(nextWeek([running, week("validated", "2027-01-01", "2027-01-07")], "2027-01-09")?.todo).toBe("make");
  });
});
