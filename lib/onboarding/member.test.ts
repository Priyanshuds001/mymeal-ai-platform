import { describe, expect, it } from "vitest";
import { ageFromBirthDate, ageOf, allowedGoals, paceToKg, toDomainGoal } from "./member";

describe("age from date of birth", () => {
  it("counts whole years, and not yet on the day before the birthday", () => {
    expect(ageFromBirthDate("1992-03-10", "2026-12-20")).toBe(34);
    expect(ageFromBirthDate("1992-12-20", "2026-12-20")).toBe(34);
    expect(ageFromBirthDate("1992-12-21", "2026-12-20")).toBe(33);
  });
  it("returns null for a bad or future date", () => {
    expect(ageFromBirthDate("not a date", "2026-12-20")).toBeNull();
    expect(ageFromBirthDate("2027-01-01", "2026-12-20")).toBeNull();
    expect(ageFromBirthDate("1992-02-30", "2026-12-20")).toBeNull();
  });
});

describe("pace (AC-ONB-02)", () => {
  it("maps Gentle, Steady and Faster to kg a week", () => {
    expect(paceToKg("gentle")).toBe(0.25);
    expect(paceToKg("steady")).toBe(0.5);
    expect(paceToKg("faster")).toBe(0.75);
  });
});

describe("goals by age (AC-ONB-17)", () => {
  it("adults may lose, maintain or gain", () => {
    expect(allowedGoals(18)).toEqual(["lose", "maintain", "gain"]);
  });
  it("under 18 only healthy growth", () => {
    expect(allowedGoals(17)).toEqual(["healthy_growth"]);
  });
  it("healthy growth is planned as maintain, the others are unchanged", () => {
    expect(toDomainGoal("healthy_growth")).toBe("maintain");
    expect(toDomainGoal("lose")).toBe("lose");
    expect(toDomainGoal("gain")).toBe("gain");
  });
});

describe("age sanity (review)", () => {
  it("rejects an impossible birth year and fractional or huge typed ages", () => {
    expect(ageFromBirthDate("1000-01-01", "2026-12-20")).toBeNull();
    expect(ageOf({ ageYears: 34.5 }, "2026-12-20")).toBeNull();
    expect(ageOf({ ageYears: 131 }, "2026-12-20")).toBeNull();
    expect(ageOf({ ageYears: 34 }, "2026-12-20")).toBe(34);
  });
});
