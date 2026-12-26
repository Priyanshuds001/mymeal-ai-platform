import { ACTIONS, can, type Action } from "../auth/permissions";
import type { SessionUser, StaffRole } from "../auth/types";

/** Team and roles (FR-ADM-22; AC-ADM-34, 35). Only a super admin runs it; the database applies the same rules (migration 0006) and the last active super admin always stays. */
export const STAFF_ROLES: readonly StaffRole[] = ["super_admin", "operations", "support", "ai_quality", "dietitian"];

export interface TeamMember {
  id: string;
  email: string;
  role: StaffRole;
  active: boolean;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const isStaffRole = (r: string): r is StaffRole => (STAFF_ROLES as readonly string[]).includes(r);
const allowed = (user: SessionUser) => can(user, "manage_team");
const activeSupers = (team: TeamMember[]) => team.filter((m) => m.active && m.role === "super_admin").length;

export type InviteResult = { ok: true; invite: { email: string; role: StaffRole } } | { ok: false; error: string };

export function inviteStaff(user: SessionUser, email: string, role: string): InviteResult {
  if (!allowed(user)) return { ok: false, error: "Only a super admin can invite staff" };
  const e = email.trim().toLowerCase();
  if (!EMAIL.test(e)) return { ok: false, error: "Enter a valid email address" };
  if (!isStaffRole(role)) return { ok: false, error: "Choose a role" };
  return { ok: true, invite: { email: e, role } };
}

export type RoleResult =
  | { ok: true; audit: { action: "admin_role_changed"; userId: string; from: StaffRole; to: StaffRole } }
  | { ok: false; error: string };

export function changeRole(user: SessionUser, team: TeamMember[], userId: string, to: string): RoleResult {
  if (!allowed(user)) return { ok: false, error: "Only a super admin can change a role" };
  const target = team.find((m) => m.id === userId);
  if (!target) return { ok: false, error: "No such team member" };
  if (!isStaffRole(to)) return { ok: false, error: "Choose a role" };
  if (target.role === to) return { ok: false, error: "That is already their role" };
  if (target.active && target.role === "super_admin" && activeSupers(team) <= 1) return { ok: false, error: "The last active super admin must stay" };
  return { ok: true, audit: { action: "admin_role_changed", userId, from: target.role, to } };
}

export type DeactivateResult = { ok: true; audit: { action: "user_deactivated"; userId: string } } | { ok: false; error: string };

export function deactivate(user: SessionUser, team: TeamMember[], userId: string): DeactivateResult {
  if (!allowed(user)) return { ok: false, error: "Only a super admin can switch someone off" };
  const target = team.find((m) => m.id === userId);
  if (!target) return { ok: false, error: "No such team member" };
  if (target.active && target.role === "super_admin" && activeSupers(team) <= 1) return { ok: false, error: "The last active super admin must stay" };
  return { ok: true, audit: { action: "user_deactivated", userId } };
}

/** What each role can do, read from the permission table so the screen shows the table and cannot edit it. */
export function roleMatrix(): { role: StaffRole; actions: Action[] }[] {
  return STAFF_ROLES.map((role) => ({
    role,
    actions: ACTIONS.filter((a) => can(role === "dietitian" ? { role, adminRole: null, active: true } : { role: "admin", adminRole: role, active: true }, a)),
  }));
}
