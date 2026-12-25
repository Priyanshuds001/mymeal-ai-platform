import { can } from "../../auth/permissions";
import type { SessionUser } from "../../auth/types";
import type { Board, BoardVisit, VisitStatus } from "../board";
import { queue, type Complaint, type QueueRow } from "../complaints";
import { awaitingReply, bookingOn, isLiveOn } from "../overlap";
import { beingCooked, heldForCheck, MEAL_ORDER, nothingPlanned, VISIT_WINDOWS, type AdminData } from "./data";

/** The pages of parts A, B and C and the permission each needs (spec 017, AC-ADS-10). The database checks the same ones again. */
const PAGES = [
  ["/admin/overview", "assign_cooks"],
  ["/admin/today", "assign_cooks"],
  ["/admin/complaints", "manage_complaints"],
  ["/admin/safety", "view_safety_log"],
  ["/admin/plans", "read_health"],
  ["/admin/leave", "assign_cooks"],
  ["/admin/payouts", "assign_cooks"],
  ["/admin/changes", "assign_cooks"],
  ["/admin/visit-notes", "assign_cooks"],
  ["/admin/customers", "view_customers"],
  ["/admin/unavailable", "whatsapp"],
  ["/admin/team", "manage_team"],
  ["/admin/performance", "manage_cooks"],
  ["/admin/analytics", "manage_cooks"],
  // settings are for the super admin only, the same role that manages the team
  ["/admin/settings", "manage_team"],
  ["/admin/ai-config", "ai_config"],
] as const;

export const allowedPages = (user: SessionUser): string[] => PAGES.filter(([, a]) => can(user, a)).map(([href]) => href);

/** One visit for each meal a home takes on the day, with whoever is booked for it, or nobody. */
export function todayVisits(data: AdminData, date: string): BoardVisit[] {
  const out: BoardVisit[] = [];
  for (const home of data.homes) {
    const booked = data.assignments.filter((a) => a.householdId === home.id && isLiveOn(a, date));
    // a home whose plan has not started, with nobody booked, is waiting for a cook rather than for a visit today
    const started = booked.length > 0 || home.startDate === null || home.startDate <= date;
    for (const meal of MEAL_ORDER) {
      const a = bookingOn(booked, home.id, meal, date);
      const log = data.logs.find((l) => l.householdId === home.id && l.date === date && l.meal === meal);
      if (!a && !log && !(started && home.meals.includes(meal))) continue;
      const override = a && data.overrides.find((o) => o.assignmentId === a.id && o.date === date)?.cookId;
      out.push({
        id: `${home.id}:${meal}`,
        householdId: home.id,
        meal,
        cookId: log?.cookId ?? override ?? a?.cookId ?? null,
        start: a?.window.start ?? VISIT_WINDOWS[meal].start,
        logged: !!log,
        ...(a && !log && awaitingReply(a) ? { awaitingReply: true } : {}),
        ...(!log && nothingPlanned(data, home.id, meal, date) ? { notPlanned: true } : {}),
        ...(!log && beingCooked(data, home.id, meal, date) ? { cooking: true } : {}),
        ...(!log && heldForCheck(data, home.id, meal, date) ? { held: true } : {}),
      });
    }
  }
  return out;
}

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

export function visitLabel(status: VisitStatus, start: string, nowMinutes: number): string {
  if (status === "logged") return "Logged";
  if (status === "no_show") return "No show";
  if (status === "awaiting_reply") return "Waiting for reply";
  if (status === "not_planned") return "Nothing planned";
  if (status === "cooking") return "Being cooked";
  if (status === "held") return "On hold for a safety check";
  if (status === "late") return `Late ${nowMinutes - minutes(start)} min`;
  return nowMinutes >= minutes(start) ? "Due now" : "Upcoming";
}

/** Today's visits and unanswered requests that need a person, for "Needs your attention". `home` names a home by its id. */
export function visitNeeds(data: AdminData, board: Pick<Board, "visits">, today: string, home: (id: string) => string) {
  const some = (ids: string[]) => {
    const names = [...new Set(ids)].map(home);
    return names.length > 3 ? `${names.slice(0, 3).join(", ")} and ${names.length - 3} more` : names.join(", ");
  };
  const of = (status: VisitStatus) => board.visits.filter((v) => v.status === status && v.cookId !== null);
  const missed = of("no_show");
  const late = of("late");
  const asked = data.assignments.filter((a) => a.cookId !== null && awaitingReply(a) && (a.endDate === null || a.endDate >= today));
  return [
    { count: missed.length, title: "Visits missed today", sub: some(missed.map((v) => v.householdId)), href: "/admin/today", action: "See visits", urgent: true },
    { count: late.length, title: "Visits running late", sub: some(late.map((v) => v.householdId)), href: "/admin/today", action: "See visits" },
    // urgent once the booking has started, because nobody is coming until a cook accepts
    { count: asked.length, title: "Cooks who have not replied", sub: some(asked.map((a) => a.householdId)), href: "/admin/assignments", action: "See requests", urgent: asked.some((a) => a.startDate <= today) },
  ];
}

/** AC-ADM-39: homes whose family waits for a plan that no dish could fill. Oldest first; `code` is the home's short name. */
export function noPlanNeed(homes: { householdId: string; code: string }[]) {
  const names = homes.slice(0, 3).map((h) => `#${h.code}`).join(", ");
  return {
    count: homes.length,
    title: "Homes with no safe plan",
    sub: homes.length ? `${names}${homes.length > 3 ? ` and ${homes.length - 3} more` : ""}. The family is waiting for us` : "",
    href: homes.length === 1 ? `/admin/customers/${homes[0].householdId}` : "/admin/customers",
    action: homes.length === 1 ? "Open home" : "Open customers",
    urgent: true,
  };
}

/** What the safety log says was stopped. */
export const blockedWhat = (rule: string, ingredient: string | null) => ingredient ?? (rule === "GENERATION_REJECTED" ? "No safe plan could be made" : "The plan");

export function slaLabel(minutesLeft: number): string {
  const n = Math.abs(minutesLeft);
  const size = n >= 24 * 60 ? `${Math.floor(n / (24 * 60))} day` : n >= 60 ? `${Math.floor(n / 60)} h` : `${n} min`;
  return minutesLeft < 0 ? `Overdue ${size}` : `${size} left`;
}

export function complaintRows<T extends Complaint>(all: T[], now: string): (T & QueueRow & { sla: string })[] {
  return (queue(all, now) as (T & QueueRow)[]).map((r) => ({ ...r, sla: slaLabel(r.minutesLeft) }));
}
