/**
 * Fasting day helpers for the screen (spec 013, AC-ACC-16). The rules that accept or refuse a fasting rule are 004's (`onboarding/fasting.ts`);
 * this only works out dates and words to show. Weekdays are 0 = Monday to 6 = Sunday, as in the form.
 */
const NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const valid = (days: number[]) => [...new Set(days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b);
const weekdayOf = (iso: string) => (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7;
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** The next date (today counts) that falls on one of the weekdays, or null when none repeat. */
export function nextFastDate(today: string, weekdays: number[]): string | null {
  return upcomingFastDates(today, weekdays, 1)[0] ?? null;
}

export function upcomingFastDates(today: string, weekdays: number[], count: number): string[] {
  const days = valid(weekdays);
  if (days.length === 0 || count <= 0) return [];
  const out: string[] = [];
  for (let i = 0; out.length < count && i < 7 * count + 7; i++) {
    const d = addDays(today, i);
    if (days.includes(weekdayOf(d))) out.push(d);
  }
  return out;
}

export function fastingSummary(mode: "none" | "weekly" | "festival", weekdays: number[]): string {
  if (mode === "weekly") return `Every ${valid(weekdays).map((d) => NAMES[d]).join(", ")}`;
  return mode === "festival" ? "On festivals" : "Not regularly";
}
