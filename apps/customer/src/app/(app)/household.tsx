import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { onboardingFrom } from "@core/onboarding/context-from-client";
import { buildHouseholdView, type MemberRow } from "@core/onboarding/household-view";
import { Button, card, Loading, Notice, Screen } from "../../components";
import { supabase } from "../../supabase";
import { useLoad } from "../../useLoad";
import { colors, ui } from "../../theme";

async function loadHousehold() {
  const ctx = await onboardingFrom(supabase);
  const h = await ctx.submit.answers(ctx.householdId);
  if (!h) throw new Error("no_household");
  return buildHouseholdView(h, ctx.today());
}

function Person({ row }: { row: MemberRow }) {
  return (
    <View style={card} accessibilityLabel={`${row.name}, ${row.statusLabel}`}>
      <Text style={{ fontSize: 18, fontWeight: "700", color: colors.text }}>{row.name}{row.isAccountHolder ? " (you)" : ""}</Text>
      <Text style={ui.body}>{[row.relationLabel, row.ageLabel].filter(Boolean).join(" · ")}</Text>
      <Text style={{ marginTop: 8, fontWeight: "600", color: row.status === "ready" ? colors.brandDark : "#92400e" }}>{row.statusLabel}</Text>
      {row.targets ? <Text style={ui.body}>{row.targets.kcal} kcal and {row.targets.proteinG} g protein a day</Text> : null}
      {row.targetsNote ? <Text style={ui.body}>{row.targetsNote}</Text> : null}
      {row.diet ? <Text style={ui.body}>Diet: {row.diet}</Text> : null}
      {row.allergies.length ? <Text style={ui.body}>Allergies: {row.allergies.join(", ")}</Text> : null}
      {row.conditions.length ? <Text style={ui.body}>Conditions: {row.conditions.join(", ")}</Text> : null}
      {row.fasting.length ? <Text style={ui.body}>Fasting: {row.fasting.join("; ")}</Text> : null}
      {row.meals.length ? <Text style={ui.body}>Eats at home: {row.meals.join(", ")}</Text> : null}
      {row.dietitianCheck ? <Text style={ui.body}>A dietitian will check this plan.</Text> : null}
    </View>
  );
}

/** The Household screen (AC-NAT-07): the same view builder as the web, drawn natively. Editing arrives with the onboarding screens. */
export default function Household() {
  const router = useRouter();
  const { data, error, loading, reload } = useLoad(loadHousehold);
  const waiting = data ? data.rows.filter((r) => !r.isAccountHolder && r.status !== "ready").length : 0;
  return (
    <Screen title="Your household" subtitle="Each person gets their own plan, so we need the same details for everyone.">
      {loading && !data ? <Loading /> : null}
      {error ? <Notice kind="error" text={error} /> : null}
      {error ? <Button label="Try again" onPress={() => void reload()} secondary /> : null}
      {data?.rows.map((r) => <Person key={r.id} row={r} />)}
      {data ? (
        <>
          <Button label="Create my plan" disabled={!data.canCreatePlan} onPress={() => router.push("/plan")} />
          {!data.canCreatePlan ? <Button label="Finish my details" onPress={() => router.push("/onboarding")} secondary /> : null}
          {!data.canCreatePlan ? <Text style={ui.body}>Finish your own details first.</Text> : null}
          {data.canCreatePlan && waiting > 0 ? <Text style={ui.body}>{waiting === 1 ? "One person is" : `${waiting} people are`} left out of the plan until their details are complete.</Text> : null}
        </>
      ) : null}
    </Screen>
  );
}
