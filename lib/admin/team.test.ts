import { describe, expect, it } from "vitest";
import { changeRole, deactivate, inviteStaff, roleMatrix, type TeamMember } from "./team";
import type { SessionUser } from "../auth/types";

const as = (adminRole: SessionUser["adminRole"], active = true): SessionUser => ({ role: "admin", adminRole, active });
const boss = as("super_admin");
const team = (): TeamMember[] => [
  { id: "u1", email: "boss@x.test", role: "super_admin", active: true },
  { id: "u2", email: "ops@x.test", role: "operations", active: true },
  { id: "u3", email: "sup@x.test", role: "support", active: true },
];

describe("inviting staff (AC-ADM-34)", () => {
  it("lets a super admin invite a valid email for an admin role, stored in lower case", () => {
    expect(inviteStaff(boss, "  New@X.test ", "support")).toEqual({ ok: true, invite: { email: "new@x.test", role: "support" } });
  });
  it("refuses everyone else", () => {
    for (const r of ["operations", "support", "ai_quality"] as const) expect(inviteStaff(as(r), "a@x.test", "support").ok).toBe(false);
    expect(inviteStaff({ role: "customer", adminRole: null, active: true }, "a@x.test", "support").ok).toBe(false);
    expect(inviteStaff(as("super_admin", false), "a@x.test", "support").ok).toBe(false);
  });
  it("lets a super admin invite a dietitian, who reviews plans and nothing else (MYAI-027)", () => {
    expect(inviteStaff(boss, "d@x.test", "dietitian")).toEqual({ ok: true, invite: { email: "d@x.test", role: "dietitian" } });
    expect(roleMatrix().find((r) => r.role === "dietitian")?.actions).toEqual(["read_health"]);
  });
  it("refuses a bad email or a role that is not an admin role", () => {
    expect(inviteStaff(boss, "not-an-email", "support").ok).toBe(false);
    expect(inviteStaff(boss, "a@x.test", "cook" as never).ok).toBe(false);
  });
});

describe("changing a role and switching off (AC-ADM-34)", () => {
  it("changes a role and records who and what", () => {
    expect(changeRole(boss, team(), "u3", "operations")).toEqual({ ok: true, audit: { action: "admin_role_changed", userId: "u3", from: "support", to: "operations" } });
  });
  it("switches a person off", () => {
    expect(deactivate(boss, team(), "u2")).toEqual({ ok: true, audit: { action: "user_deactivated", userId: "u2" } });
  });
  it("is for super admins only", () => {
    expect(changeRole(as("operations"), team(), "u3", "operations").ok).toBe(false);
    expect(deactivate(as("support"), team(), "u2").ok).toBe(false);
  });
  it("refuses an unknown person, an unknown role and a change to the same role", () => {
    expect(changeRole(boss, team(), "nobody", "support").ok).toBe(false);
    expect(changeRole(boss, team(), "u3", "cook" as never).ok).toBe(false);
    expect(changeRole(boss, team(), "u3", "support").ok).toBe(false);
  });
  it("keeps the last active super admin", () => {
    expect(changeRole(boss, team(), "u1", "operations").ok).toBe(false);
    expect(deactivate(boss, team(), "u1").ok).toBe(false);
  });
  it("allows demoting a super admin when another is active, but not when the other is switched off", () => {
    const two = [...team(), { id: "u4", email: "b2@x.test", role: "super_admin" as const, active: true }];
    expect(changeRole(boss, two, "u1", "operations").ok).toBe(true);
    const offTwo = two.map((m) => (m.id === "u4" ? { ...m, active: false } : m));
    expect(deactivate(boss, offTwo, "u1").ok).toBe(false);
  });
});

describe("what each role can do (AC-ADM-35)", () => {
  const matrix = roleMatrix();
  it("lists the four admin roles and the dietitian in a fixed order", () => {
    expect(matrix.map((r) => r.role)).toEqual(["super_admin", "operations", "support", "ai_quality", "dietitian"]);
  });
  it("comes from the permission table, so the screen cannot drift from it", () => {
    expect(matrix.find((r) => r.role === "super_admin")?.actions).toContain("manage_team");
    expect(matrix.find((r) => r.role === "support")?.actions).toContain("manage_complaints");
    expect(matrix.find((r) => r.role === "support")?.actions).not.toContain("reveal_health");
    expect(matrix.find((r) => r.role === "ai_quality")?.actions).toContain("view_safety_log");
  });
  it("is read only: nothing in the module edits permissions", async () => {
    const names = Object.keys(await import("./team"));
    expect(names.filter((n) => /setPermission|editPermission|grant/i.test(n))).toEqual([]);
  });
});
