/** A visit's checks (spec 008 B and C). Pure rules, no I/O. */
export function readyCount(items: string[], ticked: string[]) {
  const done = items.filter((i) => ticked.includes(i)).length;
  return { done, total: items.length, left: items.length - done };
}

/** The tick for "I will follow this". It names the allergies, so a list that changes has to be accepted again. */
export const allergyTick = (avoid: string[]) => `allergy:${[...avoid].sort().join("|")}`;

/** What is still to do before cooking may start, in words for the cook; empty when Start is open (AC-COOK-22). */
export function missingToStart(avoid: string[], checklist: string[], ticked: string[]): string[] {
  const { done, total, left } = readyCount(checklist, ticked);
  return [
    ...(avoid.length && !ticked.includes(allergyTick(avoid)) ? ["accept the allergy note"] : []),
    ...(left ? [`finish the hygiene checklist (${done} of ${total} done)`] : []),
  ];
}

/** MYAI-076: a warning only. The cook may have found more, so Start stays open. */
export function finishedNote(ingredients: { id: string; name: string }[], out: string[]): string | null {
  const names = ingredients.filter((i) => out.includes(i.id)).map((i) => i.name);
  if (!names.length) return null;
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return `${list} ${names.length === 1 ? "is" : "are"} marked as finished. Check with the home or ask the admin team before you start.`;
}

const TO_SERVE: [string, string][] = [["served", "that the meal was served"], ["portions", "the portions"], ["kitchen", "the clean kitchen"]];

export const missingToServe = (ticked: string[]) => TO_SERVE.filter(([key]) => !ticked.includes(key)).map(([, what]) => what);

/** A person's share of a recipe, to one decimal. */
export function portions(value: number) {
  const n = Math.round(value * 10) / 10;
  return `${n} portion${n === 1 ? "" : "s"}`;
}

/** "18:30:00" as the boards write it: "6:30 pm". */
export function clock(time: string) {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

export const amount = (grams: number) => (grams >= 1000 ? `${Math.round(grams / 100) / 10} kg` : `${Math.round(grams)} g`);

export const nextVisit = <T extends { status: string }>(visits: T[]) => visits.find((v) => v.status !== "served" && v.status !== "skipped");

const SERVED = ["served", "confirmed_eaten", "partially_eaten", "unconfirmed"];

export type VisitState = "open" | "served" | "skipped" | "time_over";

/**
 * Where a visit stands at `now`, in India's time. A visit whose time has ended without the meal being started is over. One the cook has
 * started stays open, so that it can still be logged. Nothing is written: "time over" is only what the screen shows.
 */
export function visitState(visit: { status: string; visitEnd: string }, day: string, now: Date): VisitState {
  if (SERVED.includes(visit.status)) return "served";
  if (visit.status === "skipped") return "skipped";
  if (visit.status === "preparing" || visit.status === "prepared") return "open";
  const india = new Date(now.getTime() + 330 * 60_000).toISOString();
  const ends = `${day}T${visit.visitEnd.slice(0, 5)}`;
  return india.slice(0, 16) > ends ? "time_over" : "open";
}

const DAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2026-12-17" as the boards write it: "Thursday 17 December". */
export function dayLabel(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${DAY[d.getUTCDay()]} ${d.getUTCDate()} ${MONTH[d.getUTCMonth()]}`;
}

export const title = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/** The short tag both apps show for a home, as `mymeal.household_code` writes it. */
export const homeTag = (householdId: string) => `H-${householdId.replace(/-/g, "").slice(0, 4).toUpperCase()}`;

const HOME_COLORS = ["#2F6DB5", "#6B46C1", "#0F766E", "#A3365F", "#A35E00", "#3949AB"];

/** A home keeps its colour on every screen, so that two homes are not mistaken for each other. White text reads on each. */
export const homeColor = (code: string) => HOME_COLORS[[...code.replace(/^H-/, "")].reduce((sum, c) => sum + c.charCodeAt(0), 0) % HOME_COLORS.length];
