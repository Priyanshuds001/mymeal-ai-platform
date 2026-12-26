import { describe, expect, it } from "vitest";
import { CODE_LENGTH, RESEND_SECONDS, canSignIn, codeDigits, displayNumber, resendLabel } from "./code-entry";

describe("code entry rules (board 19 Sign up, board 20 Sign in)", () => {
  it("keeps only digits in the code and stops at six", () => {
    expect(CODE_LENGTH).toBe(6);
    expect(codeDigits("48 2-x")).toBe("482");
    expect(codeDigits("12345678")).toBe("123456");
    expect(codeDigits("")).toBe("");
  });

  it("shows the resend countdown as m:ss, never below 0:00", () => {
    expect(RESEND_SECONDS).toBe(60); // Supabase allows one text a minute to a number
    expect(resendLabel(60)).toBe("Resend code in 1:00");
    expect(resendLabel(24)).toBe("Resend code in 0:24");
    expect(resendLabel(5)).toBe("Resend code in 0:05");
    expect(resendLabel(75)).toBe("Resend code in 1:15");
    expect(resendLabel(0)).toBeNull();
    expect(resendLabel(-3)).toBeNull();
  });

  it("groups a number as the design does, five digits then five", () => {
    expect(displayNumber("9876543210")).toBe("98765 43210");
    expect(displayNumber("98765")).toBe("98765");
    expect(displayNumber("+91 98765-43210")).toBe("98765 43210");
    expect(displayNumber("919876543210")).toBe("98765 43210");
    expect(displayNumber("abc")).toBe("");
  });

  it("allows Sign in only with a valid number and all six digits", () => {
    expect(canSignIn("98765 43210", "482915")).toBe(true);
    expect(canSignIn("98765 43210", "48291")).toBe(false);
    expect(canSignIn("12345 67890", "482915")).toBe(false); // an Indian mobile starts 6 to 9
    expect(canSignIn("", "482915")).toBe(false);
  });
});
