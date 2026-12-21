import { View } from "react-native";
import { useRouter } from "expo-router";
import { onboardingFrom } from "@core/onboarding/context-from-client";
import { buildHouseholdView, type MemberRow } from "@core/onboarding/household-view";
import { Button, Chip, card, Loading, Notice, Screen } from "../../components";
import { supabase } from "../../supabase";
import { useLoad } from "../../useLoad";
import { colors } from "../../theme";
import { Text } from "../../ui";

async function loadHousehold() {
  const ctx = await onboardingFrom(supabase);
  const h = await ctx.submit.answers(ctx.householdId);
  if (!h) throw new Error("no_household");
  return buildHouseholdView(h, ctx.today());
}

/** One person, as the design's Household board draws them: a round initial, the name, a status pill, then their targets and details. */
function Person({ row, onEdit }: { row: MemberRow; onEdit: (id: string) => void }) {
  const ready = row.status === "ready";
  const lines = [
    row.targets ? `${row.targets.kcal} kcal · ${row.targets.proteinG} g protein a day` : null,
    row.targetsNote,
    row.diet ? `Diet: ${row.diet}` : null,
    row.allergies.length ? `Allergies: ${row.allergies.join(", ")}` : null,
    row.conditions.length ? `Conditions: ${row.conditions.join(", ")}` : null,
    row.fasting.length ? `Fasting: ${row.fasting.join("; ")}` : null,
    row.meals.length ? `Eats at home: ${row.meals.join(", ")}` : null,
    row.dietitianCheck ? "A dietitian will check this plan." : null,
  ].filter((l): l is string => !!l);
  return (
    <View style={card} accessibilityLabel={`${row.name}, ${row.statusLabel}`}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.limeTint, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontSize: 16, fontWeight: "800", color: colors.limeDark }}>{row.name.slice(0, 1).toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 15, fontWeight: "800", color: colors.text }}>{row.name}{row.isAccountHolder ? " (you)" : ""}</Text>
          <Text style={{ fontSize: 12, color: colors.muted }}>{[row.relationLabel, row.ageLabel].filter(Boolean).join(" · ")}</Text>
        </View>
        <View style={{ borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: ready ? colors.limeTint : "#FEF3C7" }}>
          <Text style={{ fontSize: 11, fontWeight: "700", color: ready ? colors.limeDark : "#92400E" }}>{row.statusLabel}</Text>
        </View>
      </View>
      {lines.map((l) => <Text key={l} style={{ fontSize: 12, color: colors.muted, marginTop: 6 }}>{l}</Text>)}
      {!row.isAccountHolder ? (
        <View style={{ flexDirection: "row", marginTop: 10 }}>
          <Chip label="Edit" accessibilityLabel={`Edit ${row.name}`} onPress={() => onEdit(row.id)} />
        </View>
      ) : null}
    </View>
  );
}

/** The Household screen (AC-NAT-07): the same view builder as the web, drawn like the design's Household board. */
export default function Household() {
  const router = useRouter();
  const { data, error, loading, reload } = useLoad(loadHousehold);
  const waiting = data ? data.rows.filter((r) => !r.isAccountHolder && r.status !== "ready").length : 0;
  return (
    <Screen title="Household" subtitle="Each person gets their own plan, so we need the same details for everyone.">
      {loading && !data ? <Loading /> : null}
      {error ? <Notice kind="error" text={error} /> : null}
      {error ? <Button label="Try again" onPress={() => void reload()} secondary /> : null}
      {data?.rows.map((r) => <Person key={r.id} row={r} onEdit={(id) => router.push({ pathname: "/person/[id]", params: { id } })} />)}
      {data ? (
        <>
          <Button label="Add a person" secondary onPress={() => router.push({ pathname: "/person/[id]", params: { id: "new" } })} />
          <Button label="Create my plan" disabled={!data.canCreatePlan} onPress={() => router.push("/plan")} />
          {!data.canCreatePlan ? <Button label="Finish my details" onPress={() => router.push("/onboarding")} secondary /> : null}
          {!data.canCreatePlan ? <Text style={{ fontSize: 12, color: colors.muted, marginTop: 8 }}>Finish your own details first.</Text> : null}
          {data.canCreatePlan && waiting > 0 ? <Text style={{ fontSize: 12, color: colors.muted, marginTop: 8 }}>{waiting === 1 ? "One person is" : `${waiting} people are`} left out of the plan until their details are complete.</Text> : null}
        </>
      ) : null}
    </Screen>
  );
}
