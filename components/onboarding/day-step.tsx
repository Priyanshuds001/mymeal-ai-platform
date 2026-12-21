"use client";

import { ChoiceGroup } from "./fields";
import type { FormAction, FormState } from "./form-state";
import { ACTIVITY, FastingFields } from "./groups";
import { StepForm } from "./step-form";

/** Step 2 of 4: your day. */
export function DayStep({ action, initial }: { action: FormAction; initial: FormState }) {
  return (
    <StepForm step={2} title="Your day" subtitle="So meals fit how you live." action={action} initial={initial}>
      {({ values, errors }) => {
        const p = { values, errors };
        return (
          <>
            <ChoiceGroup {...p} name="activity" kind="radio" legend="How active are you" options={ACTIVITY} />
            <FastingFields {...p} />
            <ChoiceGroup
              {...p}
              name="mealsWanted"
              kind="checkbox"
              legend="Meals you want"
              options={[{ value: "breakfast", label: "Breakfast" }, { value: "lunch", label: "Lunch" }, { value: "snack", label: "Snack" }, { value: "dinner", label: "Dinner" }]}
            />
            <ChoiceGroup
              {...p}
              name="visitWindows"
              kind="checkbox"
              legend="When can a cook visit"
              hint="Our team picks the exact time."
              options={[{ value: "morning", label: "Morning" }, { value: "afternoon", label: "Afternoon" }, { value: "evening", label: "Evening" }, { value: "any", label: "Any time" }]}
            />
          </>
        );
      }}
    </StepForm>
  );
}
