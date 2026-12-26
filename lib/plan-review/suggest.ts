import type { OptionView } from "./swap-offers";
import type { WeekView } from "./screen-view";
import type { ReviewPlan } from "./types";

/** "Meal suggestions" on the customer's Home (AC-PLN-45, 46): which meals it is about, and how long its answers are used. */

const LABEL: Record<string, string> = { breakfast: "Breakfast", lunch: "Lunch", snack: "Snack", dinner: "Dinner" };
const DAY = 24 * 60 * 60 * 1000;

export interface SuggestMeal {
  key: string;
  label: string;
  /** The dish planned now, which a suggestion would replace. */
  dish: string;
  eaterIds: string[];
}

export interface SuggestDay {
  date: string;
  /** "tomorrow" or "Monday". */
  when: string;
  meals: SuggestMeal[];
}

/** The first day after today that can still change, with the meals that can: today's own dishes are swapped from their card. Null when none can, so the section is not drawn. */
export function suggestDay(view: WeekView | null, today: string): SuggestDay | null {
  const day = view?.days.find((d) => d.date > today && d.meals.some((m) => m.canSwap));
  if (!day) return null;
  const open = day.meals.filter((m) => m.canSwap);
  const at = Date.parse(`${day.date}T00:00:00Z`);
  const when = at - Date.parse(`${today}T00:00:00Z`) === DAY ? "tomorrow" : new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", weekday: "long" }).format(new Date(at));
  return {
    date: day.date,
    when,
    meals: open.map((m) => {
      const label = LABEL[m.slot] ?? m.slot;
      // two people can have different dishes at the same meal, so the tab says whose it is
      const shared = open.filter((o) => o.slot === m.slot).length > 1;
      return { key: m.key, label: shared ? `${label}, ${m.eaters.map((e) => e.name).join(" and ")}` : label, dish: m.name, eaterIds: m.eaters.map((e) => e.personId) };
    }),
  };
}

/** Everything a suggestion was checked against. When any of it changes, earlier suggestions are not shown again. */
export const suggestBasis = (plan: ReviewPlan): string => JSON.stringify([plan.id, plan.people, plan.fasting, plan.healthChangedAt, plan.meals.map((m) => m.name)]);

type Answer = { status: "ok"; options: OptionView[] } | { status: string; message?: string };
export type Ask = (key: string, planId: string) => Promise<Answer>;

/** Home is opened often and each request writes new offers, so the list is kept for this long. */
const SHOW_MS = 6 * 60 * 60 * 1000;
/** The database lets an offer be used for 15 minutes. An older one is asked for again when it is chosen. */
const OFFER_MS = 12 * 60 * 1000;

export function createSuggestions(ask: Ask, now: () => number = Date.now) {
  const kept = new Map<string, { at: number; answer: Promise<Answer> }>();

  function request(basis: string, key: string, planId: string): Promise<Answer> {
    const id = `${basis}|${key}`;
    const entry = { at: now(), answer: ask(key, planId) };
    kept.set(id, entry);
    const forget = () => { if (kept.get(id) === entry) kept.delete(id); };
    // only a good answer is kept, so "try again" really tries again
    entry.answer.then((a) => { if (a.status !== "ok") forget(); }, forget);
    return entry.answer;
  }

  return {
    list(basis: string, key: string, planId: string): Promise<Answer> {
      const had = kept.get(`${basis}|${key}`);
      return had && now() - had.at < SHOW_MS ? had.answer : request(basis, key, planId);
    },
    /** The offer to send for a dish on the list; null when it is no longer offered. */
    async offerFor(basis: string, key: string, planId: string, dish: string): Promise<string | null> {
      const had = kept.get(`${basis}|${key}`);
      const answer = await (had && now() - had.at < OFFER_MS ? had.answer : request(basis, key, planId));
      return "options" in answer ? (answer.options.find((o) => o.name === dish)?.offerId ?? null) : null;
    },
    clear: () => kept.clear(),
  };
}
