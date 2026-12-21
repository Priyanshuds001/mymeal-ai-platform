import { describe, expect, it } from "vitest";
import { parseDayInput } from "./day-input";

describe("a day typed on a phone (AC-NAT-07, AC-NAT-10)", () => {
  it("accepts the ISO form", () => {
    expect(parseDayInput("2026-12-25")).toBe("2026-12-25");
  });

  it("accepts the day-first forms people in India type", () => {
    expect(parseDayInput("25/12/2026")).toBe("2026-12-25");
    expect(parseDayInput("25-12-2026")).toBe("2026-12-25");
    expect(parseDayInput("5/1/2027")).toBe("2027-01-05");
  });

  it("ignores spaces around it", () => {
    expect(parseDayInput("  2026-12-25 ")).toBe("2026-12-25");
  });

  it("rejects a day that does not exist", () => {
    expect(parseDayInput("30/02/2026")).toBeNull();
    expect(parseDayInput("2026-13-01")).toBeNull();
    expect(parseDayInput("0/1/2026")).toBeNull();
  });

  it("rejects anything that is not a date", () => {
    expect(parseDayInput("")).toBeNull();
    expect(parseDayInput("tomorrow")).toBeNull();
    expect(parseDayInput("25/12")).toBeNull();
    expect(parseDayInput("12/25/26")).toBeNull();
    expect(parseDayInput("2026-12-25; drop table")).toBeNull();
  });
});
