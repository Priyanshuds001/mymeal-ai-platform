export type Role = "customer" | "cook" | "admin" | "dietitian";
export type AdminRole = "super_admin" | "operations" | "support" | "ai_quality";
/** What a person on the team page can be. A dietitian is a role of its own, not an admin role. */
export type StaffRole = AdminRole | "dietitian";

/** The three areas of the one Next.js project: customer at `/`, cook at `/cook`, admin at `/admin`. */
export type Area = "customer" | "cook" | "admin";

/** The apps a person can sign in to with a mobile code. Staff sign in by email or Google instead. */
export type App = "customer" | "cook";

export interface SessionUser {
  role: Role;
  adminRole: AdminRole | null;
  active: boolean;
}
