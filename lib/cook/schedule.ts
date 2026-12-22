/** Dates and counts for the cook's Schedule, Availability, Leave, Ratings and Profile screens. Pure rules, no I/O. */
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const at = (iso: string) => new Date(`${iso}T00:00:00Z`);

export function addDays(iso: string, by: number) {
  const d = at(iso);
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString().slice(0, 10);
}

/** Monday is 0, as in the database. */
export const weekdayOf = (iso: string) => (at(iso).getUTCDay() + 6) % 7;

export const weekOf = (iso: string) => Array.from({ length: 7 }, (_, i) => addDays(iso, i - weekdayOf(iso)));

export const shortDay = (iso: string) => `${DAYS[weekdayOf(iso)]} ${at(iso).getUTCDate()}`;
export const monthName = (iso: string) => MONTHS[at(iso).getUTCMonth()];

export type LeaveRow = { day: string; reason: string; status: string; visits: number };
export type LeaveGroup = { title: string; reason: string; status: string; visits: number };

export function groupLeave(rows: LeaveRow[]): LeaveGroup[] {
  const runs: LeaveRow[][] = [];
  for (const row of [...rows].sort((a, b) => a.day.localeCompare(b.day))) {
    const run = runs.at(-1);
    const last = run?.at(-1);
    if (run && last && addDays(last.day, 1) === row.day && last.reason === row.reason && last.status === row.status) run.push(row);
    else runs.push([row]);
  }
  return runs.map((run) => {
    const first = run[0].day;
    const end = run[run.length - 1].day;
    return {
      title: `${run.length > 1 ? `${shortDay(first)} to ` : ""}${shortDay(end)} ${monthName(end)}`,
      reason: run[0].reason,
      status: run[0].status,
      visits: run.reduce((sum, r) => sum + r.visits, 0),
    };
  });
}

export function shares(counts: number[]) {
  const total = counts.reduce((a, b) => a + b, 0);
  return counts.map((c) => (total ? Math.round((c / total) * 100) : 0));
}

export function availableDaysText(days: number[]) {
  const sorted = [...days].sort((a, b) => a - b);
  if (!sorted.length) return "No days set";
  const run = sorted.length > 2 && sorted.at(-1)! - sorted[0] === sorted.length - 1;
  return run ? `${DAYS[sorted[0]]} to ${DAYS[sorted.at(-1)!]}` : sorted.map((d) => DAYS[d]).join(", ");
}
