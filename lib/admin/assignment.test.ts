import { describe, expect, it } from "vitest";
import { assign, canMove, moveAssignment, replaceCook, respond } from "./assignment";
import { assignment, cook } from "./fixtures";
import type { SessionUser } from "../auth/types";

const ops: SessionUser = { role: "admin", adminRole: "operations", active: true };
const superAdmin: SessionUser = { role: "admin", adminRole: "super_admin", active: true };
const support: SessionUser = { role: "admin", adminRole: "support", active: true };
const household = { id: "h1", area: "Baner" };
const ctx = (over: Record<string, unknown> = {}) => ({ assignments: [], household, ...over });

describe("assigning a cook (AC-ADM-11, 12, 13)", () => {
  it("asks the cook to accept: the assignment becomes 'requested' and holds the cook", () => {
    const r = assign(ops, assignment(), cook(), ctx());
    expect(r).toMatchObject({ ok: true, warnings: [], assignment: { status: "requested", cookId: "c1", householdId: "h1" } });
  });

  it("only operations and super admin can assign; inactive admins and other roles cannot", () => {
    expect(assign(superAdmin, assignment(), cook(), ctx())).toMatchObject({ ok: true });
    expect(assign(support, assignment(), cook(), ctx())).toMatchObject({ ok: false });
    expect(assign({ ...ops, active: false }, assignment(), cook(), ctx())).toMatchObject({ ok: false });
    expect(assign({ role: "cook", adminRole: null, active: true }, assignment(), cook(), ctx())).toMatchObject({ ok: false });
  });

  it("refuses a cook who is not approved, turned off or suspended, and an override does not help (AC-ADM-14)", () => {
    for (const c of [cook({ status: "background_check" }), cook({ status: "rejected" }), cook({ active: false }), cook({ suspended: true })]) {
      expect(assign(ops, assignment(), c, ctx({ override: { reason: "urgent" } }))).toMatchObject({ ok: false });
    }
  });

  it("only a home waiting for a cook can be assigned", () => {
    expect(assign(ops, assignment({ status: "active", cookId: "c9" }), cook(), ctx())).toMatchObject({ ok: false });
  });

  it("refuses an empty meal list, a bad date or window", () => {
    expect(assign(ops, assignment({ meals: [] }), cook(), ctx())).toMatchObject({ ok: false });
    expect(assign(ops, assignment({ startDate: "2027-13-40" }), cook(), ctx())).toMatchObject({ ok: false });
    expect(assign(ops, assignment({ endDate: "2026-12-01" }), cook(), ctx())).toMatchObject({ ok: false });
    expect(assign(ops, assignment({ window: { start: "10:00", end: "08:00" } }), cook(), ctx())).toMatchObject({ ok: false });
  });
});

describe("clashes (AC-ADM-14)", () => {
  const warn = (r: ReturnType<typeof assign>) => (r.ok ? r.warnings : (r.warnings ?? [])).map((w) => w.kind);

  it("warns when the cook already has a home in that window", () => {
    const busy = assignment({ id: "b", householdId: "h2", cookId: "c1", status: "active", window: { start: "09:00", end: "11:00" } });
    expect(warn(assign(ops, assignment(), cook(), ctx({ assignments: [busy] })))).toEqual(["cook_busy"]);
  });

  it("a paused home keeps its cook and the hour, and a reason still frees it", () => {
    const paused = assignment({ id: "b", householdId: "h2", cookId: "c1", status: "paused" });
    const refused = assign(ops, assignment(), cook(), ctx({ assignments: [paused] }));
    expect(refused).toMatchObject({ ok: false, warnings: [{ kind: "cook_busy", message: `${cook().name}'s time then is kept for a paused home` }] });
    expect(assign(ops, assignment(), cook(), ctx({ assignments: [paused], override: { reason: "Long pause" } }))).toMatchObject({ ok: true });
    // the paused home itself still has its cook
    expect(warn(assign(ops, assignment(), cook(), ctx({ assignments: [assignment({ id: "b", cookId: "c2", status: "paused" })] })))).toEqual(["home_covered"]);
  });

  it("does not warn for another window, or when the other assignment has ended or been cancelled", () => {
    const other = assignment({ id: "b", householdId: "h2", cookId: "c1", status: "active", window: { start: "10:00", end: "11:00" } });
    const ended = assignment({ id: "c", householdId: "h3", cookId: "c1", status: "active", endDate: "2026-12-31" });
    const gone = assignment({ id: "d", householdId: "h4", cookId: "c1", status: "cancelled" });
    expect(assign(ops, assignment(), cook(), ctx({ assignments: [other, ended, gone] }))).toMatchObject({ ok: true, warnings: [] });
  });

  it("warns when the home already has a cook for the same meals and dates", () => {
    const covered = assignment({ id: "b", cookId: "c2", status: "accepted" });
    expect(warn(assign(ops, assignment(), cook(), ctx({ assignments: [covered] })))).toEqual(["home_covered"]);
    const otherMeal = assignment({ id: "b", cookId: "c2", status: "accepted", meals: ["dinner"] });
    expect(assign(ops, assignment(), cook(), ctx({ assignments: [otherMeal] }))).toMatchObject({ ok: true, warnings: [] });
  });

  it("warns when the cook is on leave in the period", () => {
    expect(warn(assign(ops, assignment({ endDate: "2027-01-31" }), cook({ leaveDates: ["2027-01-10"] }), ctx()))).toEqual(["cook_on_leave"]);
  });

  it("warns when the window is outside the cook's availability", () => {
    expect(warn(assign(ops, assignment({ window: { start: "18:00", end: "19:00" } }), cook(), ctx()))).toEqual(["outside_availability"]);
  });

  it("warns when the home is outside the cook's areas", () => {
    expect(warn(assign(ops, assignment(), cook({ area: "Kothrud", travelAreas: [] }), ctx()))).toEqual(["outside_area"]);
    expect(assign(ops, assignment(), cook({ area: "Kothrud", travelAreas: ["baner"] }), ctx())).toMatchObject({ ok: true, warnings: [] });
  });

  it("a warning blocks saving until an admin overrides with a reason, and the override is kept", () => {
    const c = cook({ area: "Kothrud", travelAreas: [] });
    expect(assign(ops, assignment(), c, ctx())).toMatchObject({ ok: false, warnings: [{ kind: "outside_area" }] });
    expect(assign(ops, assignment(), c, ctx({ override: { reason: "   " } }))).toMatchObject({ ok: false });
    expect(assign(ops, assignment(), c, ctx({ override: { reason: "Only cook with Jain skills" } }))).toMatchObject({ ok: true, overrideReason: "Only cook with Jain skills", warnings: [{ kind: "outside_area" }] });
  });

  it("an assignment does not clash with itself", () => {
    const self = assignment({ id: "a1", cookId: "c1", status: "requested" });
    expect(assign(ops, assignment({ status: "needs_assignment" }), cook(), ctx({ assignments: [self] }))).toMatchObject({ ok: true, warnings: [] });
  });
});

describe("accept, decline and the status path (AC-ADM-12, 13)", () => {
  const requested = assignment({ status: "requested", cookId: "c1" });

  it("accept makes it 'accepted' and keeps the cook", () => {
    expect(respond(requested, "accept")).toMatchObject({ ok: true, assignment: { status: "accepted", cookId: "c1" } });
  });

  it("decline returns the home to the queue with the reason and no cook", () => {
    expect(respond(requested, "decline")).toMatchObject({ ok: false });
    expect(respond(requested, "decline", { reason: "Too far" })).toMatchObject({ ok: true, declinedBy: "c1", reason: "Too far", assignment: { status: "needs_assignment", cookId: null } });
  });

  it("only a requested assignment can be answered", () => {
    expect(respond(assignment({ status: "active", cookId: "c1" }), "accept")).toMatchObject({ ok: false });
    expect(respond(assignment(), "decline", { reason: "x" })).toMatchObject({ ok: false });
  });

  it("allows only the path in the spec", () => {
    const allowed: [string, string][] = [["needs_assignment", "requested"], ["requested", "accepted"], ["requested", "needs_assignment"], ["accepted", "active"], ["active", "completed"], ["active", "paused"], ["paused", "active"], ["active", "cancelled"], ["needs_assignment", "cancelled"]];
    for (const [from, to] of allowed) expect(canMove(from as never, to as never), `${from} -> ${to}`).toBe(true);
    const refused: [string, string][] = [["needs_assignment", "active"], ["needs_assignment", "accepted"], ["completed", "active"], ["cancelled", "requested"], ["accepted", "needs_assignment"], ["requested", "active"]];
    for (const [from, to] of refused) expect(canMove(from as never, to as never), `${from} -> ${to}`).toBe(false);
  });

  it("an admin moves a status only with the right, and an illegal step is refused with a message", () => {
    const acc = assignment({ status: "accepted", cookId: "c1" });
    expect(moveAssignment(ops, acc, "active")).toMatchObject({ ok: true, assignment: { status: "active" } });
    expect(moveAssignment(support, acc, "active")).toMatchObject({ ok: false });
    expect(moveAssignment(ops, acc, "completed")).toMatchObject({ ok: false, error: expect.any(String) });
  });
});

describe("replacing a cook (AC-ADM-15)", () => {
  const current = assignment({ id: "a1", status: "active", cookId: "c1", startDate: "2027-01-01" });
  const newCook = cook({ id: "c2", name: "Meena" });

  it("ends the old assignment the day before and starts a new request on that date", () => {
    const r = replaceCook(ops, current, newCook, "2027-02-10", { ...ctx({ assignments: [current] }), newId: () => "a2" });
    expect(r).toMatchObject({
      ok: true,
      ended: { id: "a1", endDate: "2027-02-09", status: "completed", cookId: "c1" },
      created: { id: "a2", cookId: "c2", status: "requested", startDate: "2027-02-10", householdId: "h1", meals: ["breakfast"] },
    });
  });

  it("an assignment that never started is cancelled, not completed", () => {
    const future = assignment({ id: "a1", status: "accepted", cookId: "c1", startDate: "2027-03-01" });
    expect(replaceCook(ops, future, newCook, "2027-02-10", { ...ctx({ assignments: [future] }), newId: () => "a2" })).toMatchObject({ ok: true, ended: { status: "cancelled" } });
  });

  it("applies the same checks to the new cook", () => {
    expect(replaceCook(ops, current, cook({ id: "c2", status: "submitted" }), "2027-02-10", { ...ctx({ assignments: [current] }), newId: () => "a2" })).toMatchObject({ ok: false });
    expect(replaceCook(support, current, newCook, "2027-02-10", { ...ctx({ assignments: [current] }), newId: () => "a2" })).toMatchObject({ ok: false });
  });

  it("cannot replace a home that has no live cook", () => {
    expect(replaceCook(ops, assignment({ status: "needs_assignment" }), newCook, "2027-02-10", { ...ctx(), newId: () => "a2" })).toMatchObject({ ok: false });
  });
});

describe("a home with no area (AC-ADM-14)", () => {
  it("can be assigned without an area warning, although the database sends null", () => {
    const home = { id: "h1", area: null as unknown as undefined };
    const cook = { id: "c1", name: "Meena", status: "approved" as const, active: true, suspended: false, area: "Baner", travelAreas: [], leaveDates: [], availability: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: "06:00", end: "22:00" })) };
    const r = assign(ops, { id: "a1", householdId: "h1", cookId: null, status: "needs_assignment", meals: ["lunch"], window: { start: "12:00", end: "13:00" }, startDate: "2026-12-28", endDate: null }, cook as never, { assignments: [], household: home });
    expect(r).toMatchObject({ ok: true, warnings: [] });
  });
});
