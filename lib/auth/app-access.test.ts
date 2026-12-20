import { describe, expect, it } from "vitest";
import { decideAccess } from "./app-access";
import type { AdminRole, Area, Role } from "./types";

const user = (role: Role, active = true, adminRole: AdminRole | null = role === "admin" ? "operations" : null) => ({ role, adminRole, active });
const HOME: Record<Area, string> = { customer: "/", cook: "/cook", admin: "/admin" };
const SIGN_IN: Record<Area, string> = { customer: "/sign-in", cook: "/cook/sign-in", admin: "/admin/sign-in" };
const OWN: Record<Role, Area> = { customer: "customer", cook: "cook", admin: "admin", dietitian: "admin" };

describe("which area a role may enter (AC-AUTH-30)", () => {
  for (const role of ["customer", "cook", "admin", "dietitian"] as const) {
    for (const area of ["customer", "cook", "admin"] as const) {
      if (OWN[role] === area) {
        it(`${role} may enter ${area}`, () => {
          expect(decideAccess(user(role), area)).toEqual({ allow: true });
        });
      } else {
        it(`${role} entering ${area} is sent to their own area, with nothing else`, () => {
          expect(decideAccess(user(role), area)).toEqual({ allow: false, redirectTo: HOME[OWN[role]] });
        });
      }
    }
  }
});

describe("signed out and switched off (AC-AUTH-31, 27)", () => {
  const ownRole: Record<Area, Role> = { customer: "customer", cook: "cook", admin: "admin" };
  for (const area of ["customer", "cook", "admin"] as const) {
    it(`a signed-out visitor to ${area} goes to its sign-in page`, () => {
      expect(decideAccess(null, area)).toEqual({ allow: false, redirectTo: SIGN_IN[area] });
    });
    it(`the ${area} sign-in page itself is open to a signed-out visitor`, () => {
      expect(decideAccess(null, area, { signInPage: true })).toEqual({ allow: true });
    });
    it(`an inactive user is treated as signed out in ${area}`, () => {
      expect(decideAccess(user(ownRole[area], false), area)).toEqual({ allow: false, redirectTo: SIGN_IN[area] });
    });
  }

  it("an inactive user can still see the sign-in page, and no more", () => {
    expect(decideAccess(user("cook", false), "cook", { signInPage: true })).toEqual({ allow: true });
  });
});
