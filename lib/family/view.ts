/**
 * What the family page shows (spec 011 AC-FAM-03, 04, 06, 07), as plain data the page only has to draw. It works from the cut-down replies
 * of `/api/family` (see api.ts), so nothing here can show a health detail: there is none to show. A switched-off ability is left out here,
 * so the page cannot draw it by mistake.
 */
export interface FamilyInfo {
  name: string;
  canView: boolean;
  canChoose: boolean;
  canRate: boolean;
  canReport: boolean;
  canMessage: boolean;
}

export interface FamilyMeal {
  mealId: string;
  date: string;
  slot: string;
  dish: string | null;
  status: "Served" | "Upcoming" | "Skipped";
  cook: string | null;
  options: string[] | null;
  chosen: string | null;
}

export type FamilyTab = "meals" | "menu" | "message";

export interface MealCard {
  mealId: string;
  /** "Breakfast · Sunita" */
  label: string;
  title: string;
  note: string | null;
  status: string;
  action: "choose" | null;
}

const LONG = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
const SHORT = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "short" });
const at = (iso: string) => new Date(`${iso}T00:00:00Z`);
const addDays = (iso: string, n: number) => new Date(at(iso).getTime() + n * 86_400_000).toISOString().slice(0, 10);
const slotName = (slot: string) => (slot ? `${slot[0].toUpperCase()}${slot.slice(1)}` : "Meal");

function card(info: FamilyInfo, m: FamilyMeal): MealCard {
  const label = m.cook ? `${slotName(m.slot)} · ${m.cook}` : slotName(m.slot);
  const offered = info.canChoose && m.options && m.options.length > 0 && m.status === "Upcoming";
  if (offered && !m.chosen) return { mealId: m.mealId, label, title: `Choose your ${m.slot}`, note: `${m.options!.length} options from the kitchen`, status: "Choose", action: "choose" };
  if (offered && m.chosen) return { mealId: m.mealId, label, title: m.chosen, note: "You chose this", status: "Chosen", action: null };
  return { mealId: m.mealId, label, title: m.dish ?? m.chosen ?? "Menu to be confirmed", note: null, status: m.status, action: null };
}

/** AC-FAM-03, 07: Today and This week. The Rate button is not shown yet (AC-FAM-05 is not built). */
export function familyHome(info: FamilyInfo, meals: FamilyMeal[], today: string) {
  const tabs: FamilyTab[] = [];
  if (info.canView) tabs.push("meals");
  if (info.canView && info.canChoose) tabs.push("menu");
  if (info.canReport) tabs.push("message");

  const shown = info.canView ? meals : [];
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i))
    .map((d) => ({ heading: LONG.format(at(d)), cards: shown.filter((m) => m.date === d).map((m) => card(info, m)) }))
    .filter((d) => d.cards.length > 0);
  return {
    title: `${info.name} family`,
    dateLine: LONG.format(at(today)),
    tabs,
    today: shown.filter((m) => m.date === today).map((m) => card(info, m)),
    week,
  };
}

/** AC-FAM-04: one page per meal that has options the cook has not started. */
export function menuViews(info: FamilyInfo, meals: FamilyMeal[], today: string) {
  if (!info.canView || !info.canChoose) return [];
  const tomorrow = addDays(today, 1);
  return meals
    .filter((m) => m.options && m.options.length > 0 && m.status === "Upcoming" && m.date >= today)
    .map((m) => ({
      mealId: m.mealId,
      heading: `${m.date === today ? "Today" : m.date === tomorrow ? "Tomorrow" : SHORT.format(at(m.date))} · ${slotName(m.slot)}`,
      title: `Choose your ${m.slot}`,
      options: m.options as string[],
      chosen: m.chosen,
      canChange: true,
    }));
}

/** AC-FAM-06: "Which meal?" as today's meals and yesterday's, in the board's words ("Lunch today", "Dinner yesterday"). */
export function reportMeals(meals: FamilyMeal[], today: string): string[] {
  const yesterday = addDays(today, -1);
  const pick = (date: string, word: string) => meals.filter((m) => m.date === date && m.status !== "Skipped").map((m) => `${slotName(m.slot)} ${word}`);
  return [...pick(today, "today"), ...pick(yesterday, "yesterday")];
}

/** The same four choices the server accepts. */
export const REPORT_CATEGORIES = [
  { id: "late", label: "Food was late" },
  { id: "quality", label: "Quality" },
  { id: "missing", label: "Something missing" },
  { id: "other", label: "Other" },
] as const;

const WORDS: Record<string, string> = {
  link_not_working: "This link is not working. Ask your family for a new one.",
  slow_down: "Too many tries. Please wait a minute and try again.",
  try_again: "Something went wrong. Nothing was sent. Please try again.",
  cook_started: "The cook has already started this meal, so the choice cannot be changed.",
  choice_closed: "This choice has closed. The dish stays as it is.",
  not_offered: "That choice is not on the list. Please pick one of the options.",
  too_many_open: "You already have several reports open. We will answer those first.",
  bad_request: "Please check what you wrote and try again.",
};

/** Plain words for every reply status; anything unknown reads as "try again". */
export const familyWords = (status: string): string => WORDS[status] ?? WORDS.try_again;
