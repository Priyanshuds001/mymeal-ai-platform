import { describe, expect, it } from "vitest";
import * as logs from "./logs";
import { auditLog, canOpen, page, safetyLog, toAuditEntry } from "./logs";
import type { SessionUser } from "../auth/types";

const mk = (adminRole: SessionUser["adminRole"]): SessionUser => ({ role: "admin", adminRole, active: true });

describe("who may open the logs (AC-ADM-33)", () => {
  it("the safety log is for super admin and AI quality", () => {
    expect(canOpen(mk("super_admin"), "safety")).toBe(true);
    expect(canOpen(mk("ai_quality"), "safety")).toBe(true);
    expect(canOpen(mk("operations"), "safety")).toBe(false);
    expect(canOpen(mk("support"), "safety")).toBe(false);
  });
  it("the audit log is for super admin only", () => {
    expect(canOpen(mk("super_admin"), "audit")).toBe(true);
    for (const r of ["operations", "support", "ai_quality"] as const) expect(canOpen(mk(r), "audit")).toBe(false);
    expect(canOpen({ ...mk("super_admin"), active: false }, "audit")).toBe(false);
  });
});

describe("safety log (AC-ADM-31)", () => {
  const blocks = [
    { id: "v1", ruleId: "SAF-01", planId: "p1", ingredient: "peanut", outcome: "blocked", at: "2027-01-05T08:00:00Z" },
    { id: "v2", ruleId: "SAF-02", planId: "p2", ingredient: "milk", outcome: "passed", at: "2027-01-05T09:00:00Z" },
    { id: "v3", ruleId: "SAF-01", planId: "p3", ingredient: "egg", outcome: "escalated", at: "2027-01-05T10:00:00Z" },
  ] as const;
  const complaints = [{ id: "k1", householdId: "h1", openedAt: "2027-01-05T09:30:00Z", type: "allergy_safety" }];

  it("lists blocked and escalated rule results and complaints added to it, newest first", () => {
    const rows = safetyLog([...blocks], complaints, {});
    expect(rows.map((r) => r.id)).toEqual(["v3", "k1", "v1"]);
    expect(rows.find((r) => r.id === "v1")).toMatchObject({ kind: "rule_block", ruleId: "SAF-01", planId: "p1", ingredient: "peanut" });
    expect(rows.find((r) => r.id === "k1")).toMatchObject({ kind: "complaint", householdId: "h1" });
  });
  it("filters by rule and by dates without changing the entries", () => {
    expect(safetyLog([...blocks], complaints, { ruleId: "SAF-01" }).map((r) => r.id)).toEqual(["v3", "v1"]);
    expect(safetyLog([...blocks], complaints, { from: "2027-01-05T09:00:00Z", to: "2027-01-05T10:00:00Z" }).map((r) => r.id)).toEqual(["v3", "k1"]);
    expect(blocks).toHaveLength(3);
  });
});

describe("audit log (AC-ADM-31, 33)", () => {
  const raw = {
    id: "a1", at: "2027-01-05T08:00:00Z", actorId: "u1", actorRole: "operations", customerId: "h1", action: "reveal_health", reason: "Allergy complaint",
    allergies: ["peanut"], conditions: ["diabetes"], details: { weight: 70, note: "x" }, weightKg: 70,
  };
  it("keeps who, role, customer, action, reason and time, and never any health values", () => {
    const e = toAuditEntry(raw);
    expect(e).toEqual({ id: "a1", at: "2027-01-05T08:00:00Z", actorId: "u1", actorRole: "operations", customerId: "h1", action: "reveal_health", reason: "Allergy complaint" });
    expect(JSON.stringify(e)).not.toMatch(/peanut|diabetes|70/);
  });
  it("filters by actor, customer and action, newest first", () => {
    const rows = [raw, { ...raw, id: "a2", at: "2027-01-05T09:00:00Z", actorId: "u2", customerId: "h2", action: "pause_service" }];
    expect(auditLog(rows, {}).map((r) => r.id)).toEqual(["a2", "a1"]);
    expect(auditLog(rows, { actorId: "u1" }).map((r) => r.id)).toEqual(["a1"]);
    expect(auditLog(rows, { customerId: "h2" }).map((r) => r.id)).toEqual(["a2"]);
    expect(auditLog(rows, { action: "reveal_health" }).map((r) => r.id)).toEqual(["a1"]);
  });
});

describe("paging (AC-ADM-32)", () => {
  it("returns a slice and leaves the source alone", () => {
    const src = [1, 2, 3, 4, 5];
    expect(page(src, 2, 2)).toEqual({ items: [3, 4], page: 2, pages: 3, total: 5 });
    expect(page(src, 9, 2).items).toEqual([5]);
    expect(src).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("read-only (AC-ADM-32)", () => {
  it("exports nothing that edits or deletes entries", () => {
    for (const name of Object.keys(logs)) expect(name).not.toMatch(/update|delete|remove|edit|erase|clear|set[A-Z]/i);
  });
});
