import { describe, expect, it } from "vitest";
import { normalizeIndianMobile } from "./phone";

describe("Indian mobile numbers (AC-AUTH-01)", () => {
  it.each([
    ["9876543210", "+919876543210"],
    ["98765 43210", "+919876543210"],
    ["98765-43210", "+919876543210"],
    ["+91 98765 43210", "+919876543210"],
    ["+919876543210", "+919876543210"],
    ["919876543210", "+919876543210"],
    ["09876543210", "+919876543210"],
    ["  6000000000 ", "+916000000000"],
    ["9123456789", "+919123456789"],
  ])("accepts %s", (raw, expected) => {
    expect(normalizeIndianMobile(raw)).toBe(expected);
  });

  it.each(["", "5876543210", "98765", "987654321012", "+14155550123", "abcdefghij", "+91 12345 67890", "98765 4321a"])(
    "rejects %j",
    (raw) => {
      expect(normalizeIndianMobile(raw)).toBeNull();
    },
  );
});

describe("odd input (review)", () => {
  it("returns null for a non-string and for numbers split by a newline or tab", () => {
    expect(normalizeIndianMobile(undefined as unknown as string)).toBeNull();
    expect(normalizeIndianMobile("98765\n43210")).toBeNull();
    expect(normalizeIndianMobile("98765\t43210")).toBeNull();
  });
});
