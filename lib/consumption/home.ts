// Pure rules for the Customer Home board (spec 009 AC-EAT-15, spec 006 AC-PLN-12). No data access: the screen passes in what it loaded.

export interface Headline {
  /** The big first line. */
  lead: string;
  before: string;
  /** The underlined count, or null when nothing is confirmed (no progress is implied). */
  count: string | null;
  after: string;
}

/** The design's "Keep it up! You've confirmed 1 meal so far today", or an honest "Nothing confirmed yet today" (AC-EAT-15). */
export function homeHeadline(confirmed: number): Headline {
  if (confirmed <= 0) return { lead: "Welcome back", before: "Nothing confirmed", count: null, after: "yet today" };
  return { lead: "Keep it up!", before: "You've confirmed", count: `${confirmed} ${confirmed === 1 ? "meal" : "meals"}`, after: "so far today" };
}

/** How much of a goal is done, 0 to 1. A missing goal or nothing eaten is 0, never NaN, and over the goal stops at 1. */
export function ringFraction(value: number, goal: number): number {
  if (!(goal > 0) || !(value > 0)) return 0;
  return Math.min(1, value / goal);
}

const TIMES: Record<string, string> = { breakfast: "8:00 am", lunch: "1:00 pm", snack: "4:30 pm", dinner: "7:30 pm" };

/** The time the design shows for each meal (Weekly plan and Home boards). */
export function slotTime(slot: string): string {
  return TIMES[slot] ?? "";
}

/** Whether a meal's time today has gone by: an hour after the time shown for it, India time. */
export function mealTimeOver(slot: string, now: Date): boolean {
  const m = /^(\d+):(\d+) (am|pm)$/.exec(slotTime(slot));
  if (!m) return false;
  const starts = ((Number(m[1]) % 12) + (m[3] === "pm" ? 12 : 0)) * 60 + Number(m[2]);
  return (now.getUTCHours() * 60 + now.getUTCMinutes() + 330) % 1440 > starts + 60;
}

/** The Pantry chip's second line: what has run low or out at home, so it is clear what to buy. */
export function pantryChip(levels: { level: string }[]): string {
  if (levels.length === 0) return "Not checked yet";
  const short = levels.filter((l) => ["finished", "almost_gone", "low"].includes(l.level)).length;
  return short ? `${short} to buy` : "All in stock";
}

/** The Grocery chip's second line: "2 of 7 ready". */
export function groceryChip(items: { state: string }[]): string {
  if (items.length === 0) return "No list yet";
  return `${items.filter((i) => i.state === "ready").length} of ${items.length} ready`;
}

/** The Fasting strip's text, "Asha Mon 21, Rohan Thu 24"; null when nobody has a fast coming, so the strip is not drawn. */
export function fastingLine(people: { name: string; next: string | null }[]): string | null {
  const parts = people.filter((p) => p.next).map((p) => `${p.name} ${p.next}`);
  return parts.length ? parts.join(", ") : null;
}
