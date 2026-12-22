import { describe, expect, it } from "vitest";
import { payAmount, weekBars } from "./pay";

describe("AC-CKR-07 amounts appear only when the admin has set pay", () => {
  it("shows rupees, or says it is still to be set", () => {
    expect(payAmount(125000)).toBe("₹1,250");
    expect(payAmount(0)).toBe("₹0");
    expect(payAmount(null)).toBe("To be set by the admin");
  });
});

describe("AC-CKR-07 visits per week", () => {
  it("has four weeks, scaled to the busiest, and marks this week", () => {
    const bars = weekBars([9, 10, 5, 0, 0], "2026-12-16");
    expect(bars.map((b) => [b.label, b.visits, b.current])).toEqual([["W1", 9, false], ["W2", 10, false], ["W3", 5, true], ["W4", 0, false]]);
    expect(bars.map((b) => b.height)).toEqual([45, 50, 25, 0]);
  });
  it("adds a fifth week when it has visits or is this week", () => {
    expect(weekBars([0, 0, 0, 0, 2], "2026-12-22")).toHaveLength(5);
    expect(weekBars([0, 0, 0, 0, 0], "2026-12-30")).toHaveLength(5);
    expect(weekBars([0, 0, 0, 0, 0], "2026-12-02").every((b) => b.height === 0)).toBe(true);
  });
});
