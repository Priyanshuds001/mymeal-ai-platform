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

/** A typed date as YYYY-MM-DD: takes that form or day/month/year. Anything else comes back as typed, so the rules refuse it. */
export function isoFromTyped(s: string): string {
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s.trim());
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : s.trim();
}

/** YYYY-MM-DD as day/month/year, for a box the customer types in. */
export function dayMonthYear(s: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : s;
}

/** Whole years and months since a birth date. Null for a date that is not real or is still to come. */
export function ageParts(birthDate: string, today: string): { years: number; months: number } | null {
  const b = parseIsoDate(birthDate), t = parseIsoDate(today);
  if (!b || !t) return null;
  const months = (t.y - b.y) * 12 + t.m - b.m - (t.d < b.d ? 1 : 0);
  return months < 0 ? null : { years: Math.floor(months / 12), months: months % 12 };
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
