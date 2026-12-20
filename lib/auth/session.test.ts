import { describe, expect, it } from "vitest";
import { IDLE_LIMIT_MS, isSessionExpired } from "./session";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

describe("session lengths (AC-AUTH-29)", () => {
  it("states the limits: 30 days for customers and cooks, 12 hours for staff", () => {
    expect(IDLE_LIMIT_MS).toEqual({ customer: 30 * DAY, cook: 30 * DAY, admin: 12 * HOUR, dietitian: 12 * HOUR });
  });

  it.each([
    ["customer", 30 * DAY],
    ["cook", 30 * DAY],
    ["admin", 12 * HOUR],
    ["dietitian", 12 * HOUR],
  ] as const)("a %s session lasts exactly as long as it has been used within the limit", (role, limit) => {
    const lastSeen = 1_000_000;
    expect(isSessionExpired(role, lastSeen, lastSeen)).toBe(false);
    expect(isSessionExpired(role, lastSeen, lastSeen + limit)).toBe(false);
    expect(isSessionExpired(role, lastSeen, lastSeen + limit + 1)).toBe(true);
  });

  it("a session last seen in the future (clock drift) is not expired", () => {
    expect(isSessionExpired("admin", 5_000, 1_000)).toBe(false);
  });
});

describe("odd input (review)", () => {
  it("treats an unknown role or a NaN time as expired", () => {
    expect(isSessionExpired("hacker" as unknown as "customer", 0, 1)).toBe(true);
    expect(isSessionExpired("customer", Number.NaN, 1)).toBe(true);
  });
});
