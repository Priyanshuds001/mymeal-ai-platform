import { isoFromTyped } from "./dates";
import { validateFasting } from "./fasting";
import type { Activity, Diet, FastingType, Sex } from "../domain/types";
import type { MealSlot, OilLevel, Spice } from "../ai/types";
import { classifyAllergy } from "./allergens";
import { classifyCondition } from "./conditions";
import type { HouseholdAnswers, FastingRule, MemberAnswers, OnboardingGoal, Pace, Relation, VisitWindow, ExerciseTime, WorkType } from "./types";

/**
 * Turns what a customer submitted on a screen into the answers the rules check (spec 004, part 2).
 * Nothing here decides whether an answer is acceptable: the rules in `steps.ts` and `shape.ts` do that.
 * Unknown choices are dropped, empty fields are left out, and text that is not a number stays NaN so it is refused, not zeroed.
 */

/** The part of `FormData` these functions use, so tests and screens can pass anything shaped like it. */
export interface FormLike {
  get(name: string): FormDataEntryValue | null;
  getAll(name: string): FormDataEntryValue[];
  has(name: string): boolean;
}

const SEXES: Sex[] = ["female", "male", "other", "undisclosed"];
const WORK: WorkType[] = ["desk", "on_feet", "shift", "home", "not_working"];
const EXERCISE: ExerciseTime[] = ["none", "morning", "afternoon", "evening"];
const GOALS: OnboardingGoal[] = ["lose", "maintain", "gain", "healthy_growth"];
const PACES: Pace[] = ["gentle", "steady", "faster"];
const ACTIVITIES: Activity[] = ["sedentary", "light", "moderate", "active", "very_active"];
const MEALS: MealSlot[] = ["breakfast", "lunch", "snack", "dinner"];
const WINDOWS: VisitWindow[] = ["morning", "afternoon", "evening", "any"];
const DIETS: Diet[] = ["vegetarian", "vegan", "jain", "eggetarian", "non_vegetarian"];
const SPICES: Spice[] = ["mild", "medium", "hot"];
const FAST_TYPES: FastingType[] = ["upvas_food", "fruits_milk"];
const RELATIONS: Relation[] = ["spouse", "child", "parent", "other"];

const text = (f: FormLike, k: string): string => {
  const v = f.get(k);
  return typeof v === "string" ? v.trim() : "";
};
const num = (f: FormLike, k: string): number | undefined => {
  const s = text(f, k);
  return s === "" ? undefined : Number(s);
};
const list = (f: FormLike, k: string): string[] => f.getAll(k).filter((v): v is string => typeof v === "string" && v.trim() !== "").map((v) => v.trim());
const oneOf = <T extends string>(allowed: readonly T[], v: string): T | undefined => (allowed as readonly string[]).includes(v) ? (v as T) : undefined;
const checked = (f: FormLike, k: string): boolean => text(f, k) !== "";
const unique = <T>(xs: T[]): T[] => [...new Set(xs)];
/** A typed list: commas or new lines, blanks dropped, repeats dropped. */
const split = (s: string): string[] => unique(s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean));
const defined = <T extends object>(o: T): Partial<T> => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;

/** Step 1, about you (design screen 21). */
export function parseAbout(f: FormLike): Partial<MemberAnswers> {
  return defined({
    sex: oneOf(SEXES, text(f, "sex")),
    ageYears: num(f, "ageYears"),
    heightCm: num(f, "heightCm"),
    weightKg: num(f, "weightKg"),
    targetWeightKg: num(f, "targetWeightKg"),
    goal: oneOf(GOALS, text(f, "goal")),
    pace: oneOf(PACES, text(f, "pace")),
  });
}

export function parseFasting(f: FormLike): FastingRule[] {
  const mode = text(f, "fastMode");
  const type = oneOf(FAST_TYPES, text(f, "fastType")) ?? "upvas_food";
  const salt = checked(f, "rockSalt") ? { rockSalt: true } : {};
  const night = text(f, "fastUntil") === "night" ? { atNight: true } : {};
  if (mode === "date") {
    const real = (d: string) => validateFasting({ kind: "date", onDate: d, type }).ok;
    return unique(list(f, "fastDates")).filter(real).map((onDate) => ({ kind: "date" as const, onDate, type, ...salt, ...night }));
  }
  if (mode === "weekly") {
    const days = unique(list(f, "fastWeekdays").map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6));
    return days.map((weekday) => ({ kind: "weekday" as const, weekday, type, ...salt, ...night }));
  }
  if (mode === "festival") {
    return split(text(f, "festivals")).map((festival) => ({ kind: "festival" as const, festival, type, ...salt, ...night }));
  }
  return [];
}

/** Step 2, your day (design screen 22). Activity and fasting belong to the person; meals and visits to the household. */
export function parseDay(f: FormLike): { member: Partial<MemberAnswers>; household: Pick<HouseholdAnswers, "mealsWanted" | "visitWindows"> } {
  return {
    member: defined({ activity: oneOf(ACTIVITIES, text(f, "activity")), fasting: parseFasting(f), workType: oneOf(WORK, text(f, "workType")), exerciseTime: oneOf(EXERCISE, text(f, "exerciseTime")) }),
    household: {
      mealsWanted: unique(list(f, "mealsWanted").map((m) => oneOf(MEALS, m)).filter((m): m is MealSlot => m !== undefined)),
      visitWindows: unique(list(f, "visitWindows").map((w) => oneOf(WINDOWS, w)).filter((w): w is VisitWindow => w !== undefined)),
    },
  };
}

/** Step 3, food and health (design screen 23). `consent` is the tick on "Use my health data to plan meals". */
export function parseFood(f: FormLike): { member: Partial<MemberAnswers>; consent: boolean } {
  const rawDiet = text(f, "diet");
  const diet = rawDiet === "both" ? "non_vegetarian" : oneOf(DIETS, rawDiet);

  const allergyInputs = [...list(f, "allergyPicks"), ...split(text(f, "allergyTyped"))];
  const allergies: { allergen: string; severity: "moderate" }[] = [];
  const typedAllergies: string[] = [];
  for (const a of allergyInputs) {
    const c = classifyAllergy(a);
    if (!c) continue;
    if (c.typed) typedAllergies.push(c.text);
    else if (!allergies.some((x) => x.allergen === c.allergen)) allergies.push({ allergen: c.allergen, severity: "moderate" });
  }
  const allergiesDeclared = checked(f, "allergyNone") || allergyInputs.length > 0;

  const picks = list(f, "conditionPicks");
  const noneChosen = picks.some((p) => p.toLowerCase() === "none");
  const conditionInputs = [...picks.filter((p) => p.toLowerCase() !== "none"), ...split(text(f, "conditionTyped"))];
  const conditions: string[] = [];
  const typedConditions: string[] = [];
  let pregnant = false;
  let breastfeeding = false;
  for (const c of conditionInputs) {
    const k = classifyCondition(c);
    if (!k) continue;
    if (k.kind === "flag") {
      if (k.flag === "pregnant") pregnant = true;
      else breastfeeding = true;
    } else if (k.typed) typedConditions.push(k.text);
    else if (!conditions.includes(k.condition)) conditions.push(k.condition);
  }
  const conditionsDeclared = noneChosen || conditionInputs.length > 0;

  const member: Partial<MemberAnswers> = defined({
    diet,
    allergiesDeclared,
    allergies: allergiesDeclared ? allergies : undefined,
    typedAllergies: typedAllergies.length || f.has("allergyTyped") ? typedAllergies : undefined,
    conditionsDeclared,
    conditions: conditionsDeclared ? conditions : undefined,
    typedConditions: typedConditions.length || f.has("conditionTyped") ? typedConditions : undefined,
    pregnant: conditionsDeclared ? pregnant : undefined,
    breastfeeding: conditionsDeclared ? breastfeeding : undefined,
    medicines: split(text(f, "medicines")),
  });
  return { member, consent: checked(f, "consent") };
}

/** Step 4, tastes and kitchen (design screen 24). An empty budget means no limit. */
export function parseTastes(f: FormLike): Pick<HouseholdAnswers, "cuisines"> & Partial<Pick<HouseholdAnswers, "dislikes" | "spice" | "oil" | "weeklyBudgetInr" | "equipment">> {
  const oilRaw = text(f, "oil");
  const oil: OilLevel | undefined = oilRaw === "low" ? "low" : oilRaw === "normal" || oilRaw === "regular" ? "regular" : undefined;
  return {
    cuisines: unique(list(f, "cuisines")),
    ...defined({
      dislikes: f.has("dislikes") ? split(text(f, "dislikes")) : undefined,
      spice: oneOf(SPICES, text(f, "spice")),
      oil,
      weeklyBudgetInr: f.has("weeklyBudgetInr") ? num(f, "weeklyBudgetInr") ?? null : undefined,
      equipment: f.has("equipment") ? unique(list(f, "equipment")) : undefined,
    }),
  };
}

/** Add a person (design screens 34 and 35): the same details as the account holder, plus a name and a relation. */
export function parsePerson(f: FormLike): { name: string; relation?: Relation; member: Partial<MemberAnswers>; consent: boolean } {
  const member: Partial<MemberAnswers> = { ...parseAbout(f), ...defined({ activity: oneOf(ACTIVITIES, text(f, "activity")) }) };
  // the date of birth wins over a typed age, which would stop being true at the next birthday (AC-ONB-38)
  const born = text(f, "birthDate");
  if (born) {
    member.birthDate = isoFromTyped(born);
    delete member.ageYears;
  }
  let consent = false;
  if (f.has("diet") || f.has("allergyNone") || f.has("allergyPicks") || f.has("conditionPicks")) {
    const food = parseFood(f);
    Object.assign(member, food.member);
    consent = food.consent;
  }
  if (f.has("fastMode")) member.fasting = parseFasting(f);
  if (checked(f, "packedLunch")) member.packedLunch = true;
  else if (f.has("diet")) member.packedLunch = false;
  // the dislikes box is always sent with the tastes part, so its presence tells an emptied list from a form without these questions
  if (f.has("dislikes")) {
    member.cuisines = unique(list(f, "cuisines"));
    member.dislikes = split(text(f, "dislikes"));
    member.mealsAtHome = unique(list(f, "mealsAtHome").map((m) => oneOf(MEALS, m)).filter((m): m is MealSlot => m !== undefined));
  }
  const spice = oneOf(SPICES, text(f, "spice"));
  if (spice) member.spice = spice;
  return { name: text(f, "name"), relation: oneOf(RELATIONS, text(f, "relation")), member, consent };
}
