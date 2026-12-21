import { can } from "../auth/permissions";
import type { SessionUser } from "../auth/types";

/** Customer lookup and the household profile for admins (FR-ADM-09, 15; AC-ADM-25 to 27). Health details are never in a row or a summary. */
export interface CustomerRow {
  householdId: string;
  name: string;
  area?: string;
  phone?: string;
  status: "pending_payment" | "active" | "paused" | "cancelled" | "expired";
  cookName: string | null;
}

export interface CustomerFilters {
  query?: string;
  status?: CustomerRow["status"];
  area?: string;
  hasCook?: boolean;
}

const norm = (s: string | undefined) => (s ?? "").trim().toLowerCase();

export function searchCustomers(rows: CustomerRow[], f: CustomerFilters): CustomerRow[] {
  const q = norm(f.query);
  return rows
    .filter((r) => q === "" || [r.name, r.phone, r.area].some((v) => norm(v).includes(q)))
    .filter((r) => f.status === undefined || r.status === f.status)
    .filter((r) => f.area === undefined || norm(r.area) === norm(f.area))
    .filter((r) => f.hasCook === undefined || (r.cookName !== null) === f.hasCook)
    .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || a.householdId.localeCompare(b.householdId));
}

export interface ProfileInput {
  householdId: string;
  name: string;
  area?: string;
  plan: string;
  cookName: string | null;
  openIssues: number;
  mealsConfirmed: number;
  nutritionScore: number;
  /** The caller may pass richer rows; only the id and name are kept. */
  people: { id: string; name: string }[];
}

export interface ProfileSummary {
  householdId: string;
  name: string;
  area?: string;
  plan: string;
  cookName: string | null;
  openIssues: number;
  mealsConfirmed: number;
  nutritionScore: number;
  people: { id: string; name: string; health: "hidden" }[];
}

/** The profile as first shown: people by name, health marked hidden until revealed with a reason. */
export function profileSummary(p: ProfileInput): ProfileSummary {
  return {
    householdId: p.householdId,
    name: p.name,
    area: p.area,
    plan: p.plan,
    cookName: p.cookName,
    openIssues: p.openIssues,
    mealsConfirmed: p.mealsConfirmed,
    nutritionScore: p.nutritionScore,
    people: p.people.map((x) => ({ id: x.id, name: x.name, health: "hidden" as const })),
  };
}

export type RevealResult =
  | { ok: true; audit: { action: "reveal_health"; profileId: string; reason: string } }
  | { ok: false; error: string };

/** Revealing needs the right and a reason. The caller reads the profile through the database function, which writes the audit row. */
export function requestReveal(user: SessionUser, profileId: string, reason: string): RevealResult {
  if (!can(user, "reveal_health") || user.role !== "admin") return { ok: false, error: "You cannot reveal health details" };
  const why = reason.trim();
  if (why === "") return { ok: false, error: "Give a reason to see health details" };
  return { ok: true, audit: { action: "reveal_health", profileId, reason: why } };
}

type ServiceStatus = CustomerRow["status"];
const NEXT: Partial<Record<ServiceStatus, ServiceStatus[]>> = {
  active: ["paused", "cancelled"],
  paused: ["cancelled"],
  pending_payment: ["cancelled"],
};

export type ServiceResult =
  | { ok: true; to: "paused" | "cancelled"; audit: { action: "pause_service" | "cancel_service"; householdId: string; reason: string } }
  | { ok: false; error: string };

export function changeService(user: SessionUser, householdId: string, from: ServiceStatus, to: "paused" | "cancelled", reason: string): ServiceResult {
  if (!can(user, "view_customers")) return { ok: false, error: "You cannot change a customer's service" };
  if (!NEXT[from]?.includes(to)) return { ok: false, error: `Service cannot go from ${from} to ${to}` };
  const why = reason.trim();
  if (why === "") return { ok: false, error: "Give a reason" };
  return { ok: true, to, audit: { action: to === "paused" ? "pause_service" : "cancel_service", householdId, reason: why } };
}
