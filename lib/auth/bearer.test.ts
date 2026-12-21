import { describe, expect, it } from "vitest";
import { bearerToken } from "./bearer";

describe("the token a phone sends with a request (AC-NAT-08)", () => {
  it("takes the token after Bearer", () => {
    expect(bearerToken("Bearer abc.def.ghi")).toBe("abc.def.ghi");
    expect(bearerToken("bearer abc")).toBe("abc");
  });

  it("returns null when there is no usable token", () => {
    expect(bearerToken(null)).toBeNull();
    expect(bearerToken("")).toBeNull();
    expect(bearerToken("Bearer")).toBeNull();
    expect(bearerToken("Bearer   ")).toBeNull();
    expect(bearerToken("Basic abc")).toBeNull();
    expect(bearerToken("abc")).toBeNull();
  });

  it("refuses a header that holds more than one token or odd characters", () => {
    expect(bearerToken("Bearer a b")).toBeNull();
    expect(bearerToken("Bearer a\nb")).toBeNull();
    expect(bearerToken(`Bearer ${"x".repeat(5000)}`)).toBeNull();
  });
});
