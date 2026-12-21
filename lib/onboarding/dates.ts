export interface IsoDate {
  y: number;
  m: number;
  d: number;
}

/** Parses YYYY-MM-DD and rejects dates that do not exist (2026-02-30). */
export function parseIsoDate(s: unknown): IsoDate | null {
  if (typeof s !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!match) return null;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
  return { y, m, d };
}

const utc = (x: IsoDate) => Date.UTC(x.y, x.m - 1, x.d);

/** Whole days from a to b (negative when b is earlier). */
export function daysBetween(a: IsoDate, b: IsoDate): number {
  return Math.round((utc(b) - utc(a)) / 86_400_000);
}

/** Monday is 0 and Sunday is 6, the same numbering as `fasting_days.weekday`. */
export function weekdayIndex(x: IsoDate): number {
  return (new Date(utc(x)).getUTCDay() + 6) % 7;
}

/** The calendar day before an ISO date, as an ISO date string. */
export function dayBefore(s: string): string | null {
  const p = parseIsoDate(s);
  return p ? new Date(utc(p) - 86_400_000).toISOString().slice(0, 10) : null;
}
