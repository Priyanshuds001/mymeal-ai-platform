import { describe, expect, it } from "vitest";
import { fastingSummary, nextFastDate, upcomingFastDates } from "./fasting";

// 21 Dec 2026 is a Monday (weekday 0)
const TODAY = "2026-12-21";

describe("next fasting date (AC-ACC-16)", () => {
  it("is today when today is a fasting weekday", () => {
    expect(nextFastDate(TODAY, [0])).toBe("2026-12-21");
  });
  it("is the nearest later fasting weekday", () => {
    expect(nextFastDate(TODAY, [3, 5])).toBe("2026-12-24"); // Thursday
    expect(nextFastDate("2026-12-25", [3])).toBe("2026-12-31"); // next Thursday
  });
  it("is null when nothing repeats", () => {
    expect(nextFastDate(TODAY, [])).toBeNull();
  });
  it("ignores values that are not weekdays", () => {
    expect(nextFastDate(TODAY, [9, -1, 2])).toBe("2026-12-23");
  });
});

describe("upcoming dates", () => {
  it("lists the next few in order across weeks", () => {
    expect(upcomingFastDates(TODAY, [0, 3], 4)).toEqual(["2026-12-21", "2026-12-24", "2026-12-28", "2026-12-31"]);
  });
  it("returns nothing for no weekdays", () => {
    expect(upcomingFastDates(TODAY, [], 3)).toEqual([]);
  });
});

describe("summary line", () => {
  it("names the days in order", () => {
    expect(fastingSummary("weekly", [3, 0])).toBe("Every Mon, Thu");
  });
  it("covers the other modes", () => {
    expect(fastingSummary("festival", [])).toBe("On festivals");
    expect(fastingSummary("none", [])).toBe("Not regularly");
  });
});
