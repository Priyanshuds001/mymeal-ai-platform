"use client";

import { ChoiceGroup, TextField } from "./fields";
import type { FormAction, FormState } from "./form-state";
import { StepForm } from "./step-form";

const CUISINES = ["North Indian", "South Indian", "Gujarati", "Maharashtrian", "Bengali", "Punjabi", "Continental", "Chinese"];
const EQUIPMENT = ["Gas stove", "Pressure cooker", "Mixer", "Microwave", "Oven", "Air fryer"];

/** Step 4 of 4: tastes and kitchen. */
export function TastesStep({ action, initial }: { action: FormAction; initial: FormState }) {
  return (
    <StepForm step={4} title="Tastes and kitchen" subtitle="So meals feel like home." action={action} initial={initial} submitLabel="Done">
      {({ values, errors }) => {
        const p = { values, errors };
        return (
          <>
            <ChoiceGroup {...p} name="cuisines" kind="checkbox" legend="Cuisines you like" options={CUISINES.map((c) => ({ value: c, label: c }))} />
            <TextField {...p} name="dislikes" label="Foods you dislike" hint="Separate with commas." optional />
            <ChoiceGroup {...p} name="spice" kind="radio" legend="Spice level" options={[{ value: "mild", label: "Mild" }, { value: "medium", label: "Medium" }, { value: "hot", label: "Hot" }]} />
            <ChoiceGroup {...p} name="oil" kind="radio" legend="Oil" options={[{ value: "low", label: "Low" }, { value: "normal", label: "Normal" }]} />
            <TextField {...p} name="weeklyBudgetInr" label="Weekly grocery budget" unit="₹" type="number" inputMode="numeric" hint="Leave empty for no limit." optional />
            <ChoiceGroup {...p} name="equipment" kind="checkbox" legend="Your kitchen" options={EQUIPMENT.map((c) => ({ value: c, label: c }))} />
          </>
        );
      }}
    </StepForm>
  );
}
