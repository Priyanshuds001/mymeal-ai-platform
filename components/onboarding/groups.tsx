import { MEDICINE_HINT } from "@/lib/domain/medicines";
import { ALLERGEN_PICKS } from "@/lib/onboarding/allergens";
import { CONDITION_PICKS } from "@/lib/onboarding/conditions";
import { ChoiceGroup, CheckBox, TextArea, TextField, type FieldProps, type Option } from "./fields";

/** Groups of fields used by more than one screen, so a person is asked the same things as the account holder (AC-ONB-16). */

export const ACTIVITY: Option[] = [
  { value: "sedentary", label: "Mostly sitting", hint: "Desk job, little or no exercise" },
  { value: "light", label: "Lightly active", hint: "On your feet some of the day, or exercise 1 to 2 days a week" },
  { value: "moderate", label: "Moderately active", hint: "Exercise 3 to 5 days a week" },
  { value: "active", label: "Active", hint: "Exercise most days" },
  { value: "very_active", label: "Very active", hint: "Hard exercise every day, or a physical job" },
];

export function AboutFields({ values, errors, youOrThem = "you" }: FieldProps & { youOrThem?: "you" | "them" }) {
  const p = { values, errors };
  return (
    <>
      <ChoiceGroup {...p} name="sex" kind="radio" legend="Sex used for calorie calculation" hint="Used only to work out your calorie needs." options={[{ value: "female", label: "Female" }, { value: "male", label: "Male" }]} />
      {youOrThem === "them" ? (
        <TextField {...p} name="birthDate" label="Date of birth" type="date" hint="For anyone 18 or older, you can give the age instead." />
      ) : null}
      <TextField {...p} name="ageYears" label="Age" unit="years" type="number" inputMode="numeric" />
      <TextField {...p} name="heightCm" label="Height" unit="cm" type="number" inputMode="decimal" />
      <TextField {...p} name="weightKg" label="Weight" unit="kg" type="number" inputMode="decimal" />
      <TextField {...p} name="targetWeightKg" label="Target weight" unit="kg" type="number" inputMode="decimal" optional />
      <ChoiceGroup
        {...p}
        name="goal"
        kind="radio"
        legend={youOrThem === "you" ? "Your goal" : "Their goal"}
        options={[
          { value: "healthy_growth", label: "Healthy growth", hint: "For children and teenagers" },
          { value: "lose", label: "Lose weight", hint: "Steady loss, keep your muscle. Adults only" },
          { value: "maintain", label: "Stay where I am", hint: "Balanced meals for energy" },
          { value: "gain", label: "Build muscle", hint: "More protein and calories. Adults only" },
        ]}
      />
      <ChoiceGroup
        {...p}
        name="pace"
        kind="radio"
        legend="How fast"
        hint="Only needed to lose weight or build muscle. Steady suits most people. The AI checks anything faster with extra care."
        options={[{ value: "gentle", label: "Gentle" }, { value: "steady", label: "Steady" }, { value: "faster", label: "Faster" }]}
      />
    </>
  );
}

export const WEEKDAYS: Option[] = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label, i) => ({ value: String(i), label }));

export function FastingFields({ values, errors, who = "you" }: FieldProps & { who?: "you" | "they" }) {
  const p = { values, errors };
  return (
    <>
      <ChoiceGroup
        {...p}
        name="fastMode"
        kind="radio"
        legend={who === "you" ? "Do you fast" : "Do they fast"}
        hint="Everyone in your household has their own fasting days."
        options={[{ value: "none", label: "Not regularly" }, { value: "weekly", label: "Every week" }, { value: "festival", label: "On festivals" }]}
      />
      <ChoiceGroup {...p} name="fastWeekdays" kind="checkbox" legend="Which day (if every week)" options={WEEKDAYS} />
      <TextField {...p} name="festivals" label="Which festivals (if on festivals)" hint="For example Ekadashi, Navratri. Separate with commas." optional />
      <ChoiceGroup
        {...p}
        name="fastUntil"
        kind="radio"
        legend={who === "you" ? "How long you fast" : "How long they fast"}
        options={[{ value: "all_day", label: "All day" }, { value: "night", label: "A normal meal at night" }]}
      />
      <ChoiceGroup
        {...p}
        name="fastType"
        kind="radio"
        legend={who === "you" ? "What you eat that day" : "What they eat that day"}
        hint="Fasts for children, and for anyone with a medical condition, get extra safety checks first."
        options={[{ value: "upvas_food", label: "Upvas food only" }, { value: "fruits_milk", label: "Fruits and milk only" }]}
      />
      <CheckBox {...p} name="rockSalt" label="Rock salt is used" />
    </>
  );
}

export function FoodFields({ values, errors, offerFlags }: FieldProps & { offerFlags: boolean }) {
  const p = { values, errors };
  return (
    <>
      <ChoiceGroup
        {...p}
        name="diet"
        kind="radio"
        legend="Diet"
        options={[
          { value: "vegetarian", label: "Vegetarian" },
          { value: "vegan", label: "Vegan" },
          { value: "jain", label: "Jain" },
          { value: "eggetarian", label: "Eggetarian" },
          { value: "non_vegetarian", label: "Non-vegetarian" },
          { value: "both", label: "Both veg and non-veg" },
        ]}
      />
      <ChoiceGroup {...p} name="allergyPicks" kind="checkbox" legend="Allergies" hint="Pick what applies, or type your own below. We never include anything you list." options={ALLERGEN_PICKS.map((a) => ({ value: a, label: a }))} />
      <TextField {...p} name="allergyTyped" label="Another allergy" hint="Separate with commas. We may ask you to confirm a typed allergy." optional />
      <CheckBox {...p} name="allergyNone" label="No allergies" />
      <ChoiceGroup
        {...p}
        name="conditionPicks"
        kind="checkbox"
        legend="Medical conditions"
        hint="If you add a condition, the AI checks your plan with extra care."
        options={[
          { value: "None", label: "None" },
          ...CONDITION_PICKS.filter((c) => offerFlags || c !== "Pregnancy").map((c) => ({ value: c, label: c })),
          ...(offerFlags ? [{ value: "Breastfeeding", label: "Breastfeeding" }] : []),
        ]}
      />
      <TextField {...p} name="conditionTyped" label="Another condition" hint="Separate with commas." optional />
      <TextArea {...p} name="medicines" label="Medicines or supplements" hint={MEDICINE_HINT} optional />
    </>
  );
}
