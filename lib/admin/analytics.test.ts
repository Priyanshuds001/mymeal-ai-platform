import { describe, expect, it } from "vitest";
import { linePoints, monthName, rangeOf, share, short, weekName } from "./analytics";

describe("AC-ADX-06 the period", () => {
  it("is 30 days unless a quarter or a year is asked for", () => {
    expect(rangeOf("quarter")).toEqual({ key: "quarter", days: 90 });
    expect(rangeOf("year")).toEqual({ key: "year", days: 365 });
    expect(rangeOf(undefined)).toEqual({ key: "month", days: 30 });
    expect(rangeOf("'; drop")).toEqual({ key: "month", days: 30 });
    expect(rangeOf("toString")).toEqual({ key: "month", days: 30 });
  });
});

describe("AC-ADX-06, 08 figures", () => {
  it("shows a share, or a dash when there is nothing to share out", () => {
    expect(share(49, 50)).toBe("98%");
    expect(share(0, 4)).toBe("0%");
    expect(share(0, 0)).toBe("—");
  });
  it("names weeks, months and large counts as the design does", () => {
    expect(weekName("2026-12-21")).toBe("W52");
    expect(weekName("2026-12-28")).toBe("W53");
    expect(weekName("2027-01-04")).toBe("W1");
    expect(monthName("2026-12")).toBe("Dec");
    expect(short(920)).toBe("920");
    expect(short(8400)).toBe("8.4k");
  });
  it("places the line chart's points across the width, higher for more", () => {
    expect(linePoints([1, 3], 100, 50)).toEqual([{ x: 0, y: 50 }, { x: 100, y: 0 }]);
    expect(linePoints([0, 0], 100, 50)).toEqual([{ x: 0, y: 50 }, { x: 100, y: 50 }]);
    expect(linePoints([2], 100, 50)).toEqual([{ x: 50, y: 0 }]);
  });
});
