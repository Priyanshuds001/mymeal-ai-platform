/**
 * Notifications for the customer (spec 013, AC-ACC-12, 13, 15). Pure rules, no I/O: which screen a notice may open, how notices are grouped
 * by day in India, and the unread count. The text of a notice is written by the database functions from fixed sentences and never holds a
 * health detail; this module only displays it.
 */
export type NoticeKind = "cook" | "meal" | "plan" | "nutrition" | "payment";
export type NoticeTarget = "my_plan" | "today" | "plan" | "nutrition" | "subscription";

export interface NoticeRow {
  id: string;
  message: string;
  kind: NoticeKind | null;
  target: NoticeTarget | null;
  read_at: string | null;
  created_at: string;
}

/** The only places a notice can send the app. A free link is never followed (AC-ACC-13). */
export const TARGET_ROUTES: Record<NoticeTarget, string> = {
  my_plan: "/my-plan",
  today: "/today",
  plan: "/plan",
  nutrition: "/nutrition",
  subscription: "/subscription",
};

/** The screen for a target, or null when the target is not on the list or that screen is not built yet. */
export function routeFor(target: string | null, built: ReadonlySet<string>): string | null {
  if (!target || !Object.prototype.hasOwnProperty.call(TARGET_ROUTES, target)) return null;
  return built.has(target) ? TARGET_ROUTES[target as NoticeTarget] : null;
}

const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });
const CLOCK = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true });
const WEEKDAY = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "short" });

const dayOf = (d: Date) => DAY.format(d); // YYYY-MM-DD in India
const dayBefore = (iso: string) => dayOf(new Date(Date.parse(`${iso}T12:00:00Z`) - 86_400_000));

export type GroupTitle = "Today" | "Yesterday" | "Earlier";

/** Today, Yesterday and Earlier by the India calendar day, newest first inside each, with empty groups left out. */
export function groupNotices(rows: NoticeRow[], now: Date): { title: GroupTitle; rows: NoticeRow[] }[] {
  const today = dayOf(now);
  const yesterday = dayBefore(today);
  const groups: Record<GroupTitle, NoticeRow[]> = { Today: [], Yesterday: [], Earlier: [] };
  for (const r of [...rows].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))) {
    const d = dayOf(new Date(r.created_at));
    groups[d === today ? "Today" : d === yesterday ? "Yesterday" : "Earlier"].push(r);
  }
  return (["Today", "Yesterday", "Earlier"] as GroupTitle[]).filter((t) => groups[t].length > 0).map((title) => ({ title, rows: groups[title] }));
}

export const unreadCount = (rows: NoticeRow[]): number => rows.filter((r) => r.read_at === null).length;

/** A clock time ("6:50 am") for today and yesterday, the weekday ("Wed") for anything older. */
export function timeLabel(iso: string, now: Date): string {
  const when = new Date(iso);
  const d = dayOf(when);
  const recent = d === dayOf(now) || d === dayBefore(dayOf(now));
  return recent ? CLOCK.format(when).replace(/\s?([AP])M$/i, (_, c: string) => ` ${c.toLowerCase()}m`) : WEEKDAY.format(when);
}

/** Words in the database's fixed sentences, most specific first, for notices saved without a target. */
const BY_WORDS: [RegExp, string][] = [
  [/grocer/i, "/groceries"],
  [/complaint/i, "/help"],
  [/payment|subscription|trial|refund|invoice/i, "/subscription"],
  [/fasting/i, "/fasting"],
  [/paus|resum/i, "/pause"],
  [/cook|visit/i, "/my-plan"],
  [/meal/i, "/today"],
  [/plan|week/i, "/plan"],
];

/** Where tapping a notice goes: its target when it has one, else what its sentence is about. */
export function noticeRoute(n: Pick<NoticeRow, "target" | "message">): string | null {
  if (n.target && Object.prototype.hasOwnProperty.call(TARGET_ROUTES, n.target)) return TARGET_ROUTES[n.target];
  return BY_WORDS.find(([words]) => words.test(n.message))?.[1] ?? null;
}
