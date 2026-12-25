import { describe, expect, it } from "vitest";
import type { AdminCook, AdminData, AdminHome, AdminAssignment } from "./data";
import { dayMonth, visitTime, weekLabel, weekStartOf } from "./format";
import { planAssignment } from "./plan-assign";
import { SAMPLE, SAMPLE_TODAY } from "./sample";
import { assignView, assignmentsView, directoryView, mealPanel, profileView, scheduleView, verificationView } from "./views";

const TODAY = "2026-12-17"; // a Thursday

const cook = (id: string, name: string, over: Partial<AdminCook> = {}): AdminCook => ({
  id, name, status: "approved", active: true, suspended: false, removed: false, area: "Baner", travelAreas: [], skills: [],
  languages: [], cuisines: [], experienceYears: 6, specialDishes: [], createdAt: "2026-12-16T05:00:00Z", availability: [], leaveDates: [], checks: {}, ...over,
});
const home = (id: string, name: string, over: Partial<AdminHome> = {}): AdminHome => ({
  id, code: `H-${id.toUpperCase()}`, name, area: "Baner", people: 3, meals: ["lunch", "dinner"], diets: ["vegetarian"], avoid: ["peanut"], startDate: "2026-12-21", planKind: "weekly", ...over,
});
const asg = (id: string, householdId: string, cookId: string | null, over: Partial<AdminAssignment> = {}): AdminAssignment => ({
  id, householdId, cookId, status: cookId ? "accepted" : "needs_assignment", meals: ["lunch"], startDate: "2026-12-01", endDate: null,
  window: { start: "11:00", end: "12:00" }, declineReason: null, ...over,
});
const data = (over: Partial<AdminData> = {}): AdminData => ({
  cooks: [cook("s", "Sunita", { skills: ["Allergy-aware"] }), cook("l", "Lata")],
  homes: [home("k", "Kulkarni"), home("j", "Joshi", { meals: ["dinner"] })],
  assignments: [asg("a1", "k", "s")],
  overrides: [],
  logs: [],
  ...over,
});

describe("dates as the design writes them", () => {
  it("formats a day, a visit time and a week", () => {
    expect(dayMonth("2026-12-21")).toBe("21 Dec");
    expect(visitTime("18:30")).toBe("6:30 pm");
    expect(visitTime("11:00")).toBe("11:00 am");
    expect(weekStartOf("2026-12-17")).toBe("2026-12-14");
    expect(weekLabel("2026-12-14")).toBe("14 to 20 December");
    expect(weekLabel("2026-11-30")).toBe("30 November to 6 December");
  });
});

describe("Schedule (AC-ADM-18)", () => {
  it("shows every home and meal, with Assign where there is no cook", () => {
    const view = scheduleView(data({ logs: [{ householdId: "k", date: "2026-12-14", meal: "lunch", cookId: "s", at: "2026-12-14T06:12:00Z", dishes: ["Poha"] }] }), "2026-12-14", TODAY);
    expect(view.rows.map((r) => `${r.home} ${r.meal}`)).toEqual(["Joshi dinner", "Kulkarni lunch", "Kulkarni dinner"]);
    const lunch = view.rows[1].cells;
    expect(lunch[0]).toMatchObject({ state: "logged", label: "✓ Sunita" });
    expect(lunch[1]).toMatchObject({ state: "missed", label: "Missed · Sunita" });
    expect(lunch[4]).toMatchObject({ state: "upcoming", label: "Sunita" });
    expect(view.rows[2].cells[4]).toMatchObject({ state: "unassigned", label: "Assign" });
    expect(view.rows[2].cells[0]).toMatchObject({ state: "unassigned", label: "–" });
    // Joshi dinner and Kulkarni dinner, Thursday to Sunday: past days are not something to assign
    expect(view.emptyCount).toBe(8);
  });

  it("a cook who has not accepted shows as asked, never as booked or missed", () => {
    const asked = data({ assignments: [asg("a1", "k", "s", { status: "requested" })] });
    const cells = scheduleView(asked, "2026-12-14", TODAY).rows[1].cells;
    expect(cells[1]).toMatchObject({ state: "waiting", label: "No reply · Sunita" });
    expect(cells[4]).toMatchObject({ state: "waiting", label: "Asked · Sunita" });
    expect(mealPanel(asked, "k", "lunch", "2026-12-15", TODAY)?.status).toBe("Waiting for the cook to accept");
    // an accepted booking is shown before a request for the same meal
    const both = data({ assignments: [asg("a0", "k", "l", { status: "requested" }), asg("a1", "k", "s")] });
    expect(scheduleView(both, "2026-12-14", TODAY).rows[1].cells[4]).toMatchObject({ state: "upcoming", label: "Sunita" });
  });

  it("a past day with nothing planned is not missed", () => {
    const d = data({ planned: { days: ["2026-12-14", "2026-12-15"], meals: [{ householdId: "k", date: "2026-12-15", meal: "lunch", dish: "Dal" }] } });
    const cells = scheduleView(d, "2026-12-14", TODAY).rows[1].cells;
    // Monday had nothing, Tuesday had a dish, Wednesday was not read, Friday is still to come
    expect([0, 1, 2, 4].map((i) => cells[i].state)).toEqual(["unplanned", "missed", "missed", "upcoming"]);
    expect(mealPanel(d, "k", "lunch", "2026-12-14", TODAY)?.status).toBe("Nothing was planned");
    expect(mealPanel(d, "k", "lunch", "2026-12-15", TODAY)?.status).toBe("Missed");
  });

  it("a past meal held for a safety check is not missed", () => {
    const d = data({ planned: { days: ["2026-12-14"], meals: [{ householdId: "k", date: "2026-12-14", meal: "lunch", dish: "Dal", held: true }] } });
    expect(scheduleView(d, "2026-12-14", TODAY).rows[1].cells[0]).toMatchObject({ state: "held", label: "On hold" });
    expect(mealPanel(d, "k", "lunch", "2026-12-14", TODAY)?.status).toBe("Was on hold for a safety check");
  });

  it("a one-day change shows that day's cook (AC-ADM-16)", () => {
    const view = scheduleView(data({ overrides: [{ assignmentId: "a1", date: "2026-12-18", cookId: "l" }] }), "2026-12-14", TODAY);
    expect(view.rows[1].cells[4].label).toBe("Lata");
  });
});

describe("All assignments (AC-ADM-18)", () => {
  it("lists each home and meal with its cook and end date, and counts empty and ending soon", () => {
    const view = assignmentsView(data({ assignments: [asg("a1", "k", "s", { endDate: "2026-12-20" })] }), TODAY, { tab: "all", q: "" });
    expect(view.counts).toEqual({ all: 3, empty: 2, ending: 1 });
    expect(view.rows.find((r) => r.home === "#H-K Kulkarni" && r.meal === "Lunch")).toMatchObject({ cook: "Sunita", from: "1 Dec", until: "20 Dec", assignmentId: "a1" });
    expect(view.rows.find((r) => r.meal === "Dinner" && r.householdId === "k")).toMatchObject({ cook: null, from: "-", until: "-" });
  });

  it("MYAI-037 lists a meal left open from a later day, with that day", () => {
    const open = asg("a2", "k", null, { startDate: "2026-12-18" });
    const stopped = data({ assignments: [asg("a1", "k", "s", { endDate: TODAY }), open] });
    const rows = assignmentsView(stopped, TODAY, { tab: "empty", q: "" }).rows.filter((r) => r.householdId === "k" && r.meal === "Lunch");
    expect(rows).toEqual([expect.objectContaining({ cook: null, from: "18 Dec", openFrom: "2026-12-18", assignmentId: null })]);
    // someone already asked for those days: nothing is open
    const covered = data({ assignments: [asg("a1", "k", "s", { endDate: TODAY }), asg("a3", "k", "s", { startDate: "2026-12-18", status: "requested" })] });
    expect(assignmentsView(covered, TODAY, { tab: "empty", q: "" }).rows.filter((r) => r.householdId === "k" && r.meal === "Lunch")).toEqual([]);
  });

  it("marks a cook who was asked and has not replied", () => {
    const rows = (status: "requested" | "accepted") => assignmentsView(data({ assignments: [asg("a1", "k", "s", { status })] }), TODAY, { tab: "all", q: "" }).rows;
    expect(rows("requested").find((r) => r.assignmentId === "a1")).toMatchObject({ cook: "Sunita (asked)", waiting: true });
    expect(rows("accepted").find((r) => r.assignmentId === "a1")).toMatchObject({ cook: "Sunita", waiting: false });
  });

  it("searches by home or cook", () => {
    expect(assignmentsView(data(), TODAY, { tab: "all", q: "sunita" }).rows).toHaveLength(1);
    expect(assignmentsView(data(), TODAY, { tab: "empty", q: "joshi" }).rows).toHaveLength(1);
  });
});

describe("Cooks and verification (AC-ADM-04, 05)", () => {
  const applicants = data({ cooks: [cook("r", "Rekha", { status: "submitted", cuisines: ["North Indian"], checks: { photo_id: "done", address_proof: "done" } }), cook("s", "Sunita")] });

  it("counts each step and shows the checks done", () => {
    const view = verificationView(applicants, { tab: "new", selected: null });
    expect(view.counts).toEqual({ new: 1, documents: 0, background: 0, trial: 0, approved: 1, rejected: 0 });
    expect(view.rows[0]).toMatchObject({ name: "Rekha", sub: "Baner · North Indian", applied: "16 Dec", step: "New", done: "2 of 6" });
    expect(view.selected?.checks.map((c) => c.state)).toEqual(["done", "done", "not_started", "not_started", "not_started", "not_started"]);
    expect(view.selected?.canApprove).toBe(false);
  });

  it("approval unlocks only when every check is done and the background check is recorded", () => {
    const all = { photo_id: "done", address_proof: "done", police: "done", food_certificate: "done", hygiene: "done", references: "done" } as const;
    const ready = data({ cooks: [cook("r", "Rekha", { status: "background_check", checks: all })] });
    expect(verificationView(ready, { tab: "background", selected: "r" }).selected?.canApprove).toBe(true);
    const early = data({ cooks: [cook("r", "Rekha", { status: "documents_checked", checks: all })] });
    expect(verificationView(early, { tab: "documents", selected: "r" }).selected?.canApprove).toBe(false);
  });
});

describe("Cook directory and profile (FR-COOK-02, AC-ADM-08)", () => {
  const d = data({
    cooks: [cook("s", "Sunita"), cook("l", "Lata", { active: false }), cook("r", "Rani", { suspended: true, area: "Hadapsar" }), cook("n", "New", { status: "submitted" }), cook("x", "Gone", { removed: true })],
  });

  it("lists approved cooks by name with homes, visits and status, and no score", () => {
    const view = directoryView(d, TODAY, { tab: "all", area: "", skill: "" });
    expect(view.rows.map((r) => r.name)).toEqual(["Lata", "Rani", "Sunita"]);
    expect(view.counts).toEqual({ all: 3, active: 1, leave: 0, paused: 1, suspended: 1 });
    expect(view.rows[2]).toMatchObject({ homes: 1, visits: 7, status: "Active" });
    expect(view.areas).toEqual(["Baner", "Hadapsar"]);
    expect(Object.keys(view.rows[0])).not.toContain("score");
  });

  it("the profile lists where the cook cooks", () => {
    expect(profileView(d, "s", TODAY)?.homes).toEqual([{ assignmentId: "a1", householdId: "k", home: "#H-K Kulkarni", meals: "Lunch", until: "No end date" }]);
    expect(profileView(d, "nobody", TODAY)).toBeNull();
  });
});

describe("Assign a cook (AC-ADM-11, 14)", () => {
  it("MYAI-019 says when the home has no address", () => {
    const d = data();
    const view = (hasAddress?: boolean) => assignView({ ...d, homes: d.homes.map((h) => ({ ...h, hasAddress })) }, "k", TODAY, {})?.home.noAddress;
    expect([view(false), view(true), view(undefined)]).toEqual([true, false, false]);
  });
  it("names the home's plan, and says when it is on its free trial", () => {
    const d = data();
    const plan = (planKind: string | null) => assignView({ ...d, homes: d.homes.map((h) => ({ ...h, planKind })) }, "k", TODAY, {})?.home.plan;
    expect([plan("trial"), plan("weekly"), plan(null)]).toEqual(["Free trial", "Weekly", "No plan yet"]);
  });
  it("shows the home's needs and who is free, ordered by name", () => {
    const view = assignView(data(), "k", TODAY, {});
    expect(view?.home).toMatchObject({ title: "#H-K · Baner", people: 3, meals: "14 a week", starts: "21 Dec", visits: "11:00 am and 6:30 pm" });
    expect(view?.needs).toEqual(["Peanut allergy", "Vegetarian"]);
    expect(view?.cooks.map((c) => c.name)).toEqual(["Lata", "Sunita"]);
    expect(view?.cooks[0].badge).toBe("Free at both visits");
    // Sunita's lunch is at this same home, so it is not a clash
    expect(view?.cooks[1].badge).toBe("Free at both visits");
  });

  it("makes one visit for each meal chosen", () => {
    const plan = planAssignment(data(), { householdId: "j", meals: ["lunch", "dinner"], from: "2026-12-21", until: null, cookId: "l", reason: "" }, TODAY);
    expect(plan).toMatchObject({ ok: true, items: [{ meal: "lunch", visitStart: "11:00", visitEnd: "12:00" }, { meal: "dinner", visitStart: "18:30", visitEnd: "19:30" }] });
  });

  it("asks for a reason when there is a clash, and takes it", () => {
    const input = { householdId: "j", meals: ["lunch" as const], from: "2026-12-21", until: null, cookId: "s", reason: "" };
    const refused = planAssignment(data(), input, TODAY);
    expect(refused).toMatchObject({ ok: false, warnings: ["Sunita already has a home at that time"] });
    expect(planAssignment(data(), { ...input, reason: "Short visit" }, TODAY)).toMatchObject({ ok: true });
  });

  it("refuses an unapproved cook, no meals, or a past date", () => {
    const d = data({ cooks: [cook("p", "Pooja", { status: "submitted" })] });
    const input = { householdId: "j", meals: ["lunch" as const], from: "2026-12-21", until: null, cookId: "p", reason: "x" };
    expect(planAssignment(d, input, TODAY)).toMatchObject({ ok: false, error: "Pooja cannot take new homes" });
    expect(planAssignment(data(), { ...input, cookId: "l", meals: [] }, TODAY)).toMatchObject({ ok: false, error: "Choose at least one meal" });
    expect(planAssignment(data(), { ...input, cookId: "l", from: "2026-12-01" }, TODAY)).toMatchObject({ ok: false, error: "Choose today or a later date" });
  });
});

describe("assign a cook: who is free", () => {
  it("does not count the home's own booking against its cook", () => {
    const view = assignView(SAMPLE, "k", SAMPLE_TODAY, {})!;
    expect(view.cooks.find((c) => c.id === "s")).toMatchObject({ free: true, badge: "Free at both visits" });
    expect(view.cooks.find((c) => c.id === "l")).toMatchObject({ free: false });
  });

  it("shows a cook as busy at the hour kept for a paused home", () => {
    const of = (status: AdminAssignment["status"]) =>
      assignView(data({ homes: [home("k", "Kulkarni", { meals: ["lunch"] }), home("j", "Joshi")], assignments: [asg("a1", "j", "s", { status })] }), "k", TODAY, {})!.cooks.find((c) => c.id === "s");
    expect(of("paused")).toMatchObject({ free: false, badge: "Busy 11:00 am" });
    expect(of("cancelled")).toMatchObject({ free: true });
  });
});

describe("assign a cook: a home with more than two visits", () => {
  it("lists the times as a sentence and says all visits", () => {
    const four = { ...SAMPLE, homes: SAMPLE.homes.map((h) => ({ ...h, meals: ["breakfast", "lunch", "snack", "dinner"] as const })) };
    const view = assignView(four as unknown as typeof SAMPLE, "k", SAMPLE_TODAY, {})!;
    expect(view.home.visits).toBe("8:00 am, 11:00 am, 4:00 pm and 6:30 pm");
    expect(view.home.freeLabel).toBe("Free at all visits");
  });
});
