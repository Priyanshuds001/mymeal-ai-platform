import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { onboardingFrom } from "@core/onboarding/context-from-client";
import { stepSpec } from "@core/onboarding/form-spec";
import { loadStep, runStep, type StepNumber } from "@core/onboarding/step-flow";
import type { Values } from "@core/onboarding/values";
import { Button, Loading, Notice, Screen } from "../../../components";
import { FieldView } from "../../../fields";
import { supabase } from "../../../supabase";
import { useLoad } from "../../../useLoad";
import { colors } from "../../../theme";

/** One onboarding step (AC-NAT-07): the same questions, rules and saving as the web, drawn natively. */
export default function OnboardingStep() {
  const { step: raw } = useLocalSearchParams<{ step: string }>();
  const n = Number(raw);
  const step = (Number.isInteger(n) && n >= 1 && n <= 4 ? n : 1) as StepNumber;
  const router = useRouter();

  const { data, error, loading } = useLoad(async () => loadStep(await onboardingFrom(supabase), step));
  const [values, setValues] = useState<Values>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  // an empty text box is always part of a submitted form, as on the web
  useEffect(() => {
    if (!data) return;
    const v: Values = { ...data.values };
    for (const f of stepSpec(step, { offerFlags: data.offerFlags }).fields) {
      if ((f.kind === "text" || f.kind === "number" || f.kind === "textarea") && v[f.name] === undefined) v[f.name] = [""];
    }
    setValues(v);
  }, [data, step]);

  if (!data) {
    return (
      <Screen title={`Step ${step} of 4`}>
        {error ? <Notice kind="error" text={error} /> : null}
        {loading ? <Loading /> : null}
      </Screen>
    );
  }

  const spec = stepSpec(step, { offerFlags: data.offerFlags });
  const set = (name: string, value: string[]) => {
    setValues((v) => ({ ...v, [name]: value }));
    if (errors[name]) setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => k !== name)));
  };

  async function next() {
    setBusy(true);
    setErrors({});
    try {
      // a new context for each press: one context makes one save
      const ctx = await onboardingFrom(supabase);
      const r = await runStep(ctx, step, values);
      if (r.ok) {
        router.replace(r.next === "done" ? "/household" : `/onboarding/${r.next}`);
        return;
      }
      setErrors(r.errors);
    } catch {
      setErrors({ form: "We could not save that. Nothing was changed. Please try again." });
    }
    setBusy(false);
  }

  return (
    <Screen title={spec.title} subtitle={spec.subtitle}>
      <Text accessibilityLabel={`Step ${step} of 4`} style={{ fontSize: 14, color: colors.muted, marginTop: 8 }}>Step {step} of 4</Text>
      <View accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: 4, now: step }} style={{ height: 8, borderRadius: 4, backgroundColor: "#d4d4d4", marginTop: 8 }}>
        <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.brand, width: `${step * 25}%` }} />
      </View>
      {errors.form ? <Notice kind="error" text={errors.form} /> : null}
      {spec.fields.map((f) => (
        <FieldView key={f.name} field={f} values={values} errors={errors} onChange={set} />
      ))}
      <Button label={busy ? "Saving…" : spec.submitLabel} disabled={busy} onPress={() => void next()} />
      {step > 1 ? <Button label="Back" secondary disabled={busy} onPress={() => router.replace(`/onboarding/${step - 1}`)} /> : null}
    </Screen>
  );
}
