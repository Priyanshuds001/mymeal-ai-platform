import type { AdminRole, Role, SessionUser } from "./types";

const ROLES: Role[] = ["customer", "cook", "admin", "dietitian"];
const ADMIN_ROLES: AdminRole[] = ["super_admin", "operations", "support", "ai_quality"];

/**
 * The `mymeal.users` row of the person the database says is signed in, as the session user the access rules take (AC-AUTH-30).
 * An unknown role, or an admin sub-role that does not match the role, gives null: nobody is signed in. `active` counts only when it is exactly true.
 */
export function toSessionUser(row: { role: string; admin_role: string | null; active: boolean } | null | undefined): SessionUser | null {
  if (!row) return null;
  if (!ROLES.includes(row.role as Role)) return null;
  const adminRole = row.admin_role;
  if (adminRole !== null && !ADMIN_ROLES.includes(adminRole as AdminRole)) return null;
  if ((row.role === "admin") !== (adminRole !== null)) return null;
  return { role: row.role as Role, adminRole: adminRole as AdminRole | null, active: row.active === true };
}

/**
 * AC-PLN-42: the development email-and-password sign-in exists only while building. It needs a development or test run AND
 * `DEV_SIGN_IN=1`, so a production build, or one that does not say what it is, never offers it.
 */
export function devSignInAllowed(env: { NODE_ENV?: string; DEV_SIGN_IN?: string }): boolean {
  return (env.NODE_ENV === "development" || env.NODE_ENV === "test") && env.DEV_SIGN_IN === "1";
}
