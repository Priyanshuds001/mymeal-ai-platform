import { describe, expect, it } from "vitest";
import { allAssignments, changeForDay, weekSchedule } from "./schedule";
import { assignment, cook } from "./fixtures";
import type { SessionUser } from "../auth/types";

const ops: SessionUser = { role: "admin", adminRole: "operations", active: true };
const support: SessionUser = { role: "admin", adminRole: "support", active: true };
const live = assignment({ id: "a1", householdId: "h1", cookId: "c1", status: "active", meals: ["breakfast", "dinner"] });

describe("changing the cook for one day (AC-ADM-16)", () => {
  it("records one day's cook without touching the assignment", () => {
    const r = changeForDay(ops, live, "2027-01-06", cook({ id: "c2", name: "Meena" }), [live]);
    expect(r).toMatchObject({ ok: true, override: { assignmentId: "a1", date: "2027-01-06", cookId: "c2" } });
    expect(live.cookId).toBe("c1");
  });

  it("needs the right, a live assignment on that day, and an approved cook", () => {
    expect(changeForDay(support, live, "2027-01-06", cook({ id: "c2" }), [live])).toMatchObject({ ok: false });
    expect(changeForDay(ops, live, "2026-12-01", cook({ id: "c2" }), [live])).toMatchObject({ ok: false });
    expect(changeForDay(ops, assignment({ status: "completed", cookId: "c1" }), "2027-01-06", cook({ id: "c2" }), [])).toMatchObject({ ok: false });
    expect(changeForDay(ops, live, "2027-01-06", cook({ id: "c2", status: "submitted" }), [live])).toMatchObject({ ok: false });
    expect(changeForDay(ops, live, "not-a-date", cook({ id: "c2" }), [live])).toMatchObject({ ok: false });
  });

  it("refuses a cook who is not free that day unless the admin gives a reason", () => {
    const busy = assignment({ id: "b", householdId: "h2", cookId: "c2", status: "active", window: { start: "08:00", end: "10:00" } });
    expect(changeForDay(ops, live, "2027-01-06", cook({ id: "c2" }), [live, busy])).toMatchObject({ ok: false });
    expect(changeForDay(ops, live, "2027-01-06", cook({ id: "c2" }), [live, busy], "Emergency cover")).toMatchObject({ ok: true, overrideReason: "Emergency cover" });
    // a paused home keeps its cook's hour; a cancelled one does not
    expect(changeForDay(ops, live, "2027-01-06", cook({ id: "c2" }), [live, { ...busy, status: "paused" }])).toMatchObject({ ok: false });
    expect(changeForDay(ops, live, "2027-01-06", cook({ id: "c2" }), [live, { ...busy, status: "cancelled" }])).toMatchObject({ ok: true });
  });
});

describe("week schedule (AC-ADM-18)", () => {
  const monday = "2027-01-04";
  const key = (h: string, d: string, m: string) => `${h}|${d}|${m}`;

  it("lists every meal of every live home for seven days with the cook", () => {
    const rows = weekSchedule([live], [], new Set(), monday, "2027-01-05");
    expect(rows).toHaveLength(14);
    expect(rows[0]).toMatchObject({ date: "2027-01-04", householdId: "h1", meal: "breakfast", cookId: "c1" });
    expect(rows.every((r) => r.cookId === "c1")).toBe(true);
  });

  it("marks meals logged, missed or upcoming from the date and the meal log", () => {
    const logged = new Set([key("h1", "2027-01-04", "breakfast")]);
    const rows = weekSchedule([live], [], logged, monday, "2027-01-05");
    const state = (d: string, m: string) => rows.find((r) => r.date === d && r.meal === m)!.state;
    expect(state("2027-01-04", "breakfast")).toBe("logged");
    expect(state("2027-01-04", "dinner")).toBe("missed");
    expect(state("2027-01-06", "breakfast")).toBe("upcoming");
  });

  it("a single-day override shows its cook and is flagged", () => {
    const rows = weekSchedule([live], [{ assignmentId: "a1", date: "2027-01-06", cookId: "c2" }], new Set(), monday, "2027-01-05");
    expect(rows.find((r) => r.date === "2027-01-06" && r.meal === "breakfast")).toMatchObject({ cookId: "c2", overridden: true });
    expect(rows.find((r) => r.date === "2027-01-07" && r.meal === "breakfast")).toMatchObject({ cookId: "c1", overridden: false });
  });

  it("shows a home waiting for a cook as unassigned, so the screen can offer Assign", () => {
    const waiting = assignment({ id: "w", householdId: "h9" });
    const rows = weekSchedule([waiting], [], new Set(), monday, "2027-01-05");
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.state === "unassigned" && r.cookId === null)).toBe(true);
  });

  it("leaves out days outside an assignment's dates, and cancelled or completed ones", () => {
    const ends = assignment({ id: "e", householdId: "h2", cookId: "c1", status: "active", endDate: "2027-01-05" });
    const done = assignment({ id: "d", householdId: "h3", cookId: "c1", status: "completed" });
    const rows = weekSchedule([ends, done], [], new Set(), monday, "2027-01-05");
    expect(rows.filter((r) => r.householdId === "h2").map((r) => r.date)).toEqual(["2027-01-04", "2027-01-05"]);
    expect(rows.some((r) => r.householdId === "h3")).toBe(false);
  });

  it("is in date, then household, then meal order", () => {
    const rows = weekSchedule([live, assignment({ id: "z", householdId: "h0", cookId: "c1", status: "active" })], [], new Set(), monday, "2027-01-05");
    expect(rows.slice(0, 3).map((r) => `${r.householdId}:${r.meal}`)).toEqual(["h0:breakfast", "h1:breakfast", "h1:dinner"]);
  });
});

describe("all assignments (AC-ADM-18)", () => {
  it("lists each home and meal with its cook and end date, sorted by home then start", () => {
    const rows = allAssignments([assignment({ id: "b", householdId: "h2", cookId: "c1", status: "active", endDate: "2027-06-30" }), live]);
    expect(rows.map((r) => r.householdId)).toEqual(["h1", "h1", "h2"]);
    expect(rows.find((r) => r.householdId === "h2")).toMatchObject({ meal: "breakfast", cookId: "c1", endDate: "2027-06-30" });
  });
});
