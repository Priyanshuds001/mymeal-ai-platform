import { describe, expect, it } from "vitest";
import { decideAccess } from "./app-access";
import { devSignInAllowed, toSessionUser } from "./session-user";

describe("a users row becomes the session user (AC-AUTH-30)", () => {
  it("maps a customer", () => {
    expect(toSessionUser({ role: "customer", admin_role: null, active: true })).toEqual({ role: "customer", adminRole: null, active: true });
  });

  it("maps an admin with the admin sub-role", () => {
    expect(toSessionUser({ role: "admin", admin_role: "operations", active: true })).toEqual({ role: "admin", adminRole: "operations", active: true });
  });

  it("no row means nobody is signed in", () => {
    expect(toSessionUser(null)).toBeNull();
    expect(toSessionUser(undefined)).toBeNull();
  });

  it("anything that is not clearly active counts as switched off", () => {
    expect(toSessionUser({ role: "customer", admin_role: null, active: false })?.active).toBe(false);
    expect(toSessionUser({ role: "customer", admin_role: null, active: null as unknown as boolean })?.active).toBe(false);
    expect(toSessionUser({ role: "customer", admin_role: null, active: "true" as unknown as boolean })?.active).toBe(false);
  });

  it("an unknown role or sub-role is refused, not guessed", () => {
    expect(toSessionUser({ role: "root", admin_role: null, active: true })).toBeNull();
    expect(toSessionUser({ role: "admin", admin_role: "god", active: true })).toBeNull();
    expect(toSessionUser({ role: "customer", admin_role: "super_admin", active: true })).toBeNull();
    expect(toSessionUser({ role: "admin", admin_role: null, active: true })).toBeNull();
  });

  it("a switched-off person is sent to sign in, and a cook cannot enter the customer area", () => {
    const off = toSessionUser({ role: "customer", admin_role: null, active: false });
    expect(decideAccess(off, "customer")).toEqual({ allow: false, redirectTo: "/sign-in" });
    const cook = toSessionUser({ role: "cook", admin_role: null, active: true });
    expect(decideAccess(cook, "customer")).toEqual({ allow: false, redirectTo: "/cook" });
  });
});

describe("the development sign-in never runs in production (AC-PLN-42)", () => {
  it("needs development or test mode AND the switch", () => {
    expect(devSignInAllowed({ NODE_ENV: "development", DEV_SIGN_IN: "1" })).toBe(true);
    expect(devSignInAllowed({ NODE_ENV: "test", DEV_SIGN_IN: "1" })).toBe(true);
  });
  it("is off in production, whatever the switch says", () => {
    expect(devSignInAllowed({ NODE_ENV: "production", DEV_SIGN_IN: "1" })).toBe(false);
  });
  it("is off without the switch, or with an unclear mode", () => {
    expect(devSignInAllowed({ NODE_ENV: "development" })).toBe(false);
    expect(devSignInAllowed({ NODE_ENV: "development", DEV_SIGN_IN: "true" })).toBe(false);
    expect(devSignInAllowed({ DEV_SIGN_IN: "1" })).toBe(false);
    expect(devSignInAllowed({ NODE_ENV: "staging", DEV_SIGN_IN: "1" })).toBe(false);
  });
});
