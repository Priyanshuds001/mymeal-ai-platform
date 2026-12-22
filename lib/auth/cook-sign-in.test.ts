import { describe, expect, it } from "vitest";
import { cookSignIn, type CookSignInPort } from "./cook-sign-in";

const port = (over: Partial<CookSignInPort> = {}): CookSignInPort & { checked: number } => {
  const p = {
    checked: 0,
    allow: async () => true,
    checkPin: async () => {
      p.checked += 1;
      return { ok: true as const, userId: "u1" };
    },
    makeToken: async () => "hash-1",
    ...over,
  };
  return p;
};

describe("AC-COOK-08 cook sign-in with name and PIN", () => {
  it("returns a one-time token for a right name and PIN", async () => {
    expect(await cookSignIn(port(), { name: " Sunita ", pin: "4821" }, "ip1")).toEqual({ status: "ok", tokenHash: "hash-1" });
  });
  it("refuses a malformed request without checking any PIN", async () => {
    const p = port();
    for (const body of [null, {}, { name: "", pin: "4821" }, { name: "Sunita", pin: "482" }, { name: "Sunita", pin: 4821 }, { name: "x".repeat(41), pin: "4821" }]) {
      expect((await cookSignIn(p, body, "ip1")).status).toBe("bad_request");
    }
    expect(p.checked).toBe(0);
  });
  it("stops after too many tries from one address, before checking the PIN", async () => {
    const p = port({ allow: async () => false });
    expect((await cookSignIn(p, { name: "Sunita", pin: "4821" }, "ip1")).status).toBe("too_many");
    expect(p.checked).toBe(0);
  });
  it.each(["wrong", "locked", "admin_reset", "inactive"] as const)("passes on the reason %s and makes no token", async (reason) => {
    let made = false;
    const p = port({ checkPin: async () => ({ ok: false, reason }), makeToken: async () => ((made = true), "x") });
    expect(await cookSignIn(p, { name: "Sunita", pin: "4821" }, "ip1")).toEqual({ status: reason });
    expect(made).toBe(false);
  });
  it("says so when the account cannot be signed in yet", async () => {
    expect(await cookSignIn(port({ makeToken: async () => null }), { name: "Sunita", pin: "4821" }, "ip1")).toEqual({ status: "not_ready" });
  });
});
