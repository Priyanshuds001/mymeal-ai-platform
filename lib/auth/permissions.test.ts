import { describe, expect, it } from "vitest";
import { ACTIONS, can, type Action } from "./permissions";
import type { AdminRole, Role } from "./types";

/**
 * The table from specs/features/003-auth-and-roles/spec.md. The same matrix is repeated in db/tests/auth.test.sql
 * against `mymeal.can()`, so a change here must be made there too (AC-AUTH-26).
 */
const MATRIX: Record<Action, string[]> = {
  manage_team: ["super_admin"],
  assign_cooks: ["super_admin", "operations"],
  manage_cooks: ["super_admin", "operations"],
  view_customers: ["super_admin", "operations", "support"],
  read_health: ["super_admin", "ai_quality", "dietitian"],
  whatsapp: ["super_admin", "operations", "support"],
  payments: ["super_admin", "operations", "support"],
  ai_config: ["super_admin"],
  ai_monitoring: ["super_admin", "ai_quality"],
  // added by spec 007 (AC-ADM-01 and the approved `reveal_health` default)
  review_cooks: ["super_admin", "operations"],
  manage_complaints: ["super_admin", "operations", "support"],
  view_safety_log: ["super_admin", "ai_quality"],
  view_audit_log: ["super_admin"],
  reveal_health: ["super_admin", "operations"],
};

const WHO: { label: string; role: Role; adminRole: AdminRole | null }[] = [
  { label: "super_admin", role: "admin", adminRole: "super_admin" },
  { label: "operations", role: "admin", adminRole: "operations" },
  { label: "support", role: "admin", adminRole: "support" },
  { label: "ai_quality", role: "admin", adminRole: "ai_quality" },
  { label: "dietitian", role: "dietitian", adminRole: null },
];

describe("permission table (AC-AUTH-26)", () => {
  it("covers exactly the actions in the table", () => {
    expect([...ACTIONS].sort()).toEqual(Object.keys(MATRIX).sort());
  });

  for (const action of Object.keys(MATRIX) as Action[]) {
    for (const who of WHO) {
      const allowed = MATRIX[action].includes(who.label);
      it(`${who.label} ${allowed ? "may" : "may not"} ${action}`, () => {
        expect(can({ role: who.role, adminRole: who.adminRole, active: true }, action)).toBe(allowed);
      });
    }
  }

  it("customers and cooks may do none of them", () => {
    for (const role of ["customer", "cook"] as const)
      for (const action of ACTIONS) expect(can({ role, adminRole: null, active: true }, action)).toBe(false);
  });

  it("AC-AUTH-27 an inactive user may do none of them", () => {
    for (const who of WHO) for (const action of ACTIONS) expect(can({ role: who.role, adminRole: who.adminRole, active: false }, action)).toBe(false);
  });

  it("an admin role on a non-admin account grants nothing", () => {
    expect(can({ role: "customer", adminRole: "super_admin", active: true }, "manage_team")).toBe(false);
  });
});
