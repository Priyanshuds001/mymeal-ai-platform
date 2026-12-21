import { ACTIONS, can, type Action } from "../auth/permissions";
import type { AdminRole, SessionUser } from "../auth/types";

/** Team and roles (FR-ADM-22; AC-ADM-34, 35). Only a super admin runs it; the database applies the same rules (migration 0006) and the last active super admin always stays. */
export const ADMIN_ROLES: readonly AdminRole[] = ["super_admin", "operations", "support", "ai_quality"];

export interface TeamMember {
  id: string;
  email: string;
  adminRole: AdminRole;
  active: boolean;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const isAdminRole = (r: string): r is AdminRole => (ADMIN_ROLES as readonly string[]).includes(r);
const allowed = (user: SessionUser) => can(user, "manage_team");
const activeSupers = (team: TeamMember[]) => team.filter((m) => m.active && m.adminRole === "super_admin").length;

export type InviteResult = { ok: true; invite: { email: string; adminRole: AdminRole } } | { ok: false; error: string };

export function inviteStaff(user: SessionUser, email: string, adminRole: string): InviteResult {
  if (!allowed(user)) return { ok: false, error: "Only a super admin can invite staff" };
  const e = email.trim().toLowerCase();
  if (!EMAIL.test(e)) return { ok: false, error: "Enter a valid email address" };
  if (!isAdminRole(adminRole)) return { ok: false, error: "Choose an admin role" };
  return { ok: true, invite: { email: e, adminRole } };
}

export type RoleResult =
  | { ok: true; audit: { action: "admin_role_changed"; userId: string; from: AdminRole; to: AdminRole } }
  | { ok: false; error: string };

export function changeRole(user: SessionUser, team: TeamMember[], userId: string, to: string): RoleResult {
  if (!allowed(user)) return { ok: false, error: "Only a super admin can change a role" };
  const target = team.find((m) => m.id === userId);
  if (!target) return { ok: false, error: "No such team member" };
  if (!isAdminRole(to)) return { ok: false, error: "Choose an admin role" };
  if (target.adminRole === to) return { ok: false, error: "That is already their role" };
  if (target.active && target.adminRole === "super_admin" && activeSupers(team) <= 1) return { ok: false, error: "The last active super admin must stay" };
  return { ok: true, audit: { action: "admin_role_changed", userId, from: target.adminRole, to } };
}

export type DeactivateResult = { ok: true; audit: { action: "user_deactivated"; userId: string } } | { ok: false; error: string };

export function deactivate(user: SessionUser, team: TeamMember[], userId: string): DeactivateResult {
  if (!allowed(user)) return { ok: false, error: "Only a super admin can switch someone off" };
  const target = team.find((m) => m.id === userId);
  if (!target) return { ok: false, error: "No such team member" };
  if (target.active && target.adminRole === "super_admin" && activeSupers(team) <= 1) return { ok: false, error: "The last active super admin must stay" };
  return { ok: true, audit: { action: "user_deactivated", userId } };
}

/** What each role can do, read from the permission table so the screen shows the table and cannot edit it. */
export function roleMatrix(): { role: AdminRole; actions: Action[] }[] {
  return ADMIN_ROLES.map((role) => ({
    role,
    actions: ACTIONS.filter((a) => can({ role: "admin", adminRole: role, active: true }, a)),
  }));
}
