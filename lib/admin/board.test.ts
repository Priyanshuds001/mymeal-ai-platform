import { describe, expect, it } from "vitest";
import { buildBoard, visitStatus, type BoardInput } from "./board";

const base = (over: Partial<BoardInput> = {}): BoardInput => ({
  today: "2027-01-05",
  nowMinutes: 9 * 60,
  refreshedAt: "2027-01-05T09:00:00+05:30",
  visits: [],
  openAssignments: [],
  changeRequests: [],
  plansWaiting: [],
  alerts: [],
  ...over,
});
const visit = (over = {}) => ({ id: "v1", householdId: "h1", meal: "breakfast", cookId: "c1", start: "08:00", logged: false, ...over });

describe("visit status from times (AC-ADM-23)", () => {
  it("is logged once logged, whatever the time", () => {
    expect(visitStatus({ start: "08:00", logged: true }, 23 * 60)).toBe("logged");
  });
  it("is upcoming before the start and until the late limit", () => {
    expect(visitStatus({ start: "08:00", logged: false }, 7 * 60)).toBe("upcoming");
    expect(visitStatus({ start: "08:00", logged: false }, 8 * 60 + 14)).toBe("upcoming");
  });
  it("is late 15 minutes after the start, no show 60 minutes after (defaults)", () => {
    expect(visitStatus({ start: "08:00", logged: false }, 8 * 60 + 15)).toBe("late");
    expect(visitStatus({ start: "08:00", logged: false }, 8 * 60 + 59)).toBe("late");
    expect(visitStatus({ start: "08:00", logged: false }, 9 * 60)).toBe("no_show");
  });
  it("uses the limits given", () => {
    expect(visitStatus({ start: "08:00", logged: false }, 8 * 60 + 10, { lateAfter: 10, noShowAfter: 30 })).toBe("late");
    expect(visitStatus({ start: "08:00", logged: false }, 8 * 60 + 30, { lateAfter: 10, noShowAfter: 30 })).toBe("no_show");
  });
});

describe("today board (AC-ADM-22, 24)", () => {
  it("counts visits by status and shows the refresh time", () => {
    const b = buildBoard(base({ visits: [visit({ id: "a", logged: true }), visit({ id: "b", start: "08:30" }), visit({ id: "c", start: "07:00" }), visit({ id: "d", start: "12:00" })] }));
    expect(b.counts).toEqual({ upcoming: 1, logged: 1, late: 1, noShow: 1, awaitingReply: 0, notPlanned: 0, held: 0, cooking: 0 });
    expect(b.visits.map((v) => [v.id, v.status])).toEqual([["c", "no_show"], ["a", "logged"], ["b", "late"], ["d", "upcoming"]]);
    expect(b.refreshedAt).toBe("2027-01-05T09:00:00+05:30");
  });

  it("a cook who has not accepted is never late or a no show, and is not on shift (AC-ADM-23)", () => {
    const b = buildBoard(base({ nowMinutes: 20 * 60, visits: [visit({ awaitingReply: true }), visit({ id: "v2", cookId: "c2", awaitingReply: true, logged: true })] }));
    expect(b.visits.map((v) => v.status)).toEqual(["awaiting_reply", "logged"]);
    expect(b.counts).toEqual({ upcoming: 0, logged: 1, late: 0, noShow: 0, awaitingReply: 1, notPlanned: 0, held: 0, cooking: 0 });
    expect(b.cooksOnShift).toEqual(["c2"]);
  });

  it("a meal with no dish planned is never late or a no show, unless it was logged (AC-ADM-23)", () => {
    const b = buildBoard(base({ nowMinutes: 20 * 60, visits: [visit({ notPlanned: true }), visit({ id: "v2", cookId: "c2", notPlanned: true, logged: true }), visit({ id: "v3", cookId: "c3" })] }));
    expect(b.visits.map((v) => v.status)).toEqual(["not_planned", "logged", "no_show"]);
    expect(b.counts).toEqual({ upcoming: 0, logged: 1, late: 0, noShow: 1, awaitingReply: 0, notPlanned: 1, held: 0, cooking: 0 });
    expect(b.cooksOnShift).toEqual(["c2", "c3"]);
  });

  it("MYAI-018 a meal being cooked is shown as such, not as late or a no show", () => {
    const b = buildBoard(base({ nowMinutes: 20 * 60, visits: [visit({ cooking: true }), visit({ id: "v2", cookId: "c2", cooking: true, logged: true })] }));
    expect(b.visits.map((v) => v.status)).toEqual(["cooking", "logged"]);
    expect(b.counts).toMatchObject({ cooking: 1, late: 0, noShow: 0, logged: 1 });
    expect(b.cooksOnShift).toEqual(["c1", "c2"]);
  });

  it("a meal held for a safety check is never late or a no show, and its cook is not on shift (AC-ADM-23)", () => {
    const b = buildBoard(base({ nowMinutes: 20 * 60, visits: [visit({ held: true }), visit({ id: "v2", cookId: "c2", held: true, logged: true })] }));
    expect(b.visits.map((v) => v.status)).toEqual(["held", "logged"]);
    expect(b.counts).toMatchObject({ late: 0, noShow: 0, held: 1, logged: 1 });
    expect(b.cooksOnShift).toEqual(["c2"]);
  });

  it("orders visits by start time, then id", () => {
    const b = buildBoard(base({ visits: [visit({ id: "z", start: "10:00" }), visit({ id: "a", start: "10:00" }), visit({ id: "m", start: "06:00" })] }));
    expect(b.visits.map((v) => v.id)).toEqual(["m", "a", "z"]);
  });

  it("lists cooks on shift once each, and visits with no cook", () => {
    const b = buildBoard(base({ visits: [visit({ id: "a", cookId: "c1" }), visit({ id: "b", cookId: "c1", meal: "dinner", start: "19:00" }), visit({ id: "c", cookId: "c2" }), visit({ id: "d", cookId: null, householdId: "h9" })] }));
    expect(b.cooksOnShift).toEqual(["c1", "c2"]);
    expect(b.visitsWithoutCook.map((v) => v.id)).toEqual(["d"]);
    expect(b.visitsWithoutCook[0].href).toBe("/admin/assign/h9");
  });

  it("every item links to the screen that acts on it", () => {
    const b = buildBoard(base({
      openAssignments: [{ householdId: "h2" }],
      changeRequests: [{ id: "r1", householdId: "h3" }],
      plansWaiting: [{ planId: "p1", householdId: "h4" }],
    }));
    expect(b.openAssignments).toEqual([{ householdId: "h2", href: "/admin/assign/h2" }]);
    expect(b.changeRequests).toEqual([{ id: "r1", householdId: "h3", href: "/admin/change-requests/r1" }]);
    expect(b.plansWaiting).toEqual([{ planId: "p1", householdId: "h4", href: "/admin/plans/p1" }]);
  });

  it("puts allergy and safety alerts first, others after, keeping the order within each group", () => {
    const b = buildBoard(base({
      alerts: [
        { id: "1", kind: "other", message: "Cook late", href: "/x" },
        { id: "2", kind: "safety", message: "Rule block", href: "/y" },
        { id: "3", kind: "other", message: "Cook sick", href: "/z" },
        { id: "4", kind: "allergy", message: "Peanut flagged", href: "/w" },
      ],
    }));
    expect(b.alerts.map((a) => a.id)).toEqual(["2", "4", "1", "3"]);
  });

  it("an empty day is an empty board, not an error", () => {
    const b = buildBoard(base());
    expect(b).toMatchObject({ counts: { upcoming: 0, logged: 0, late: 0, noShow: 0 }, cooksOnShift: [], alerts: [], visits: [] });
  });
});
