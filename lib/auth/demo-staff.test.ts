import { describe, expect, it } from "vitest";
import { demoStaffAllowed, totpCode } from "./demo-staff";

const env = { NODE_ENV: "development", DEV_SIGN_IN: "1", DEMO_ADMIN_EMAIL: "demo@mymeal.test", DEMO_ADMIN_PASSWORD: "x", DEMO_ADMIN_TOTP: "GEZDGNBV" };

describe("demo staff sign-in", () => {
  it("is offered only on this computer in a development run", () => {
    expect(demoStaffAllowed(env, "localhost:3001")).toBe(true);
    expect(demoStaffAllowed(env, "127.0.0.1:3001")).toBe(true);
    expect(demoStaffAllowed({ ...env, NODE_ENV: "production" }, "localhost:3001")).toBe(false);
    expect(demoStaffAllowed({ ...env, DEV_SIGN_IN: "0" }, "localhost:3001")).toBe(false);
    expect(demoStaffAllowed(env, "mymeal-ai-platform.netlify.app")).toBe(false);
    expect(demoStaffAllowed(env, "192.168.1.2:3001")).toBe(false);
    expect(demoStaffAllowed(env, "localhost.example.com")).toBe(false);
    expect(demoStaffAllowed(env, null)).toBe(false);
  });

  it("is not offered until the demo account is set up", () => {
    for (const key of ["DEMO_ADMIN_EMAIL", "DEMO_ADMIN_PASSWORD", "DEMO_ADMIN_TOTP"] as const) {
      expect(demoStaffAllowed({ ...env, [key]: "" }, "localhost")).toBe(false);
    }
  });

  // RFC 6238 appendix B, SHA-1 key "12345678901234567890", last six digits
  it("makes the same codes an authenticator app makes", () => {
    const key = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    expect(totpCode(key, 59_000)).toBe("287082");
    expect(totpCode(key, 1111111109_000)).toBe("081804");
    expect(totpCode(key.toLowerCase(), 2000000000_000)).toBe("279037");
  });
});
