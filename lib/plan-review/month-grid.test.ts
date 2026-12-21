import { describe, expect, it } from "vitest";
import { monthGrid, monthTitle, pickRange, rangeSummary, shiftMonth } from "./month-grid";

describe("the month calendar on the Pause screen (design: Pause service)", () => {
  it("lays December 2026 out Monday first, the way the design draws it", () => {
    const weeks = monthGrid(2026, 12);
    expect(weeks[0]).toEqual([null, "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
    expect(weeks[weeks.length - 1]).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", null, null, null]);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks.flat().filter(Boolean)).toHaveLength(31);
  });

  it("starts a month that begins on a Monday with no blanks", () => {
    expect(monthGrid(2026, 6)[0][0]).toBe("2026-06-01");
  });

  it("knows February in a leap year", () => {
    expect(monthGrid(2028, 2).flat().filter(Boolean)).toHaveLength(29);
    expect(monthGrid(2027, 2).flat().filter(Boolean)).toHaveLength(28);
  });

  it("titles and moves between months across the year end", () => {
    expect(monthTitle(2026, 12)).toBe("December 2026");
    expect(shiftMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
  });
});

describe("picking the days to pause", () => {
  it("the first tap is the first day, the second is the last day", () => {
    const a = pickRange({ start: null, end: null }, "2026-12-24");
    expect(a).toEqual({ start: "2026-12-24", end: null });
    expect(pickRange(a, "2026-12-27")).toEqual({ start: "2026-12-24", end: "2026-12-27" });
  });

  it("a second tap on the same day is a one-day pause", () => {
    expect(pickRange({ start: "2026-12-24", end: null }, "2026-12-24")).toEqual({ start: "2026-12-24", end: "2026-12-24" });
  });

  it("a second tap before the first day starts again from that day", () => {
    expect(pickRange({ start: "2026-12-24", end: null }, "2026-12-20")).toEqual({ start: "2026-12-20", end: null });
  });

  it("a tap after a finished range starts a new one", () => {
    expect(pickRange({ start: "2026-12-24", end: "2026-12-27" }, "2026-12-30")).toEqual({ start: "2026-12-30", end: null });
  });
});

describe("the line under the calendar", () => {
  it("says the days and how many", () => {
    expect(rangeSummary("2026-12-24", "2026-12-27")).toBe("Thu 24 to Sun 27 Dec · 4 days paused");
  });

  it("says one day in the singular and names both months when it crosses", () => {
    expect(rangeSummary("2026-12-24", "2026-12-24")).toBe("Thu 24 Dec · 1 day paused");
    expect(rangeSummary("2026-12-30", "2027-01-02")).toBe("Wed 30 Dec to Sat 2 Jan · 4 days paused");
  });

  it("asks for the days when none are picked", () => {
    expect(rangeSummary(null, null)).toBe("Pick the first day, then the last day");
    expect(rangeSummary("2026-12-24", null)).toBe("Now pick the last day");
  });
});
