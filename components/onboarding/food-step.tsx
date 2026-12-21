"use client";

import { CheckBox } from "./fields";
import type { FormAction, FormState } from "./form-state";
import { FoodFields } from "./groups";
import { StepForm } from "./step-form";

/**
 * Step 3 of 4: food and health. `offerFlags` is true only where pregnancy and breastfeeding make sense for this person (AC-ONB-15);
 * the server decides it from the saved sex and age, never from the form.
 */
export function FoodStep({ action, initial, offerFlags }: { action: FormAction; initial: FormState; offerFlags: boolean }) {
  return (
    <StepForm step={3} title="Food and health" subtitle="Pick what applies, or type your own." action={action} initial={initial}>
      {({ values, errors }) => (
        <>
          <FoodFields values={values} errors={errors} offerFlags={offerFlags} />
          <CheckBox
            name="consent"
            label="Use my health data to plan meals"
            hint="You can export or delete it any time. Unticking this stops planning until you tick it again."
            values={values}
            errors={errors}
          />
        </>
      )}
    </StepForm>
  );
}
