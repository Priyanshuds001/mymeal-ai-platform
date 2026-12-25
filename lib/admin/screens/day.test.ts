import { describe, expect, it } from "vitest";
import type { SessionUser } from "../../auth/types";
import { buildBoard } from "../board";
import type { AdminData } from "./data";
import { allowedPages, blockedWhat, complaintRows, noPlanNeed, slaLabel, todayVisits, visitLabel, visitNeeds } from "./day";

const admin = (adminRole: string): SessionUser => ({ role: "admin", adminRole, active: true }) as SessionUser;

const data: AdminData = {
  cooks: [],
  homes: [{ id: "h1", code: "H-0001", name: "Rao", people: 2, meals: ["lunch", "dinner"], diets: [], avoid: [], startDate: null, planKind: null }],
  assignments: [
    { id: "a1", householdId: "h1", cookId: "c1", status: "active", meals: ["lunch"], startDate: "2026-12-01", endDate: null, window: { start: "11:00", end: "12:00" }, declineReason: null } as never,
  ],
  overrides: [],
  logs: [],
};

describe("AC-ADS-10 a role sees only what it can open", () => {
  it("operations runs the day but not the safety log or reviews", () => {
    const pages = allowedPages(admin("operations"));
    expect(pages).toContain("/admin/today");
    expect(pages).toContain("/admin/complaints");
    expect(pages).not.toContain("/admin/safety");
    expect(pages).not.toContain("/admin/plans");
  });
  it("support sees complaints, customers and unavailable items", () => expect(allowedPages(admin("support"))).toEqual(["/admin/complaints", "/admin/customers", "/admin/unavailable"]));
  it("AI quality sees the safety log and reviews", () => expect(allowedPages(admin("ai_quality"))).toEqual(["/admin/safety", "/admin/plans"]));
  it("a dietitian sees reviews", () => expect(allowedPages({ role: "dietitian", active: true } as SessionUser)).toEqual(["/admin/plans"]));
});

describe("AC-ADS-10 part B pages", () => {
  it("operations opens leave, payouts and change requests", () => expect(allowedPages(admin("operations"))).toEqual(expect.arrayContaining(["/admin/leave", "/admin/payouts", "/admin/changes"])));
  it("support and AI quality do not", () => {
    for (const role of ["support", "ai_quality"]) expect(allowedPages(admin(role))).not.toContain("/admin/leave");
  });
});

describe("AC-VN-01 visit notes", () => {
  it("is for operations and the super admin only", () => {
    for (const role of ["operations", "super_admin"]) expect(allowedPages(admin(role))).toContain("/admin/visit-notes");
    for (const role of ["support", "ai_quality"]) expect(allowedPages(admin(role))).not.toContain("/admin/visit-notes");
  });
});

describe("AC-ADM-22 today's visits", () => {
  it("has one visit per meal the home takes today, with and without a cook", () => {
    const v = todayVisits(data, "2026-12-22");
    expect(v.map((x) => [x.meal, x.cookId, x.start, x.logged])).toEqual([
      ["lunch", "c1", "11:00", false],
      ["dinner", null, "18:30", false],
    ]);
  });
  it("marks a logged visit and keeps the cook who logged it", () => {
    const logs = [{ householdId: "h1", date: "2026-12-22", meal: "lunch" as const, cookId: "c2", at: "", dishes: [] }];
    expect(todayVisits({ ...data, logs }, "2026-12-22")[0]).toMatchObject({ logged: true, cookId: "c2" });
  });
  it("marks a visit whose cook has not accepted, and prefers a cook who has", () => {
    const asked = { ...data.assignments[0], id: "a0", cookId: "c9", status: "requested" as const };
    expect(todayVisits({ ...data, assignments: [asked] }, "2026-12-22")[0]).toMatchObject({ cookId: "c9", awaitingReply: true });
    const both = todayVisits({ ...data, assignments: [asked, data.assignments[0]] }, "2026-12-22")[0];
    expect(both.cookId).toBe("c1");
    expect(both.awaitingReply).toBeUndefined();
    expect(visitLabel("awaiting_reply", "11:00", 13 * 60)).toBe("Waiting for reply");
  });
  it("labels lateness from the clock", () => {
    expect(visitLabel("late", "11:00", 11 * 60 + 20)).toBe("Late 20 min");
    expect(visitLabel("no_show", "11:00", 13 * 60)).toBe("No show");
    expect(visitLabel("upcoming", "11:00", 10 * 60)).toBe("Upcoming");
    expect(visitLabel("upcoming", "11:00", 11 * 60 + 5)).toBe("Due now");
  });
});

describe("AC-ADM-22 what needs a person today", () => {
  const at = (d: AdminData, hhmm: number) => {
    const board = buildBoard({ today: "2026-12-22", nowMinutes: hhmm, refreshedAt: "", visits: todayVisits(d, "2026-12-22"), openAssignments: [], changeRequests: [], plansWaiting: [], alerts: [] });
    return visitNeeds(d, board, "2026-12-22", (id) => `#${id}`).filter((n) => n.count > 0);
  };
  it("lists a missed visit as urgent and a late one, but not one with no cook", () => {
    expect(at(data, 10 * 60)).toEqual([]);
    expect(at(data, 11 * 60 + 20)).toMatchObject([{ title: "Visits running late", count: 1, sub: "#h1" }]);
    // dinner has no cook, so at 11 pm only lunch was missed by someone
    expect(at(data, 23 * 60)).toMatchObject([{ title: "Visits missed today", count: 1, urgent: true }]);
  });
  it("lists requests nobody answered, urgent once the booking has started, and never as missed", () => {
    const asked = { ...data.assignments[0], status: "requested" as const };
    expect(at({ ...data, assignments: [asked] }, 23 * 60)).toMatchObject([{ title: "Cooks who have not replied", count: 1, sub: "#h1", urgent: true }]);
    expect(at({ ...data, assignments: [{ ...asked, startDate: "2026-12-28" }] }, 23 * 60)).toMatchObject([{ count: 1, urgent: false }]);
    expect(at({ ...data, assignments: [{ ...asked, endDate: "2026-12-20" }] }, 23 * 60)).toEqual([]);
  });
  it("does not call a meal missed when nothing was planned for it", () => {
    const planned = (meals: { householdId: string; date: string; meal: string; dish: string }[], days = ["2026-12-22"]) => ({ ...data, planned: { days, meals } });
    expect(at(planned([]), 23 * 60)).toEqual([]);
    expect(at(planned([]), 11 * 60 + 20)).toEqual([]);
    expect(at(planned([{ householdId: "h1", date: "2026-12-22", meal: "dinner", dish: "Dal" }]), 23 * 60)).toEqual([]);
    // a planned meal is still missed, and so is one on a day whose plan was not read
    expect(at(planned([{ householdId: "h1", date: "2026-12-22", meal: "lunch", dish: "Dal" }]), 23 * 60)).toMatchObject([{ title: "Visits missed today", count: 1 }]);
    expect(at(planned([], ["2026-12-21"]), 23 * 60)).toMatchObject([{ title: "Visits missed today", count: 1 }]);
    expect(visitLabel("not_planned", "11:00", 13 * 60)).toBe("Nothing planned");
  });
  it("does not call a meal missed or late when it is held for a safety check", () => {
    const held = { ...data, planned: { days: ["2026-12-22"], meals: [{ householdId: "h1", date: "2026-12-22", meal: "lunch", dish: "Dal", held: true }] } };
    expect(at(held, 23 * 60)).toEqual([]);
    expect(at(held, 11 * 60 + 20)).toEqual([]);
    expect(todayVisits(held, "2026-12-22")[0]).toMatchObject({ held: true });
    expect(visitLabel("held", "11:00", 13 * 60)).toBe("On hold for a safety check");
  });
  it("MYAI-018 marks a visit whose cook has started", () => {
    const started = { ...data, planned: { days: ["2026-12-22"], meals: [{ householdId: "h1", date: "2026-12-22", meal: "lunch", dish: "Dal", cooking: true }] } };
    expect(todayVisits(started, "2026-12-22")[0]).toMatchObject({ cooking: true });
    expect(at(started, 23 * 60)).toEqual([]);
    expect(visitLabel("cooking", "11:00", 13 * 60)).toBe("Being cooked");
  });
  it("shortens a long list of homes", () => {
    const asked = ["h1", "h2", "h3", "h4", "h5"].map((householdId) => ({ ...data.assignments[0], id: householdId, householdId, status: "requested" as const }));
    expect(at({ ...data, assignments: asked }, 9 * 60)[0].sub).toBe("#h1, #h2, #h3 and 2 more");
  });
});

describe("AC-ADM-39 homes with no possible plan", () => {
  const homes = (n: number) => Array.from({ length: n }, (_, i) => ({ householdId: `h${i + 1}`, code: `H-${i + 1}` }));

  it("one home is named and opens directly", () => {
    expect(noPlanNeed(homes(1))).toMatchObject({ count: 1, sub: "#H-1. The family is waiting for us", href: "/admin/customers/h1", action: "Open home", urgent: true });
  });
  it("several homes are named, up to three, and none shows nothing", () => {
    expect(noPlanNeed(homes(5))).toMatchObject({ count: 5, sub: "#H-1, #H-2, #H-3 and 2 more. The family is waiting for us", href: "/admin/customers" });
    expect(noPlanNeed([]).count).toBe(0);
  });
  it("the safety log says what happened in words", () => {
    expect(blockedWhat("GENERATION_REJECTED", null)).toBe("No safe plan could be made");
    expect(blockedWhat("ALLERGEN", "Peanut")).toBe("Peanut");
    expect(blockedWhat("ALLERGEN", null)).toBe("The plan");
  });
});

describe("AC-ADM-28 complaints queue", () => {
  const c = (id: string, type: string, openedAt: string, status = "open") => ({ id, type, openedAt, status, householdId: "h1", cookId: null, inSafetyLog: false, notes: [] });
  it("puts allergy reports first, then the one due soonest, and hides closed ones", () => {
    const rows = complaintRows(
      [c("1", "billing", "2026-12-21T00:00:00Z"), c("2", "allergy_safety", "2026-12-22T05:00:00Z"), c("3", "other", "2026-12-22T00:00:00Z"), c("4", "other", "2026-12-22T00:00:00Z", "closed")] as never,
      "2026-12-22T05:48:00Z",
    );
    expect(rows.map((r) => r.id)).toEqual(["2", "1", "3"]);
    expect(rows[0].sla).toBe("12 min left");
  });
  it("words the time left", () => {
    expect(slaLabel(75)).toBe("1 h left");
    expect(slaLabel(60 * 30)).toBe("1 day left");
    expect(slaLabel(-130)).toBe("Overdue 2 h");
  });
});

describe("AC-ADS-10 part C pages", () => {
  it("support opens customers and unavailable items, not the team", () => {
    const pages = allowedPages(admin("support"));
    expect(pages).toEqual(expect.arrayContaining(["/admin/customers", "/admin/unavailable"]));
    expect(pages).not.toContain("/admin/team");
  });
  it("only a super admin opens the team", () => {
    expect(allowedPages(admin("super_admin"))).toContain("/admin/team");
    expect(allowedPages(admin("operations"))).not.toContain("/admin/team");
    expect(allowedPages(admin("ai_quality"))).not.toContain("/admin/customers");
  });
});

describe("AC-ADX-01 cook performance page", () => {
  it("opens for operations and super admin only", () => {
    expect(allowedPages(admin("operations"))).toContain("/admin/performance");
    expect(allowedPages(admin("support"))).not.toContain("/admin/performance");
  });
});

describe("AC-ADX-07 analytics page", () => {
  it("opens for operations and super admin only", () => {
    expect(allowedPages(admin("operations"))).toContain("/admin/analytics");
    expect(allowedPages(admin("support"))).not.toContain("/admin/analytics");
  });
});

describe("AC-ADX-09 settings page", () => {
  it("opens for the super admin only", () => {
    expect(allowedPages(admin("super_admin"))).toContain("/admin/settings");
    expect(allowedPages(admin("operations"))).not.toContain("/admin/settings");
    expect(allowedPages(admin("support"))).not.toContain("/admin/settings");
  });
});

describe("AC-ADX-15 AI configuration page", () => {
  it("opens for the super admin only", () => {
    expect(allowedPages(admin("super_admin"))).toContain("/admin/ai-config");
    expect(allowedPages(admin("ai_quality"))).not.toContain("/admin/ai-config");
    expect(allowedPages(admin("operations"))).not.toContain("/admin/ai-config");
  });
});
