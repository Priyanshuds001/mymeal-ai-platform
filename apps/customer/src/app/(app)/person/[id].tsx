import { useEffect, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { onboardingFrom } from "@core/onboarding/context-from-client";
import { personSpec, withSexNote } from "@core/onboarding/form-spec";
import { loadPerson, partOfErrors, runPerson } from "@core/onboarding/person-flow";
import type { Values } from "@core/onboarding/values";
import { Button, Loading, Notice, Screen } from "../../../components";
import { FieldList } from "../../../fields";
import { recheckOnServer } from "../../../api";
import { supabase } from "../../../supabase";
import { useLoad } from "../../../useLoad";
import { fresh } from "../../../fresh";

/**
 * Add a person, or edit one (AC-NAT-07), in the two steps the design draws: "Add a person, 1 of 2" then "Food and health, 2 of 2".
 * The route id is "new" or the person's id. Everything typed stays while moving between the steps; Save runs the same rules as the web.
 */
function PersonScreen() {
  const { id: raw, from } = useLocalSearchParams<{ id: string; from?: string }>();
  // AC-ONB-46: opened from the last sign-up step, it goes back there, where the person now shows in the list
  const home = from === "onboarding" ? "/onboarding/4" : "/household";
  const memberId = raw && raw !== "new" ? String(raw) : undefined;
  const router = useRouter();

  const { data, error, loading } = useLoad(async () => loadPerson(await onboardingFrom(supabase), memberId));
  const [part, setPart] = useState<1 | 2>(1);
  const [values, setValues] = useState<Values>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  // an empty text box is always part of a submitted form, as on the web
  useEffect(() => {
    if (!data) return;
    const v: Values = { ...data.values };
    for (const f of [...personSpec(1).fields, ...personSpec(2).fields]) {
      if ((f.kind === "text" || f.kind === "number" || f.kind === "textarea") && v[f.name] === undefined) v[f.name] = [""];
    }
    setValues(v);
  }, [data]);

  const back = { href: home, label: from === "onboarding" ? "Tastes and kitchen" : "Household" };
  if (!data) {
    return (
      <Screen title={memberId ? "Edit person" : "Add a person"} back={back} progress={{ step: 1, of: 2 }}>
        {error ? <Notice kind="error" text={error} /> : null}
        {loading ? <Loading /> : null}
      </Screen>
    );
  }

  const spec = personSpec(part);
  const name = (values.name?.[0] ?? "").trim();
  // pregnancy and breastfeeding are not offered for a man (AC-ONB-15)
  const fields = values.sex?.[0] !== "male" ? spec.fields : spec.fields.map((f) =>
    f.name === "conditionPicks" && f.kind === "checkbox" ? { ...f, options: f.options.filter((o) => o.value !== "Pregnancy" && o.value !== "Breastfeeding") } : f);
  const set = (field: string, value: string[]) => {
    setValues((v) => ({ ...v, [field]: value }));
    if (errors[field]) setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => k !== field)));
  };

  async function save() {
    setBusy(true);
    setErrors({});
    try {
      // a new context for each press: one context makes one save
      const r = await runPerson(await onboardingFrom(supabase), memberId, values);
      if (r.ok) {
        void recheckOnServer();
        router.replace(home);
        return;
      }
      setErrors(r.errors);
      setPart(partOfErrors(r.errors));
    } catch {
      setErrors({ form: "We could not save that. Nothing was changed. Please try again." });
    }
    setBusy(false);
  }

  return (
    <Screen
      title={part === 1 && memberId ? "Edit person" : spec.title}
      subtitle={part === 2 && name ? `For ${name}.` : spec.subtitle}
      progress={{ step: part, of: 2 }}
      back={back}
      onBack={part === 2 ? () => setPart(1) : undefined}
    >
      {errors.form ? <Notice kind="error" text={errors.form} /> : null}
      <FieldList fields={withSexNote(fields, values.sex?.[0])} values={values} errors={errors} onChange={set} />
      {/* a refusal can send the person back to page 1 with the field off the screen, so it is said beside the button too */}
      {Object.keys(errors).some((k) => k !== "form") ? <Notice kind="error" text={`Please check: ${[...new Set(Object.entries(errors).filter(([k]) => k !== "form").map(([, t]) => t))].join(". ")}.`} /> : null}
      {part === 1 ? (
        <Button label="Next" onPress={() => setPart(2)} />
      ) : (
        <>
          <Button label={busy ? "Saving…" : spec.submitLabel} disabled={busy} onPress={() => void save()} />
          <Button label="Back" secondary disabled={busy} onPress={() => setPart(1)} />
        </>
      )}
    </Screen>
  );
}

export default fresh(PersonScreen);
