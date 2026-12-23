/** A visit's checks (spec 008 B and C). Pure rules, no I/O. */
export function readyCount(items: string[], ticked: string[]) {
  const done = items.filter((i) => ticked.includes(i)).length;
  return { done, total: items.length, left: items.length - done };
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

const DAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2026-12-17" as the boards write it: "Thursday 17 December". */
export function dayLabel(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${DAY[d.getUTCDay()]} ${d.getUTCDate()} ${MONTH[d.getUTCMonth()]}`;
}

export const title = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
