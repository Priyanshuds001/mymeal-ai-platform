import { describe, expect, it } from "vitest";
import { leaveSummary, missingForLeave, monthCells } from "./jobs";

describe("Request leave (design board 53)", () => {
  it("starts the month on Monday", () => {
    const cells = monthCells(2026, 12);
    expect(cells.slice(0, 3)).toEqual([0, 1, 2]);
    expect(cells.filter(Boolean)).toHaveLength(31);
  });
  it("needs a day and a reason", () => {
    expect(missingForLeave([], "")).toEqual(["a day", "a reason"]);
    expect(missingForLeave([25], "Family")).toEqual([]);
  });
  it("counts affected visits only when every day is known", () => {
    expect(leaveSummary([26, 25], { 25: 3, 26: 3 })).toBe("Fri 25 and Sat 26 Dec · 6 visits affected.");
    expect(leaveSummary([28], {})).toBe("Mon 28 Dec.");
    expect(leaveSummary([], {})).toBe("");
  });
});
