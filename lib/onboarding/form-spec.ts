import { MEDICINE_HINT } from "../domain/medicines";
import { ALLERGEN_PICKS } from "./allergens";
import { CONDITION_PICKS } from "./conditions";

/**
 * What each onboarding step asks, as data (spec 012): the native screens draw these fields. The names are the names `form.ts` reads
 * (`sex`, `ageYears`, `allergyPicks` and so on), and `form-spec.test.ts` proves every option offered is one the parsers accept.
 */
export interface Option {
  value: string;
  label: string;
  hint?: string;
}

export interface ChoiceField {
  kind: "radio" | "checkbox";
  name: string;
  legend: string;
  hint?: string;
  options: Option[];
  optional?: boolean;
}
export interface TextFieldSpec {
  kind: "text" | "number" | "textarea";
  name: string;
  label: string;
  hint?: string;
  unit?: string;
  optional?: boolean;
}
export interface CheckField {
  kind: "check";
  name: string;
  label: string;
  hint?: string;
}
export type Field = ChoiceField | TextFieldSpec | CheckField;

export interface StepSpec {
  step: 1 | 2 | 3 | 4;
  title: string;
  subtitle: string;
  submitLabel: string;
  fields: Field[];
}

const opts = (xs: readonly string[]): Option[] => xs.map((value) => ({ value, label: value }));

export const ACTIVITY: Option[] = [
  { value: "sedentary", label: "Mostly sitting", hint: "Desk job, little or no exercise" },
  { value: "light", label: "Lightly active", hint: "On your feet some of the day, or exercise 1 to 2 days a week" },
  { value: "moderate", label: "Moderately active", hint: "Exercise 3 to 5 days a week" },
  { value: "active", label: "Active", hint: "Exercise most days" },
  { value: "very_active", label: "Very active", hint: "Hard exercise every day, or a physical job" },
];

const WEEKDAYS: Option[] = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label, i) => ({ value: String(i), label }));
export const CUISINES = ["North Indian", "South Indian", "Gujarati", "Maharashtrian", "Bengali", "Punjabi", "Continental", "Chinese"];
/** AC-ONB-44: someone who does not know yet. It stands alone, and the planner reads it as "any cuisine". */
export const NOT_SURE = "Not sure";
const EQUIPMENT = ["Gas stove", "Pressure cooker", "Mixer", "Microwave", "Oven", "Air fryer"];

const about: Field[] = [
  { kind: "radio", name: "sex", legend: "Sex used for calorie calculation", hint: "Used only to work out your calorie needs.", options: [{ value: "female", label: "Female" }, { value: "male", label: "Male" }, { value: "other", label: "Other" }, { value: "undisclosed", label: "Prefer not to say" }] },
  { kind: "number", name: "ageYears", label: "Age", unit: "years" },
  { kind: "number", name: "heightCm", label: "Height", unit: "cm" },
  { kind: "number", name: "weightKg", label: "Weight", unit: "kg" },
  { kind: "number", name: "targetWeightKg", label: "Target weight", unit: "kg", optional: true },
  {
    kind: "radio",
    name: "goal",
    legend: "Your goal",
    options: [
      { value: "healthy_growth", label: "Healthy growth", hint: "For children and teenagers" },
      { value: "lose", label: "Lose weight", hint: "Steady loss, keep your muscle. Adults only" },
      { value: "maintain", label: "Stay where I am", hint: "Balanced meals for energy" },
      { value: "gain", label: "Build muscle", hint: "More protein and calories. Adults only" },
    ],
  },
  {
    kind: "radio",
    name: "pace",
    legend: "How fast",
    hint: "Only needed to lose weight or build muscle. Steady suits most people. We check anything faster with extra care.",
    options: [{ value: "gentle", label: "Gentle" }, { value: "steady", label: "Steady" }, { value: "faster", label: "Faster" }],
  },
  { kind: "check", name: "consent", label: "Use my health data to plan meals", hint: "Needed before we can save these details. You can export or delete it any time." },
];

const day: Field[] = [
  { kind: "radio", name: "activity", legend: "How active are you", options: ACTIVITY },
  { kind: "radio", name: "workType", legend: "Your work", options: [{ value: "desk", label: "Desk job" }, { value: "on_feet", label: "On my feet" }, { value: "shift", label: "Shift work" }, { value: "home", label: "Work from home" }, { value: "not_working", label: "Not working" }] },
  { kind: "radio", name: "exerciseTime", legend: "When do you exercise", options: [{ value: "none", label: "I do not" }, { value: "morning", label: "Morning" }, { value: "afternoon", label: "Afternoon" }, { value: "evening", label: "Evening" }] },
  {
    kind: "radio",
    name: "fastMode",
    legend: "Do you fast",
    hint: "Everyone in your household has their own fasting days.",
    options: [{ value: "none", label: "Not regularly" }, { value: "weekly", label: "Every week" }, { value: "festival", label: "On festivals" }],
  },
  { kind: "checkbox", name: "fastWeekdays", legend: "Which day", options: WEEKDAYS },
  { kind: "text", name: "festivals", label: "Which festivals", hint: "For example Ekadashi, Navratri. Separate with commas." },
  {
    kind: "radio",
    name: "fastUntil",
    legend: "How long you fast",
    options: [{ value: "all_day", label: "All day" }, { value: "night", label: "A normal meal at night" }],
  },
  {
    kind: "radio",
    name: "fastType",
    legend: "What you eat that day",
    hint: "Fasts for children, and for anyone with a medical condition, get extra safety checks first.",
    options: [{ value: "upvas_food", label: "Upvas food only" }, { value: "fruits_milk", label: "Fruits and milk only" }],
  },
  { kind: "check", name: "rockSalt", label: "Rock salt is used" },
  { kind: "checkbox", name: "mealsWanted", legend: "Meals you want", options: [{ value: "breakfast", label: "Breakfast" }, { value: "lunch", label: "Lunch" }, { value: "snack", label: "Snack" }, { value: "dinner", label: "Dinner" }] },
  { kind: "checkbox", name: "visitWindows", legend: "When can a cook visit", hint: "Our team picks the exact time.", options: [{ value: "morning", label: "Morning" }, { value: "afternoon", label: "Afternoon" }, { value: "evening", label: "Evening" }, { value: "any", label: "Any time" }] },
];

function food(offerFlags: boolean): Field[] {
  return [
    {
      kind: "radio",
      name: "diet",
      legend: "Diet",
      options: [
        { value: "vegetarian", label: "Vegetarian" },
        { value: "vegan", label: "Vegan" },
        { value: "jain", label: "Jain" },
        { value: "eggetarian", label: "Eggetarian" },
        { value: "non_vegetarian", label: "Non-vegetarian" },
        { value: "both", label: "Both veg and non-veg" },
      ],
    },
    { kind: "checkbox", name: "allergyPicks", legend: "Allergies", hint: "Pick what applies, or type your own below. We never include anything you list.", options: opts(ALLERGEN_PICKS) },
    { kind: "text", name: "allergyTyped", label: "Another allergy", hint: "Separate with commas. We may ask you to confirm a typed allergy.", optional: true },
    { kind: "check", name: "allergyNone", label: "No allergies" },
    {
      kind: "checkbox",
      name: "conditionPicks",
      legend: "Medical conditions",
      hint: "If you add a condition, we check your plan with extra care.",
      options: [
        { value: "None", label: "None" },
        ...opts(CONDITION_PICKS.filter((c) => offerFlags || c !== "Pregnancy")),
        ...(offerFlags ? [{ value: "Breastfeeding", label: "Breastfeeding" }] : []),
      ],
    },
    { kind: "text", name: "conditionTyped", label: "Another condition", hint: "Separate with commas.", optional: true },
    { kind: "textarea", name: "medicines", label: "Medicines or supplements", hint: MEDICINE_HINT, optional: true },
    { kind: "check", name: "consent", label: "Use my health data to plan meals", hint: "You can export or delete it any time. Unticking this stops planning until you tick it again." },
  ];
}

const tastes: Field[] = [
  { kind: "checkbox", name: "cuisines", legend: "Cuisines you like", options: opts([...CUISINES, NOT_SURE]) },
  { kind: "text", name: "dislikes", label: "Foods you dislike", hint: "Separate with commas.", optional: true },
  { kind: "radio", name: "spice", legend: "Spice level", options: [{ value: "mild", label: "Mild" }, { value: "medium", label: "Medium" }, { value: "hot", label: "Hot" }] },
  { kind: "radio", name: "oil", legend: "Oil", options: [{ value: "low", label: "Low" }, { value: "normal", label: "Normal" }] },
  { kind: "number", name: "weeklyBudgetInr", label: "Weekly grocery budget", unit: "₹", hint: "Leave empty for no limit.", optional: true },
  { kind: "checkbox", name: "equipment", legend: "Your kitchen", options: opts(EQUIPMENT) },
];

/** `offerFlags` is true only where pregnancy and breastfeeding make sense for this person (AC-ONB-15); the saved sex and age decide it. */
export function stepSpec(step: 1 | 2 | 3 | 4, { offerFlags }: { offerFlags: boolean }): StepSpec {
  switch (step) {
    case 1:
      return { step, title: "Tell us about you", subtitle: "We use this to work out your daily targets.", submitLabel: "Next", fields: about };
    case 2:
      return { step, title: "Your day", subtitle: "So meals fit how you live.", submitLabel: "Next", fields: day };
    case 3:
      return { step, title: "Food and health", subtitle: "Pick what applies, or type your own.", submitLabel: "Next", fields: food(offerFlags) };
    default:
      return { step: 4, title: "Tastes and kitchen", subtitle: "So meals feel like home.", submitLabel: "Done", fields: tastes };
  }
}

/**
 * Add or edit a person, in the two steps the design draws (boards "Add a person, 1 of 2" and "2 of 2"): who they are and their body
 * measurements first, then food, health and fasting. The names are the ones `parsePerson` reads. The household-wide questions (meals
 * at home, visit windows, cuisines, spice, budget) stay on the account holder's own steps, because they belong to the household.
 */
export interface PersonSpec {
  part: 1 | 2;
  title: string;
  subtitle: string;
  submitLabel: string;
  fields: Field[];
}

const RELATIONS: Option[] = [
  { value: "spouse", label: "Partner" },
  { value: "child", label: "Child" },
  { value: "parent", label: "Parent" },
  { value: "other", label: "Other" },
];

// AC-ONB-38: the web asks the same in `AboutFields`, with a date picker
const BIRTH_DATE: Field = { kind: "text", name: "birthDate", label: "Date of birth", hint: "Their age is worked out from it. For anyone 18 or older whose date you do not know, type the age instead." };

const pick = (fields: Field[], ...names: string[]) => names.map((n) => fields.find((f) => f.name === n)!);
const without = (fields: Field[], ...names: string[]) => fields.filter((f) => !names.includes(f.name));
const them = (f: Field): Field => {
  // board 34: the legend is plain "Goal" and "Stay where I am" reads "Stay where they are"; the sex question has no calorie hint
  if (f.name === "goal" && "legend" in f && "options" in f) return { ...f, legend: "Goal", options: f.options.map((o) => (o.value === "maintain" ? { ...o, label: "Stay where they are" } : o)) };
  if (f.name === "sex" && "legend" in f) // board 34 draws three choices for another person
  return { ...f, legend: "Sex", hint: undefined, options: (f as ChoiceField).options.filter((o) => o.value !== "undisclosed") };
  if (f.name === "fastMode" && "legend" in f) return { ...f, legend: "Do they fast" };
  if (f.name === "fastUntil" && "legend" in f) return { ...f, legend: "How long they fast" };
  if (f.name === "fastType" && "legend" in f) return { ...f, legend: "What they eat that day" };
  return f;
};

export function personSpec(part: 1 | 2): PersonSpec {
  if (part === 1) {
    return {
      part,
      title: "Add a person",
      subtitle: "The same details we ask for you, so their meals suit them.",
      submitLabel: "Next",
      fields: [
        { kind: "text", name: "name", label: "Name" },
        { kind: "radio", name: "relation", legend: "Who is this", options: RELATIONS },
        ...without(about, "consent").flatMap((f) => (f.name === "ageYears" ? [BIRTH_DATE, f] : [them(f)])),
        ...pick(day, "activity"),
      ],
    };
  }
  return {
    part,
    title: "Food and health",
    subtitle: "Pick what applies, or type your own. Plans for children get extra safety checks.",
    submitLabel: "Save person",
    fields: [
      ...without(food(true), "consent"),
      { kind: "checkbox", name: "cuisines", legend: "Cuisines they like", options: opts([...CUISINES, NOT_SURE]) },
      { kind: "text", name: "dislikes", label: "Foods they dislike", hint: "Separate with commas.", optional: true },
      { kind: "radio", name: "spice", legend: "Spice", options: [{ value: "mild", label: "Mild" }, { value: "medium", label: "Medium" }, { value: "hot", label: "Hot" }] },
      { kind: "checkbox", name: "mealsAtHome", legend: "Meals eaten at home", options: [{ value: "breakfast", label: "Breakfast" }, { value: "lunch", label: "Lunch" }, { value: "snack", label: "Snack" }, { value: "dinner", label: "Dinner" }] },
      { kind: "check", name: "packedLunch", label: "Packed lunch on school or work days", hint: "We plan a tiffin for them." },
      ...pick(day, "fastMode", "fastWeekdays", "festivals", "fastUntil", "fastType", "rockSalt").map(them),
      { kind: "check", name: "consent", label: "Use their health data to plan meals", hint: "You are agreeing for this person. You can export or delete their data any time." },
    ],
  };
}

/** AC-ONB-45: the fasting questions are asked only of someone who fasts, and only the ones that fit how they fast. */
export function shownFields(fields: Field[], values: Record<string, string[]>): Field[] {
  const mode = values.fastMode?.[0] ?? "none";
  const fasts = mode === "weekly" || mode === "festival" || mode === "date";
  const show: Record<string, boolean> = { fastWeekdays: mode === "weekly", festivals: mode === "festival", fastUntil: fasts, fastType: fasts, rockSalt: fasts };
  return fields.filter((f) => show[f.name] ?? true);
}

/** A tap on a choice in a pick-many question. "Not sure" clears the others, and any other choice clears it. */
export function togglePick(picked: string[], value: string): string[] {
  if (picked.includes(value)) return picked.filter((x) => x !== value);
  return value === NOT_SURE ? [value] : [...picked.filter((x) => x !== NOT_SURE), value];
}

/** Adds how calories are worked out under the sex choices once it matters (AC-GAP-03). */
export function withSexNote(fields: Field[], picked: string | undefined): Field[] {
  if (picked !== "other" && picked !== "undisclosed") return fields;
  return fields.map((f) =>
    f.name === "sex" && f.kind === "radio" ? { ...f, hint: [f.hint, "We use the average of the female and male calorie formulas."].filter(Boolean).join(" ") } : f);
}
