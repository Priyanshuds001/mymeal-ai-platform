import { can } from "../../auth/permissions";
import type { SessionUser } from "../../auth/types";
import type { BoardVisit, VisitStatus } from "../board";
import { queue, type Complaint, type QueueRow } from "../complaints";
import { isLiveOn } from "../overlap";
import { MEAL_ORDER, VISIT_WINDOWS, type AdminData } from "./data";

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
      const a = booked.find((x) => x.meals.includes(meal));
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
      });
    }
  }
  return out;
}

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

export function visitLabel(status: VisitStatus, start: string, nowMinutes: number): string {
  if (status === "logged") return "Logged";
  if (status === "no_show") return "No show";
  if (status === "late") return `Late ${nowMinutes - minutes(start)} min`;
  return nowMinutes >= minutes(start) ? "Due now" : "Upcoming";
}

export function slaLabel(minutesLeft: number): string {
  const n = Math.abs(minutesLeft);
  const size = n >= 24 * 60 ? `${Math.floor(n / (24 * 60))} day` : n >= 60 ? `${Math.floor(n / 60)} h` : `${n} min`;
  return minutesLeft < 0 ? `Overdue ${size}` : `${size} left`;
}

export function complaintRows<T extends Complaint>(all: T[], now: string): (T & QueueRow & { sla: string })[] {
  return (queue(all, now) as (T & QueueRow)[]).map((r) => ({ ...r, sla: slaLabel(r.minutesLeft) }));
}
