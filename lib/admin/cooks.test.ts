import { describe, expect, it } from "vitest";
import { addCook, deleteCook, stopAfterToday, turnOff, upcomingFor } from "./cooks";
import { assignment, cook, TODAY } from "./fixtures";
import type { SessionUser } from "../auth/types";

const ops: SessionUser = { role: "admin", adminRole: "operations", active: true };
const support: SessionUser = { role: "admin", adminRole: "support", active: true };

describe("adding a cook (AC-ADM-19)", () => {
  it("needs a name and a 4-digit PIN that is not obvious", () => {
    expect(addCook(ops, { name: "Sunita", pin: "7391" })).toMatchObject({ ok: true, cook: { name: "Sunita" } });
    expect(addCook(ops, { name: "  ", pin: "7391" })).toMatchObject({ ok: false });
    expect(addCook(ops, { name: "Sunita", pin: "12" })).toMatchObject({ ok: false });
    expect(addCook(ops, { name: "Sunita", pin: "1234" })).toMatchObject({ ok: false });
    expect(addCook(ops, { name: "Sunita", pin: "0000" })).toMatchObject({ ok: false });
  });

  it("never returns the PIN in what is stored or audited, only for showing once", () => {
    const r = addCook(ops, { name: "Sunita", pin: "7391" });
    expect(r.ok && JSON.stringify(r.cook)).not.toContain("7391");
    expect(r.ok && JSON.stringify(r.audit)).not.toContain("7391");
    expect(r.ok && r.showOnce).toBe("7391");
  });

  it("a new cook starts as submitted so verification still has to approve them", () => {
    const r = addCook(ops, { name: "Sunita", pin: "7391" });
    expect(r.ok && r.cook.status).toBe("submitted");
  });

  it("only operations and super admin can add a cook", () => {
    expect(addCook(support, { name: "Sunita", pin: "7391" })).toMatchObject({ ok: false });
    expect(addCook({ ...ops, active: false }, { name: "Sunita", pin: "7391" })).toMatchObject({ ok: false });
  });
});

describe("turning a cook off (AC-ADM-20)", () => {
  it("stops sign-in and keeps everything else", () => {
    const r = turnOff(ops, cook());
    expect(r).toMatchObject({ ok: true, cook: { active: false, id: "c1", name: "Sunita" } });
  });
  it("needs the right", () => {
    expect(turnOff(support, cook())).toMatchObject({ ok: false });
  });
});

describe("deleting a cook (AC-ADM-20)", () => {
  const a1 = assignment({ id: "a1", householdId: "h1", cookId: "c1", status: "active" });
  const a2 = assignment({ id: "a2", householdId: "h2", cookId: "c1", status: "accepted", startDate: "2027-02-01" });
  const ended = assignment({ id: "a3", householdId: "h3", cookId: "c1", status: "active", endDate: "2026-12-31" });
  const other = assignment({ id: "a4", householdId: "h4", cookId: "c9", status: "active" });
  const all = [a1, a2, ended, other];

  it("lists the upcoming assignments that need a replacement, not ended or other cooks' ones", () => {
    expect(upcomingFor("c1", all, TODAY).map((a) => a.id)).toEqual(["a1", "a2"]);
  });

  it("refuses until every upcoming assignment has a replacement", () => {
    expect(deleteCook(ops, cook(), all, {}, TODAY)).toMatchObject({ ok: false, missing: ["a1", "a2"] });
    expect(deleteCook(ops, cook(), all, { a1: "c2" }, TODAY)).toMatchObject({ ok: false, missing: ["a2"] });
  });

  it("deletes once each has a different replacement, and lists the moves", () => {
    const r = deleteCook(ops, cook(), all, { a1: "c2", a2: "c3" }, TODAY);
    expect(r).toMatchObject({ ok: true, moves: [{ assignmentId: "a1", toCookId: "c2" }, { assignmentId: "a2", toCookId: "c3" }] });
  });

  it("a replacement cannot be the cook being deleted", () => {
    expect(deleteCook(ops, cook(), all, { a1: "c1", a2: "c3" }, TODAY)).toMatchObject({ ok: false });
  });

  it("a cook with nothing upcoming can be deleted straight away", () => {
    expect(deleteCook(ops, cook({ id: "c5" }), all, {}, TODAY)).toMatchObject({ ok: true, moves: [] });
  });

  it("needs the right", () => {
    expect(deleteCook(support, cook(), all, { a1: "c2", a2: "c3" }, TODAY)).toMatchObject({ ok: false });
  });
});

describe("stop after today (AC-ADM-21)", () => {
  const running = assignment({ id: "a1", householdId: "h1", cookId: "c1", status: "active", startDate: "2027-01-01" });
  const future = assignment({ id: "a2", householdId: "h2", cookId: "c1", status: "accepted", startDate: "2027-02-01" });

  it("ends a running assignment today and opens a new request from tomorrow for the queue", () => {
    const r = stopAfterToday(ops, "c1", [running], TODAY, () => "n1");
    expect(r).toMatchObject({
      ok: true,
      ended: [{ id: "a1", endDate: TODAY, status: "active", cookId: "c1" }],
      queued: [{ id: "n1", householdId: "h1", cookId: null, status: "needs_assignment", startDate: "2027-01-06", meals: ["breakfast"] }],
    });
  });

  it("an assignment that has not started goes straight back to the queue with no cook", () => {
    const r = stopAfterToday(ops, "c1", [future], TODAY, () => "n1");
    expect(r).toMatchObject({ ok: true, ended: [], queued: [{ id: "a2", cookId: null, status: "needs_assignment", startDate: "2027-02-01" }] });
  });

  it("leaves other cooks' and finished assignments alone", () => {
    const other = assignment({ id: "o", cookId: "c9", status: "active" });
    const done = assignment({ id: "d", cookId: "c1", status: "completed" });
    expect(stopAfterToday(ops, "c1", [other, done], TODAY, () => "n1")).toMatchObject({ ok: true, ended: [], queued: [] });
  });

  it("keeps an end date that is already sooner than today", () => {
    const soon = assignment({ id: "s", householdId: "h5", cookId: "c1", status: "active", endDate: TODAY });
    expect(stopAfterToday(ops, "c1", [soon], TODAY, () => "n1")).toMatchObject({ ok: true, ended: [], queued: [] });
  });

  it("needs the right", () => {
    expect(stopAfterToday(support, "c1", [running], TODAY, () => "n1")).toMatchObject({ ok: false });
  });
});
