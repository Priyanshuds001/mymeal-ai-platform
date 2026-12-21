import { describe, expect, it } from "vitest";
import { changeService, profileSummary, requestReveal, searchCustomers, type CustomerRow } from "./customers";
import type { SessionUser } from "../auth/types";

const ops: SessionUser = { role: "admin", adminRole: "operations", active: true };
const boss: SessionUser = { role: "admin", adminRole: "super_admin", active: true };
const support: SessionUser = { role: "admin", adminRole: "support", active: true };
const aiq: SessionUser = { role: "admin", adminRole: "ai_quality", active: true };

const row = (over: Partial<CustomerRow> = {}): CustomerRow => ({
  householdId: "h1", name: "Kulkarni", area: "Baner", phone: "919876500001", status: "active", cookName: "Sunita", ...over,
});

describe("customer search and filter (AC-ADM-25)", () => {
  const rows = [row(), row({ householdId: "h2", name: "Sharma", area: "Aundh", phone: "919876500002", status: "paused", cookName: null }), row({ householdId: "h3", name: "anand", area: "Baner", phone: "919876500003", cookName: "Meena" })];

  it("finds by name, phone or area, ignoring case and spaces", () => {
    expect(searchCustomers(rows, { query: " SHARMA " }).map((r) => r.householdId)).toEqual(["h2"]);
    expect(searchCustomers(rows, { query: "500003" }).map((r) => r.householdId)).toEqual(["h3"]);
    expect(searchCustomers(rows, { query: "baner" }).map((r) => r.householdId)).toEqual(["h3", "h1"]);
  });
  it("filters by status, area and whether a cook is assigned", () => {
    expect(searchCustomers(rows, { status: "paused" }).map((r) => r.householdId)).toEqual(["h2"]);
    expect(searchCustomers(rows, { area: "Baner" }).map((r) => r.householdId)).toEqual(["h3", "h1"]);
    expect(searchCustomers(rows, { hasCook: false }).map((r) => r.householdId)).toEqual(["h2"]);
  });
  it("is sorted by name, and an empty search lists everyone", () => {
    expect(searchCustomers(rows, {}).map((r) => r.name)).toEqual(["anand", "Kulkarni", "Sharma"]);
  });
  it("rows hold no health details", () => {
    for (const key of Object.keys(searchCustomers(rows, {})[0])) expect(key).not.toMatch(/allerg|condition|medical|health|weight|height|diagnos/i);
  });
});

describe("household profile hides health details (AC-ADM-26, 27)", () => {
  const summary = profileSummary({
    householdId: "h1", name: "Kulkarni", area: "Baner", plan: "Weekly", cookName: "Sunita", openIssues: 2, mealsConfirmed: 18, nutritionScore: 82,
    people: [{ id: "p1", name: "Asha", role: "holder", conditions: ["diabetes"], allergies: ["peanut"], weightKg: 70 } as never],
  });
  it("shows plan, cook, issues, meals confirmed and the nutrition score", () => {
    expect(summary).toMatchObject({ plan: "Weekly", cookName: "Sunita", openIssues: 2, mealsConfirmed: 18, nutritionScore: 82 });
  });
  it("lists people by name only, with health marked hidden", () => {
    expect(summary.people).toEqual([{ id: "p1", name: "Asha", health: "hidden" }]);
    expect(JSON.stringify(summary)).not.toMatch(/diabetes|peanut|70/);
  });
});

describe("revealing health details (AC-ADM-26)", () => {
  it("needs the right and a reason, and says what to log", () => {
    expect(requestReveal(ops, "p1", "Complaint about an allergy")).toEqual({ ok: true, audit: { action: "reveal_health", profileId: "p1", reason: "Complaint about an allergy" } });
    expect(requestReveal(boss, "p1", "  Check allergy  ")).toMatchObject({ ok: true, audit: { reason: "Check allergy" } });
  });
  it("is refused without a reason", () => {
    expect(requestReveal(ops, "p1", "   ")).toMatchObject({ ok: false });
    expect(requestReveal(ops, "p1", "")).toMatchObject({ ok: false });
  });
  it("is refused for support, AI quality through this route, and inactive admins", () => {
    expect(requestReveal(support, "p1", "Because")).toMatchObject({ ok: false });
    expect(requestReveal({ ...ops, active: false }, "p1", "Because")).toMatchObject({ ok: false });
    expect(requestReveal({ role: "customer", adminRole: null, active: true }, "p1", "Because")).toMatchObject({ ok: false });
    expect(requestReveal(aiq, "p1", "Because")).toMatchObject({ ok: false });
  });
});

describe("pause and cancel service (AC-ADM-25)", () => {
  it("moves active to paused or cancelled, paused to cancelled, with a reason and an audit entry", () => {
    expect(changeService(support, "h1", "active", "paused", "Family away")).toEqual({ ok: true, to: "paused", audit: { action: "pause_service", householdId: "h1", reason: "Family away" } });
    expect(changeService(ops, "h1", "paused", "cancelled", "Asked to cancel")).toMatchObject({ ok: true, audit: { action: "cancel_service" } });
    expect(changeService(ops, "h1", "pending_payment", "cancelled", "Never paid")).toMatchObject({ ok: true });
  });
  it("refuses other moves, a missing reason and people without the right", () => {
    expect(changeService(ops, "h1", "cancelled", "paused", "x")).toMatchObject({ ok: false });
    expect(changeService(ops, "h1", "active", "active" as never, "x")).toMatchObject({ ok: false });
    expect(changeService(ops, "h1", "active", "paused", " ")).toMatchObject({ ok: false });
    expect(changeService(aiq, "h1", "active", "paused", "x")).toMatchObject({ ok: false });
  });
});
