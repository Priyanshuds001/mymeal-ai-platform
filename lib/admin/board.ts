/**
 * The Operations today board (FR-ADM-14, AC-ADM-22 to 24). Everything is worked out from what it is given:
 * a visit is late or a no show from the clock, not from a typed status. A cook who has not accepted yet cannot be either, and nor can a meal with no dish planned or one held for a safety check, which the cook's app hides. Allergy and safety alerts always come first.
 */
export type VisitStatus = "upcoming" | "logged" | "late" | "no_show" | "awaiting_reply" | "not_planned" | "held" | "cooking";

export interface Limits {
  /** Minutes after the start when a visit that has not been logged counts as late. Default 15. */
  lateAfter?: number;
  /** Minutes after the start when it counts as a no show. Default 60. */
  noShowAfter?: number;
}

const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

export function visitStatus(v: { start: string; logged: boolean; awaitingReply?: boolean; notPlanned?: boolean; held?: boolean; cooking?: boolean }, nowMinutes: number, limits: Limits = {}): VisitStatus {
  if (v.logged) return "logged";
  if (v.cooking) return "cooking";
  if (v.awaitingReply) return "awaiting_reply";
  if (v.notPlanned) return "not_planned";
  if (v.held) return "held";
  const late = limits.lateAfter ?? 15;
  const noShow = limits.noShowAfter ?? 60;
  const since = nowMinutes - minutes(v.start);
  return since >= noShow ? "no_show" : since >= late ? "late" : "upcoming";
}

export interface BoardVisit {
  id: string;
  householdId: string;
  meal: string;
  cookId: string | null;
  /** "HH:MM" */
  start: string;
  logged: boolean;
  /** The cook was asked and has not accepted, so the visit is not theirs yet. */
  awaitingReply?: boolean;
  /** No confirmed week has a dish for this meal, so there is nothing to come for. */
  notPlanned?: boolean;
  /** The cook has started and the meal is not served yet. */
  cooking?: boolean;
  /** Held for a safety check when the cook was due, so the cook was not told to come. */
  held?: boolean;
}

export interface Alert {
  id: string;
  kind: "allergy" | "safety" | "other";
  message: string;
  href: string;
}

export interface BoardInput {
  today: string;
  nowMinutes: number;
  refreshedAt: string;
  visits: BoardVisit[];
  openAssignments: { householdId: string }[];
  changeRequests: { id: string; householdId: string }[];
  plansWaiting: { planId: string; householdId: string }[];
  alerts: Alert[];
  limits?: Limits;
}

export interface Board {
  today: string;
  refreshedAt: string;
  counts: { upcoming: number; logged: number; late: number; noShow: number; awaitingReply: number; notPlanned: number; held: number; cooking: number };
  alerts: Alert[];
  visits: (BoardVisit & { status: VisitStatus })[];
  cooksOnShift: string[];
  visitsWithoutCook: (BoardVisit & { status: VisitStatus; href: string })[];
  openAssignments: { householdId: string; href: string }[];
  changeRequests: { id: string; householdId: string; href: string }[];
  plansWaiting: { planId: string; householdId: string; href: string }[];
}

export function buildBoard(input: BoardInput): Board {
  const visits = input.visits
    .map((v) => ({ ...v, status: visitStatus(v, input.nowMinutes, input.limits) }))
    .sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
  const counts = { upcoming: 0, logged: 0, late: 0, noShow: 0, awaitingReply: 0, notPlanned: 0, held: 0, cooking: 0 };
  for (const v of visits) {
    if (v.status === "no_show") counts.noShow++;
    else if (v.status === "awaiting_reply") counts.awaitingReply++;
    else if (v.status === "not_planned") counts.notPlanned++;
    else counts[v.status]++;
  }
  const urgent = input.alerts.filter((a) => a.kind !== "other");
  const rest = input.alerts.filter((a) => a.kind === "other");
  return {
    today: input.today,
    refreshedAt: input.refreshedAt,
    counts,
    alerts: [...urgent, ...rest],
    visits,
    cooksOnShift: [...new Set(visits.flatMap((v) => (v.cookId && !["awaiting_reply", "not_planned", "held"].includes(v.status) ? [v.cookId] : [])))],
    visitsWithoutCook: visits.filter((v) => v.cookId === null).map((v) => ({ ...v, href: `/admin/assign/${v.householdId}` })),
    openAssignments: input.openAssignments.map((a) => ({ householdId: a.householdId, href: `/admin/assign/${a.householdId}` })),
    changeRequests: input.changeRequests.map((r) => ({ id: r.id, householdId: r.householdId, href: `/admin/change-requests/${r.id}` })),
    plansWaiting: input.plansWaiting.map((p) => ({ planId: p.planId, householdId: p.householdId, href: `/admin/plans/${p.planId}` })),
  };
}
