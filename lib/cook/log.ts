import { says } from "../ai/model/grounding";
import { classifyAllergy } from "../onboarding/allergens";
import { namesAllergen } from "./dish-words";

/** The four-step meal log (spec 008 C). Pure rules, no I/O. */
export interface Leftover { halves: number; by: string[] }
export interface Made { name: string; amount: number; for: string[]; /** Typed by the cook, so not in the dish library (AC-COOK-28). */ typed?: boolean }
export const LEVELS = ["Finished", "Almost gone", "Low", "Half", "Full"] as const;
export type Level = (typeof LEVELS)[number];
export const TAGS = ["Guest came", "Someone unwell", "Special request", "Complaint"];

export interface MealLog {
  nothingLeft: boolean;
  leftovers: Record<string, Leftover>;
  made: Made[];
  stock: Record<string, Level>;
  /** Groceries that arrived today: shows how long things last. */
  bought: { item: string; amount: number; unit: string }[];
  note: string;
  tags: string[];
}

export const emptyLog = (): MealLog => ({ nothingLeft: false, leftovers: {}, made: [], stock: {}, bought: [], note: "", tags: [] });

export function setLeftover(log: MealLog, dish: string, patch: Partial<Leftover>): MealLog {
  const next: Leftover = { ...(log.leftovers[dish] ?? { halves: 0, by: [] }), ...patch };
  const leftovers = { ...log.leftovers };
  if (next.halves <= 0) delete leftovers[dish];
  else leftovers[dish] = next;
  return { ...log, leftovers, nothingLeft: false };
}

export function leftoversAnswered(log: MealLog) {
  const left = Object.values(log.leftovers);
  return left.length ? left.every((l) => l.by.length > 0) : log.nothingLeft;
}

export const halves = (n: number) => `${Math.floor(n / 2) || ""}${n % 2 ? "½" : ""}`;

export const toggleFor = (made: Made[], name: string, person: string) =>
  made.map((m) => (m.name === name ? { ...m, for: m.for.includes(person) ? m.for.filter((p) => p !== person) : [...m.for, person] } : m));

export type DishCheck = { dish: string; profileId: string; ok: boolean | null; reason: string | null };

/** Marks each dish "not checked" unless it was planned or cleared for everyone it was made for (AC-CKR-11, the database's own rule). */
export const applyChecks = (made: Made[], planned: string, plannedFor: string[], results: DishCheck[]) =>
  made.map((m) => ({
    ...m,
    typed: m.for.length
      ? !m.for.every((p) => (m.name === planned && plannedFor.includes(p)) || results.some((r) => r.dish === m.name && r.profileId === p && r.ok === true))
      : m.name !== planned,
  }));

/** Why the log would be refused: an unsafe dish for someone it is made for. Naming nobody means it is for everyone, as in the database. */
export const dishProblems = (made: Made[], results: DishCheck[]) =>
  results.filter((r) => r.ok === false && made.some((m) => m.name === r.dish && (!m.for.length || m.for.includes(r.profileId)))).map((r) => `${r.dish} ${r.reason}.`);

/**
 * MYAI-001: without a connection, or after the sign-in has ended, the server gives no answer for a dish. Its name is then compared with what
 * the home must avoid, which the phone already shows. The phone does not know whose allergy it is, so the dish waits for the server.
 */
export const uncheckedProblems = (made: Made[], planned: string, results: DishCheck[], avoid: string[]) =>
  made.filter((m) => m.name !== planned && !results.some((r) => r.dish === m.name)).flatMap((m) => {
    const found = avoid.find((a) => {
      const known = classifyAllergy(a.replaceAll("_", " "));
      return known && (known.typed ? says(m.name, known.text.replace(/[^\p{L}\p{N} ]/gu, "")) : namesAllergen(m.name, known.allergen));
    });
    return found ? [`${m.name} may contain ${found.replaceAll("_", " ")}, which someone here must avoid, and it could not be checked. Remove it, or try again when you are connected and signed in.`] : [];
  });

export const nextLevel = (level: Level | undefined): Level => LEVELS[level ? (LEVELS.indexOf(level) + 1) % LEVELS.length : 0];

export const groceryItems = (stock: Record<string, Level>) => Object.keys(stock).filter((k) => stock[k] === "Low" || stock[k] === "Finished");

const list = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? ""));

/** One line for each step, in order. */
export function review(log: MealLog, names: Record<string, string> = {}): [string, string, string, string] {
  const named = (ids: string[]) => list(ids.map((id) => names[id] ?? id));
  const left = Object.entries(log.leftovers).map(([dish, l]) => `${halves(l.halves)} ${dish} left by ${named(l.by)}.`).join(" ");
  const made = log.made.map((m) => `${m.amount} ${m.name}${m.for.length ? ` for ${named(m.for)}` : ""}${m.typed ? " (not checked)" : ""}.`).join(" ");
  const jars = Object.entries(log.stock).map(([item, level]) => `${names[item] ?? item} ${level.toLowerCase()}`).join(", ");
  const buy = groceryItems(log.stock);
  const bought = log.bought.length ? `Bought today: ${log.bought.map((b) => `${b.item} ${b.amount} ${b.unit}`).join(", ")}.` : "";
  const stock = [jars ? `${jars}.${buy.length ? ` ${named(buy)} to buy.` : ""}` : "", bought].filter(Boolean).join(" ");
  const notes =[log.tags.length ? `${log.tags.join(", ")}.` : "", log.note.trim()].filter(Boolean).join(" ");
  return [
    left || (log.nothingLeft ? "Nothing left." : "Not answered."),
    made || "No dishes added.",
    stock || "Not marked.",
    notes || "No notes.",
  ];
}

/** What the database takes for one meal's log (cook_save_log). */
export const logPayload = (log: MealLog) => ({
  leftovers: Object.entries(log.leftovers).map(([dish, l]) => ({ dish, halves: l.halves, by: l.by })),
  made: log.made.map((m) => ({ name: m.name, amount: m.amount, for: m.for })),
  stock: Object.entries(log.stock).map(([item, level]) => ({ item, level })),
  bought: log.bought,
  note: log.note.trim(),
  tags: log.tags,
});
