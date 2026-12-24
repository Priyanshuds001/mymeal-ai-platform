import { writtenAllergies } from "../onboarding/allergens";
import { buildHouseholdView } from "../onboarding/household-view";
import { ageOf } from "../onboarding/member";
import type { HouseholdAnswers } from "../onboarding/types";
import { ACTIVITY, CONDITION, DIET, GOAL, list, own, title, words, sexLabel } from "./profile";
import { nextFastDate } from "./fasting";

/** One person's page, as the design's "Person profile" board draws it (AC-NAT-07). Every row is already in plain words. */
export interface PersonProfile {
  id: string;
  name: string;
  /** "Partner · 37 · lives in this household" */
  subtitle: string;
  /** "Plan has extra checks" when a dietitian will look at this person's plan; null otherwise. */
  checkNote: string | null;
  canRemove: boolean;
  /** AC-ONB-39: a child with only a typed age; the screen asks for the date. */
  needsBirthDate: boolean;
  body: { label: string; value: string }[];
  food: { label: string; value: string }[];
  /** True when a health answer is shown (the screen then adds "The AI checks this plan again before it is confirmed."). */
  showsHealth: boolean;
  /** True for a child under 2 (AC-AI-30): there is no plan, so the screen must not say one will be checked. */
  noPlan: boolean;
  tastes: { label: string; value: string }[];
  meals: { label: string; value: string }[];
  /** Null when the person has no fasting rule. */
  fasting: { days: string; eats: string; rockSalt: string; next: string | null } | null;
}

const NOT_SET = "Not set";
const RELATION: Record<string, string> = { self: "You", spouse: "Partner", child: "Child", parent: "Parent", other: "Other" };
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const SLOTS = ["breakfast", "lunch", "snack", "dinner"] as const;
const DAY = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });

/**
 * The person's own answers, never guessed: a missing answer reads "Not set". Without consent no health detail is shown (spec 004, AC-ONB-10).
 * Returns null when the person is not in the household.
 */
export function buildPersonProfile(h: HouseholdAnswers, memberId: string, today: string): PersonProfile | null {
  const m = h.members.find((x) => x.id === memberId);
  if (!m) return null;
  const age = ageOf(m, today);
  const shown = m.consentGiven === true;
  const row = buildHouseholdView(h, today).rows.find((r) => r.id === memberId);

  const written = writtenAllergies(m, m.isAccountHolder ? h.dislikes : []);
  const allergies = shown ? [...(m.allergies ?? []).map((a) => (a.severity === "severe" ? `${words(a.allergen)} (severe)` : words(a.allergen))), ...(m.blocked ?? []).map((b) => b.words), ...(m.typedAllergies ?? []), ...written.allergens.map(words), ...written.unknown] : [];
  const conditions = shown ? [...(m.conditions ?? []).map((c) => own(CONDITION, c)), ...(m.typedConditions ?? [])] : [];
  const target = row?.targets ? `${row.targets.kcal.toLocaleString("en-IN")} kcal · ${row.targets.proteinG} g protein` : row?.targetsNote ?? NOT_SET;

  const food = [
    { label: "Diet", value: shown && m.diet ? own(DIET, m.diet) : NOT_SET },
    { label: "Allergies", value: list(allergies, "None") },
    { label: "Conditions", value: list(conditions, "None") },
    ...(shown && (m.medicines?.length ?? 0) > 0 ? [{ label: "Medicines", value: m.medicines!.join(", ") }] : []),
  ];

  const rules = shown ? (m.fasting ?? []) : [];
  const weekly = rules.filter((r): r is Extract<typeof r, { kind: "weekday" }> => r.kind === "weekday");
  const first = rules[0];
  const fasting = first
    ? {
        days: weekly.length ? `Every ${weekly.map((r) => DAYS[r.weekday] ?? "day").join(", ")}` : first.kind === "date" ? first.onDate : first.kind === "festival" ? first.festival : "Not regularly",
        eats: first.type === "upvas_food" ? "Upvas food only" : "Fruits and milk only",
        rockSalt: first.rockSalt ? "Yes" : "No",
        next: weekly.length ? ((d) => (d ? DAY.format(new Date(`${d}T00:00:00Z`)).replace(",", "") : null))(nextFastDate(today, weekly.map((r) => r.weekday))) : null,
      }
    : null;

  return {
    id: m.id,
    name: m.name,
    subtitle: [Object.hasOwn(RELATION, m.relation) ? RELATION[m.relation] : words(m.relation), age === null ? null : String(age), "lives in this household"].filter(Boolean).join(" · "),
    checkNote: row?.dietitianCheck ? "Plan has extra checks" : null,
    canRemove: row?.canRemove ?? false,
    needsBirthDate: row?.needsBirthDate ?? false,
    body: [
      { label: "Sex", value: sexLabel(m.sex) },
      { label: "Height", value: m.heightCm ? `${m.heightCm} cm` : NOT_SET },
      { label: "Weight", value: m.weightKg ? `${m.weightKg} kg` : NOT_SET },
      { label: "Target weight", value: m.targetWeightKg ? `${m.targetWeightKg} kg` : NOT_SET },
      { label: "Activity", value: m.activity ? own(ACTIVITY, m.activity) : NOT_SET },
      { label: "Goal", value: m.goal ? own(GOAL, m.goal) : NOT_SET },
      { label: "Daily target", value: target },
    ],
    food,
    noPlan: row?.status === "no_plan",
    showsHealth: shown && (conditions.length > 0 || (m.medicines?.length ?? 0) > 0),
    tastes: [
      { label: "Cuisines", value: list((m.cuisines ?? h.cuisines).map(title)) },
      { label: "Dislikes", value: list(m.dislikes ?? h.dislikes) },
      { label: "Spice and oil", value: (m.spice ?? h.spice) && h.oil ? `${words((m.spice ?? h.spice)!)} · ${h.oil} oil` : NOT_SET },
    ],
    meals: SLOTS.map((s) => ({
      label: words(s),
      value: row?.status === "no_plan" || !(m.mealsAtHome ?? h.mealsWanted).includes(s) ? "No" : s === "lunch" && m.packedLunch ? "Packed tiffin on weekdays" : "Yes",
    })),
    fasting,
  };
}
