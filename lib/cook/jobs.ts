/** Leave dates for the cook's Request leave screen. Pure rules, no I/O. */
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Day numbers laid out Monday first, with 0 for the blanks before the 1st. */
export function monthCells(year: number, month: number): number[] {
  const blanks = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return [...Array<number>(blanks).fill(0), ...Array.from({ length: days }, (_, i) => i + 1)];
}

export const missingForLeave = (days: number[], reason: string) => [...(days.length ? [] : ["a day"]), ...(reason ? [] : ["a reason"])];

export function leaveSummary(days: number[], visits: Record<number, number>, year = 2026, month = 12): string {
  if (!days.length) return "";
  const sorted = [...days].sort((a, b) => a - b);
  const names = sorted.map((d) => `${DAYS[new Date(Date.UTC(year, month - 1, d)).getUTCDay()]} ${d}`);
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
  const known = sorted.every((d) => visits[d] !== undefined);
  const total = sorted.reduce((sum, d) => sum + (visits[d] ?? 0), 0);
  return `${list} ${MONTHS[month - 1]}${known ? ` · ${total} visits affected` : ""}.`;
}
