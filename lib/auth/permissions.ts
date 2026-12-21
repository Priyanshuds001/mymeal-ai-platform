import type { SessionUser } from "./types";

/**
 * The permission table from specs/features/003-auth-and-roles/spec.md, and the only place it is written in TypeScript.
 * `mymeal.can()` in db/migrations/0006_auth.sql is the database's copy; both are tested against the same matrix (AC-AUTH-26).
 */
const TABLE = {
  manage_team: ["super_admin"],
  assign_cooks: ["super_admin", "operations"],
  manage_cooks: ["super_admin", "operations"],
  view_customers: ["super_admin", "operations", "support"],
  read_health: ["super_admin", "ai_quality", "dietitian"],
  whatsapp: ["super_admin", "operations", "support"],
  payments: ["super_admin", "operations", "support"],
  ai_config: ["super_admin"],
  ai_monitoring: ["super_admin", "ai_quality"],
  // added by spec 007: cook verification, complaints, the two logs, and revealing a household's health details with a reason
  review_cooks: ["super_admin", "operations"],
  manage_complaints: ["super_admin", "operations", "support"],
  view_safety_log: ["super_admin", "ai_quality"],
  view_audit_log: ["super_admin"],
  reveal_health: ["super_admin", "operations"],
} as const;

export type Action = keyof typeof TABLE;
export const ACTIONS = Object.keys(TABLE) as Action[];

export function can(user: SessionUser, action: Action): boolean {
  if (!user.active) return false;
  const label = user.role === "dietitian" ? "dietitian" : user.role === "admin" ? user.adminRole : null;
  return label !== null && (TABLE[action] as readonly string[]).includes(label);
}
