import { describe, expect, it } from "vitest";
import { firstStart, slotsOpen } from "./start-date";

const WANTED = ["breakfast", "lunch", "dinner"] as const;
const at = (india: string) => new Date(`${india}+05:30`);

describe("the earliest day cooking can start", () => {
  it("is today while dinner is still at least an hour off, with only that dinner", () => {
    const now = at("2026-12-23T17:00:00");
    expect(firstStart([...WANTED], now)).toBe("2026-12-23");
    expect(slotsOpen("2026-12-23", [...WANTED], now)).toEqual(["dinner"]);
    expect(slotsOpen("2026-12-24", [...WANTED], now)).toEqual([...WANTED]);
  });

  it("is tomorrow once every meal today is too close", () => {
    expect(firstStart([...WANTED], at("2026-12-23T17:31:00"))).toBe("2026-12-24");
    expect(slotsOpen("2026-12-22", [...WANTED], at("2026-12-23T01:00:00"))).toEqual([]);
  });

  it("uses India's date, not the server's", () => {
    expect(firstStart([...WANTED], new Date("2026-12-22T19:00:00Z"))).toBe("2026-12-23"); // 00:30 on the 23rd
  });
});
