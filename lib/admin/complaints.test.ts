import { describe, expect, it } from "vitest";
import { COMPLAINT_TYPES, dueAt, priorityOf, queue, takeAction, timeLeftMinutes, type Complaint } from "./complaints";
import type { SessionUser } from "../auth/types";

const ops: SessionUser = { role: "admin", adminRole: "operations", active: true };
const support: SessionUser = { role: "admin", adminRole: "support", active: true };
const aiq: SessionUser = { role: "admin", adminRole: "ai_quality", active: true };
const complaint = (over: Partial<Complaint> = {}): Complaint => ({
  id: "k1", type: "food_quality", householdId: "h1", cookId: "c1", openedAt: "2027-01-05T09:00:00.000Z", status: "open", inSafetyLog: false, notes: [], ...over,
});

describe("complaint types and priority (AC-ADM-28)", () => {
  it("starts with the six types in the spec", () => {
    expect([...COMPLAINT_TYPES]).toEqual(["allergy_safety", "food_quality", "cook_behaviour", "late_or_missed", "billing", "other"]);
  });
  it("allergy and safety is the top priority, everything else normal", () => {
    expect(priorityOf("allergy_safety")).toBe("safety");
    for (const t of COMPLAINT_TYPES.filter((x) => x !== "allergy_safety")) expect(priorityOf(t)).toBe("normal");
  });
  it("is due in 1 hour for safety and 24 hours for the rest (defaults)", () => {
    expect(dueAt("allergy_safety", "2027-01-05T09:00:00.000Z")).toBe("2027-01-05T10:00:00.000Z");
    expect(dueAt("billing", "2027-01-05T09:00:00.000Z")).toBe("2027-01-06T09:00:00.000Z");
  });
});

describe("the queue (AC-ADM-28)", () => {
  const now = "2027-01-05T09:30:00.000Z";
  it("lists open complaints only, safety first, then the one due soonest", () => {
    const rows = queue([
      complaint({ id: "a", type: "billing", openedAt: "2027-01-05T08:00:00.000Z" }),
      complaint({ id: "b", type: "allergy_safety", openedAt: "2027-01-05T09:20:00.000Z" }),
      complaint({ id: "c", type: "billing", openedAt: "2027-01-05T07:00:00.000Z" }),
      complaint({ id: "d", type: "other", status: "closed" }),
      complaint({ id: "e", type: "allergy_safety", openedAt: "2027-01-05T09:00:00.000Z" }),
    ], now);
    expect(rows.map((r) => r.id)).toEqual(["e", "b", "c", "a"]);
  });
  it("shows the time left, negative once overdue", () => {
    expect(timeLeftMinutes("2027-01-05T10:00:00.000Z", now)).toBe(30);
    expect(timeLeftMinutes("2027-01-05T09:00:00.000Z", now)).toBe(-30);
    const [row] = queue([complaint({ type: "allergy_safety", openedAt: "2027-01-05T09:00:00.000Z" })], now);
    expect(row).toMatchObject({ priority: "safety", minutesLeft: 30, overdue: false });
  });
});

describe("actions (AC-ADM-29, 30)", () => {
  it("needs the complaints right: operations and support may, AI quality may not", () => {
    expect(takeAction(ops, complaint(), { kind: "close", note: "Spoke to the family" })).toMatchObject({ ok: true });
    expect(takeAction(support, complaint(), { kind: "close", note: "Resolved" })).toMatchObject({ ok: true });
    expect(takeAction(aiq, complaint(), { kind: "close", note: "x" })).toMatchObject({ ok: false });
    expect(takeAction({ ...ops, active: false }, complaint(), { kind: "close", note: "x" })).toMatchObject({ ok: false });
  });
  it("closing needs a note and closes the complaint", () => {
    expect(takeAction(ops, complaint(), { kind: "close", note: "  " })).toMatchObject({ ok: false });
    const r = takeAction(ops, complaint(), { kind: "close", note: "Refunded by hand" });
    expect(r).toMatchObject({ ok: true, complaint: { status: "closed", notes: ["Refunded by hand"] } });
  });
  it("a closed complaint cannot be acted on again", () => {
    expect(takeAction(ops, complaint({ status: "closed" }), { kind: "close", note: "x" })).toMatchObject({ ok: false });
  });
  it("adding to the safety log marks the complaint and keeps it open", () => {
    expect(takeAction(ops, complaint({ type: "allergy_safety" }), { kind: "add_to_safety_log" })).toMatchObject({ ok: true, complaint: { inSafetyLog: true, status: "open" } });
  });
  it("calling the household only shows the number, nothing changes", () => {
    const r = takeAction(ops, complaint(), { kind: "call_household" });
    expect(r).toMatchObject({ ok: true, complaint: { status: "open", inSafetyLog: false }, effect: "show_phone" });
  });
  it("suspending a cook needs the manage cooks right and a cook on the complaint", () => {
    expect(takeAction(ops, complaint(), { kind: "suspend_cook", reason: "Allergy mix-up" })).toMatchObject({ ok: true, effect: "suspend_cook", cookId: "c1" });
    expect(takeAction(support, complaint(), { kind: "suspend_cook", reason: "x" })).toMatchObject({ ok: false });
    expect(takeAction(ops, complaint({ cookId: null }), { kind: "suspend_cook", reason: "x" })).toMatchObject({ ok: false });
    expect(takeAction(ops, complaint(), { kind: "suspend_cook", reason: " " })).toMatchObject({ ok: false });
  });
  it("refund is not available yet", () => {
    expect(takeAction(ops, complaint(), { kind: "refund" })).toMatchObject({ ok: false, error: expect.stringMatching(/not available yet/i) });
  });
});
