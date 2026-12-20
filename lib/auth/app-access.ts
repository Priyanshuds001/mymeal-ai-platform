import type { Area, Role, SessionUser } from "./types";

const OWN_AREA: Record<Role, Area> = { customer: "customer", cook: "cook", admin: "admin", dietitian: "admin" };
const HOME: Record<Area, string> = { customer: "/", cook: "/cook", admin: "/admin" };
const SIGN_IN: Record<Area, string> = { customer: "/sign-in", cook: "/cook/sign-in", admin: "/admin/sign-in" };

export type Access = { allow: true } | { allow: false; redirectTo: string };

/**
 * AC-AUTH-30, 31: which area a person may enter. A signed-out or switched-off person is sent to that area's
 * sign-in page; a signed-in person in the wrong area is sent to their own. This is routing help, not the security
 * boundary: the data is protected by row-level security in the database.
 */
export function decideAccess(user: SessionUser | null, area: Area, opts: { signInPage?: boolean } = {}): Access {
  if (opts.signInPage) return { allow: true };
  if (!user || !user.active) return { allow: false, redirectTo: SIGN_IN[area] };
  const own = OWN_AREA[user.role];
  return own === area ? { allow: true } : { allow: false, redirectTo: HOME[own] };
}
