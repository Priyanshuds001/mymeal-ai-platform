import { can } from "../auth/permissions";
import type { SessionUser } from "../auth/types";

/**
 * The safety log and the audit log (FR-ADM-04, 19; AC-ADM-31 to 33). Read-only: this module only filters, orders and pages
 * what it is given, and has nothing that changes or removes an entry.
 */
export function canOpen(user: SessionUser, log: "safety" | "audit"): boolean {
  return can(user, log === "safety" ? "view_safety_log" : "view_audit_log");
}

export interface RuleResult {
  id: string;
  ruleId: string;
  planId?: string | null;
  ingredient?: string | null;
  outcome: "blocked" | "passed" | "escalated";
  at: string;
}

export interface LoggedComplaint {
  id: string;
  householdId: string;
  openedAt: string;
  type: string;
}

export interface SafetyEntry {
  id: string;
  kind: "rule_block" | "complaint";
  at: string;
  ruleId?: string;
  planId?: string | null;
  ingredient?: string | null;
  outcome?: "blocked" | "escalated";
  householdId?: string;
  complaintType?: string;
}

export interface SafetyFilters {
  ruleId?: string;
  from?: string;
  to?: string;
}

const time = (iso: string) => new Date(iso).getTime();
const inRange = (at: string, f: { from?: string; to?: string }) =>
  (f.from === undefined || time(at) >= time(f.from)) && (f.to === undefined || time(at) <= time(f.to));
const newestFirst = <T extends { at: string; id: string }>(a: T, b: T) => time(b.at) - time(a.at) || a.id.localeCompare(b.id);

/** Every rule-engine block or escalation, plus complaints added to the log, newest first. */
export function safetyLog(results: RuleResult[], complaints: LoggedComplaint[], f: SafetyFilters): SafetyEntry[] {
  const blocks: SafetyEntry[] = results
    .filter((r) => r.outcome === "blocked" || r.outcome === "escalated")
    .filter((r) => f.ruleId === undefined || r.ruleId === f.ruleId)
    .map((r) => ({ id: r.id, kind: "rule_block" as const, at: r.at, ruleId: r.ruleId, planId: r.planId ?? null, ingredient: r.ingredient ?? null, outcome: r.outcome as "blocked" | "escalated" }));
  const reports: SafetyEntry[] = f.ruleId !== undefined ? [] : complaints.map((c) => ({ id: c.id, kind: "complaint" as const, at: c.openedAt, householdId: c.householdId, complaintType: c.type }));
  return [...blocks, ...reports].filter((e) => inRange(e.at, f)).sort(newestFirst);
}

export interface AuditEntry {
  id: string;
  at: string;
  actorId: string | null;
  actorRole: string | null;
  customerId: string | null;
  action: string;
  reason: string | null;
}

/** Keeps only who, role, customer, action, reason and time. Anything else on the row, health values included, is dropped. */
export function toAuditEntry(raw: { id: string; at: string; actorId?: string | null; actorRole?: string | null; customerId?: string | null; action: string; reason?: string | null }): AuditEntry {
  return { id: raw.id, at: raw.at, actorId: raw.actorId ?? null, actorRole: raw.actorRole ?? null, customerId: raw.customerId ?? null, action: raw.action, reason: raw.reason ?? null };
}

export interface AuditFilters {
  actorId?: string;
  customerId?: string;
  action?: string;
  from?: string;
  to?: string;
}

export function auditLog(rows: Parameters<typeof toAuditEntry>[0][], f: AuditFilters): AuditEntry[] {
  return rows
    .map(toAuditEntry)
    .filter((e) => (f.actorId === undefined || e.actorId === f.actorId) && (f.customerId === undefined || e.customerId === f.customerId) && (f.action === undefined || e.action === f.action))
    .filter((e) => inRange(e.at, f))
    .sort(newestFirst);
}

export function page<T>(items: readonly T[], pageNumber: number, size: number): { items: T[]; page: number; pages: number; total: number } {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(1, pageNumber), pages);
  return { items: items.slice((current - 1) * size, current * size), page: current, pages, total: items.length };
}
