/**
 * Help, complaints and privacy (spec 013 part B, AC-ACC-19 to 30). Pure rules shared by the customer app; the database repeats every check
 * that matters (raise_complaint maps the category, decides a safety complaint and caps open ones).
 */

/** The six categories of the design's "Raise a complaint" board. Billing is reached from Help and has no chip of its own. */
export type Category = "late_meal" | "quality" | "portion" | "hygiene" | "allergy" | "billing" | "other";

export const CATEGORIES: readonly { id: Category; label: string }[] = [
  { id: "late_meal", label: "Late meal" },
  { id: "quality", label: "Quality" },
  { id: "portion", label: "Portion" },
  { id: "hygiene", label: "Hygiene" },
  { id: "allergy", label: "Allergy" },
  { id: "other", label: "Other" },
];

const ALL: readonly string[] = [...CATEGORIES.map((c) => c.id), "billing"];

export const DETAIL_MIN = 10;
export const DETAIL_MAX = 1000;
export const MEAL_MAX = 80;

export type ComplaintCheck =
  | { ok: true; value: { category: Category; meal: string; detail: string } }
  | { ok: false; field: "category" | "meal" | "detail"; message: string };

/** The form's own check, so a mistake is shown next to the field before anything is sent. */
export function validateComplaint(input: { category: string | null; meal: string; detail: string }): ComplaintCheck {
  if (!input.category || !ALL.includes(input.category)) return { ok: false, field: "category", message: "Choose what it is about" };
  const meal = (input.meal ?? "").trim();
  if (meal.length > MEAL_MAX) return { ok: false, field: "meal", message: `Keep the meal name under ${MEAL_MAX} characters` };
  const detail = (input.detail ?? "").trim();
  if (detail.length < DETAIL_MIN) return { ok: false, field: "detail", message: `Tell us a little more (at least ${DETAIL_MIN} characters)` };
  if (detail.length > DETAIL_MAX) return { ok: false, field: "detail", message: `Keep it under ${DETAIL_MAX} characters` };
  return { ok: true, value: { category: input.category as Category, meal, detail } };
}

/** "#C-514", as the design writes a ticket. */
export const ticketNumber = (n: number): string => `#C-${n}`;

export const ALLERGY_BANNER = "Had a reaction? Get medical help first, then tell us. Allergy reports are handled right away.";

/** The topics of the design's Help board. Each opens a complaint of the matching category; no answers are invented here. */
export const HELP_TOPICS: readonly { id: string; title: string; category: Category }[] = [
  { id: "late", title: "Late or missed meal", category: "late_meal" },
  { id: "quality", title: "Quality or portion", category: "quality" },
  { id: "billing", title: "Billing", category: "billing" },
  { id: "allergy", title: "Allergy concern", category: "allergy" },
];

export function searchTopics(query: string): typeof HELP_TOPICS {
  const q = (query ?? "").trim().toLowerCase();
  return q ? HELP_TOPICS.filter((t) => t.title.toLowerCase().includes(q)) : HELP_TOPICS;
}

/** The three switches of the design's Privacy board. The health-data one is the consent already kept for the account holder (004). */
export type ChoiceKey = "health_data" | "meal_photos" | "share_notes";

export const PRIVACY_CHOICES: readonly { key: ChoiceKey; title: string; note: string }[] = [
  { key: "health_data", title: "Use my health data", note: "Needed to plan your meals" },
  { key: "meal_photos", title: "Keep my meal photos", note: "Used only for your questions" },
  { key: "share_notes", title: "Share allergy notes with my cook", note: "Recipes and prep notes only. Your avoid list is always shared, for your safety." },
];

export const STORED_TEXT = "Profile and household, health and diet details, meal plans, what you confirmed eating, photos you send the assistant, and invoices. Staff access to your health data is logged.";

export const DELETE_WAIT_DAYS = 14;

const LONG = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });

/** What the customer is told once a delete is requested. It names the date and never says the data is gone everywhere at once (AC-ACC-30). */
export const deleteDateLine = (runAfterIso: string): string => `We have your request. We plan to delete your data on ${LONG.format(new Date(`${runAfterIso}T00:00:00Z`))} unless you cancel before then.`;

export const DELETE_CONFIRM = `We will record your request and end your subscription. We plan to delete your data after ${DELETE_WAIT_DAYS} days unless you cancel, and it cannot be undone after that. Payment and invoice records are kept, without your health details. Copies in backups leave on the normal schedule.`;

export const EXPORT_NOTE = "Ask for a file with your own data, then download it here.";
export const EXPORT_DONE = "Your file is ready. Tap Download my data.";
export const DELETE_UNDONE = `This cannot be undone after ${DELETE_WAIT_DAYS} days. Your subscription ends.`;

/** The category a link asks for, or the first one when it is missing or unknown. */
export const normalizeCategory = (c: unknown): Category => (typeof c === "string" && ALL.includes(c) ? (c as Category) : "late_meal");

/** The meal as it is stored on a ticket: the screen says "Lunch today · Dal", but "today" would be wrong tomorrow. */
export const mealForTicket = (shown: string): string => shown.replace(" today ·", " ·").slice(0, MEAL_MAX);
