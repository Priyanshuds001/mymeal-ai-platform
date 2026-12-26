import { useEffect, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Pressable, Switch, View } from "react-native";
import { AI_CONSENT_TEXT, AI_CONSENT_TITLE, AI_CONSENT_VERSION } from "@core/ai/model/consent";
import { makePlanWords } from "@core/plan-review/error-words";
import { buildHouseholdView, type MemberRow } from "@core/onboarding/household-view";
import { onboardingFrom } from "@core/onboarding/context-from-client";
import { stepSpec, withSexNote } from "@core/onboarding/form-spec";
import { loadStep, runStep, type StepNumber } from "@core/onboarding/step-flow";
import type { Values } from "@core/onboarding/values";
import { Button, Loading, Notice, Screen } from "../../../components";
import { FieldList } from "../../../fields";
import { recheckOnServer } from "../../../api";
import { setAiPlanning } from "../../../support-data";
import { supabase } from "../../../supabase";
import { useLoad } from "../../../useLoad";
import { colors, ui } from "../../../theme";
import { Text } from "../../../ui";
import { fresh } from "../../../fresh";

async function loadPeople() {
  const ctx = await onboardingFrom(supabase);
  const h = await ctx.submit.answers(ctx.householdId);
  return h ? buildHouseholdView(h, ctx.today()).rows : [];
}

async function aiOffer() {
  const ctx = await onboardingFrom(supabase);
  const r = await supabase.rpc("model_access", { p_household: ctx.householdId, p_version: AI_CONSENT_VERSION });
  return (r.data as { on?: boolean } | null)?.on ? { householdId: ctx.householdId } : null;
}

/** Step 4's "Who are we planning for": each person, whether their details are in, and Add a person (board 24). */
function PlanningFor({ rows, busy, onOpen }: { rows: MemberRow[]; busy: boolean; onOpen: (path: string) => void }) {
  return (
    <View style={{ marginTop: 18 }}>
      <Text accessibilityRole="header" style={ui.caps}>Who are we planning for</Text>
      <View style={{ backgroundColor: colors.card, borderRadius: 24, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14 }}>
        {rows.map((r, i) => {
          const done = r.status === "ready" || r.status === "on_hold";
          const word = done ? "Done" : r.status === "no_plan" ? r.statusLabel : "Needs details";
          const who = r.isAccountHolder ? "The answers above" : [r.relationLabel, r.ageLabel.toLowerCase()].filter(Boolean).join(", ");
          return (
            <Pressable key={r.id} disabled={busy || r.isAccountHolder} accessibilityRole="button" accessibilityLabel={`${r.name}, ${word.toLowerCase()}`} onPress={() => onOpen(`/person/${r.id}`)}
              style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
              <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.limeTint, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontSize: 14, fontWeight: "800", color: colors.limeDark }}>{r.name.slice(0, 1).toUpperCase()}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>{r.isAccountHolder ? `${r.name} (you)` : r.name}</Text>
                <Text style={{ fontSize: 12, color: colors.muted }}>{who}</Text>
              </View>
              <Text style={{ fontSize: 11, fontWeight: "700", color: done ? colors.limeDark : "#A35E00", backgroundColor: done ? colors.limeTint : "#FFF1D6", borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, overflow: "hidden" }}>{word}</Text>
            </Pressable>
          );
        })}
      </View>
      <Button label="Add a person" secondary disabled={busy} onPress={() => onOpen("/person/new")} />
      <Text style={{ fontSize: 12, color: colors.muted, marginTop: 8 }}>Each person gets their own plan, so we need the same details for them. You can add them later in Profile.</Text>
    </View>
  );
}

/** One onboarding step (AC-NAT-07): the same questions, rules and saving as the web, drawn natively. */
function OnboardingStep() {
  const { step: raw } = useLocalSearchParams<{ step: string }>();
  const n = Number(raw);
  const step = (Number.isInteger(n) && n >= 1 && n <= 4 ? n : 1) as StepNumber;
  const router = useRouter();

  const { data, error, loading } = useLoad(async () => loadStep(await onboardingFrom(supabase), step));
  const people = useLoad(() => (step === 4 ? loadPeople() : Promise.resolve([] as MemberRow[])));
  const [values, setValues] = useState<Values>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  // spec 030: asked here only once our team has switched AI planning on
  const ai = useLoad(async () => (step === 4 ? aiOffer() : null));
  const [aiYes, setAiYes] = useState(false);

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
  const age = Number(values.ageYears?.[0] ?? "");
  const fields = step === 1 && age >= 18
    ? spec.fields.map((f) => (f.name === "goal" && f.kind === "radio" ? { ...f, options: f.options.filter((o) => o.value !== "healthy_growth") } : f))
    : spec.fields;
  const set = (name: string, value: string[]) => {
    setValues((v) => ({ ...v, [name]: value }));
    if (errors[name]) setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => k !== name)));
  };

  // `then` is where to go after saving; step 4's last button also makes the plan
  async function next(then?: string) {
    setBusy(true);
    setErrors({});
    try {
      // a new context for each press: one context makes one save
      const ctx = await onboardingFrom(supabase);
      const r = await runStep(ctx, step, values);
      if (r.ok) {
        if (step === 4 && aiYes && ai.data) {
          const saved = await setAiPlanning(ai.data.householdId, true);
          if (!saved.ok) {
            setErrors({ form: saved.text });
            return setBusy(false);
          }
        }
        void recheckOnServer();
        if (r.next !== "done") router.replace(`/onboarding/${r.next}`);
        else if (then) router.push(then as never);
        else router.replace("/start-date");
        setBusy(false);
        return;
      }
      setErrors(r.errors);
    } catch {
      setErrors({ form: "We could not save that. Nothing was changed. Please try again." });
    }
    setBusy(false);
  }

  return (
    <Screen title={spec.title} subtitle={spec.subtitle} progress={{ step, of: 4 }} back={step > 1 ? { href: `/onboarding/${step - 1}`, label: "the last step" } : { href: "/household", label: "Your household" }}>
      {errors.form ? <Notice kind="error" text={errors.form} /> : null}
      <FieldList fields={withSexNote(fields, values.sex?.[0])} values={values} errors={errors} onChange={set} activityCards />
      {step === 4 ? <PlanningFor rows={people.data ?? []} busy={busy} onOpen={(path) => void next(`${path}?from=onboarding`)} /> : null}
      {ai.data ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 18, backgroundColor: colors.card, borderRadius: 24, borderWidth: 1, borderColor: colors.border, padding: 14 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>{AI_CONSENT_TITLE}</Text>
            <Text style={{ fontSize: 12, color: colors.muted }}>{AI_CONSENT_TEXT}</Text>
          </View>
          <Switch accessibilityLabel={AI_CONSENT_TITLE} value={aiYes} disabled={busy} onValueChange={setAiYes} trackColor={{ false: "#CFD3E0", true: colors.limeDark }} thumbColor="#fff" />
        </View>
      ) : null}
      <Button label={busy ? "Saving…" : step === 4 ? "Create my plan" : spec.submitLabel} disabled={busy} onPress={() => void next()} />
    </Screen>
  );
}

export default fresh(OnboardingStep);
