import { plannedPeople } from "../../truth";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { onboardingFrom } from "@core/onboarding/context-from-client";
import { BIRTH_DATE_ASK, buildHouseholdView, type MemberRow } from "@core/onboarding/household-view";
import { Button, Loading, Notice, Screen } from "../../components";
import { supabase } from "../../supabase";
import { useLoad } from "../../useLoad";
import { colors } from "../../theme";
import { Text } from "../../ui";
import { fresh } from "../../fresh";

async function loadHousehold() {
  const ctx = await onboardingFrom(supabase);
  const h = await ctx.submit.answers(ctx.householdId);
  if (!h) throw new Error("no_household");
  const cook = await supabase.rpc("my_cook");
  const cookName = ((cook.data as { cook_name: string | null }[] | null) ?? [])[0]?.cook_name ?? null;
  const goals = new Map(h.members.map((m) => [m.id, m.goal ? String(m.goal).replace(/_/g, " ") : ""]));
  const planned = await plannedPeople(ctx.householdId);
  return { ...buildHouseholdView(h, ctx.today()), mealCount: h.mealsWanted.length, cookName, goals, planned };
}

// round initials in the design's soft colours, one per person
const TINTS = [{ bg: "#DDEBC9", fg: "#437B0C" }, { bg: "#DCE9F9", fg: "#2F6DB5" }, { bg: "#F7E3C7", fg: "#A35E00" }, { bg: "#F4D9E3", fg: "#A3365F" }];
const tint = (i: number) => TINTS[i % TINTS.length];

function Initial({ name, i, size }: { name: string; i: number; size: number }) {
  const t = tint(i);
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: t.bg, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ fontSize: size * 0.4, fontWeight: "800", color: t.fg }}>{name.slice(0, 1).toUpperCase()}</Text>
    </View>
  );
}

const Tag = ({ label, bg, fg }: { label: string; bg: string; fg: string }) => (
  <View style={{ backgroundColor: bg, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 }}>
    <Text style={{ fontSize: 11, fontWeight: "700", color: fg }}>{label}</Text>
  </View>
);

/** The first line of a fasting rule, as the board's chip: "Fasts Mondays · upvas". */
function fastChip(rule: string): string {
  const day = /^Every (\w+):/.exec(rule)?.[1];
  const what = /upvas/.test(rule) ? "upvas" : "fruit and milk";
  return day ? `Fasts ${day}s · ${what}` : `Fasts · ${what}`;
}

/** One person as the design's Household board draws them: a round initial, name and who they are, a status tag, then their figures as chips. */
function Person({ row, i, goal, planned, onEdit }: { row: MemberRow; i: number; goal: string; planned: boolean; onEdit: (id: string) => void }) {
  const ready = row.status === "ready";
  const extra = ready && row.dietitianCheck;
  const label = ready ? (extra ? "Extra checks" : planned ? "Plan ready" : row.statusLabel) : row.statusLabel;
  const good = ready && !extra;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${row.name}${row.isAccountHolder ? ", you" : ""}, ${label}${row.needsBirthDate ? `, ${BIRTH_DATE_ASK.toLowerCase()}` : ""}. Open details`} onPress={() => onEdit(row.id)}
      style={{ backgroundColor: colors.card, borderRadius: 24, borderWidth: 1, borderColor: colors.border, padding: 14, marginTop: 10 }}>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <Initial name={row.name} i={i} size={44} />
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <Text style={{ fontSize: 16, fontWeight: "800", color: colors.text, flexShrink: 1 }}>{row.name}</Text>
            <Tag label={label} bg={good ? colors.limeTint : "#FFF1D6"} fg={good ? colors.limeDark : "#A35E00"} />
          </View>
          <Text style={{ fontSize: 12, color: colors.muted }}>{[row.isAccountHolder ? "You" : row.relationLabel, row.ageLabel ? row.ageLabel.replace("Age ", "") + " years" : ""].filter(Boolean).join(" · ")}</Text>
          {goal ? <Text style={{ fontSize: 12, color: colors.muted }}>{`Goal: ${goal}`}</Text> : null}
        </View>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
        {row.targets ? <Tag label={`${row.targets.kcal.toLocaleString("en-IN")} kcal`} bg={colors.limeTint} fg={colors.limeDark} /> : null}
        {row.targets ? <Tag label={`${row.targets.proteinG} g protein`} bg={colors.limeTint} fg={colors.limeDark} /> : null}
        {row.needsBirthDate ? <Tag label={BIRTH_DATE_ASK} bg="#FFF1D6" fg="#A35E00" /> : null}
        {row.missing ? <Tag label={row.missing} bg="#FFF1D6" fg="#A35E00" /> : null}
        {row.targetsNote ? <Tag label={row.targetsNote} bg="#FFF1D6" fg="#A35E00" /> : null}
        {row.diet ? <Tag label={row.diet} bg="#ECEEF3" fg={colors.text} /> : null}
        {row.allergies.length ? <Tag label={row.allergies.join(", ")} bg="#FDECEA" fg="#B42318" /> : null}
        {row.conditions.length ? <Tag label={row.conditions.join(", ")} bg="#FFF1D6" fg="#A35E00" /> : null}
        {row.fasting.map((f) => <Tag key={f} label={fastChip(f)} bg="#FFF1D6" fg="#A35E00" />)}
      </View>
    </Pressable>
  );
}

/** The Household screen (AC-NAT-07): the same view builder as the web, drawn like the design's Household board. */
function Household() {
  const router = useRouter();
  const { data, error, loading, reload } = useLoad(loadHousehold);
  const slots = ["Breakfast", "Lunch", "Snack", "Dinner"];
  const packed = data ? data.rows.filter((r) => r.meals.includes("Packed lunch")).map((r) => r.name) : [];
  return (
    <Screen title="Household" header="bar" back={{ href: "/profile", label: "Profile" }}>
      {loading && !data ? <Loading /> : null}
      {error ? <Notice kind="error" text={error} /> : null}
      {error ? <Button label="Try again" onPress={() => void reload()} secondary /> : null}
      {data ? (
        <>
          <View style={{ backgroundColor: colors.ink, borderRadius: 28, padding: 16, marginTop: 14 }}>
            <Text style={{ fontSize: 11, color: "#C9CCDB" }}>{data.cookName ? `Assigned cook ${data.cookName}` : "Your cook is assigned by our team"}</Text>
            <Text accessibilityRole="header" style={{ fontSize: 22, fontWeight: "800", color: "#fff", marginTop: 2 }}>{`${data.rows.length} ${data.rows.length === 1 ? "person" : "people"} · ${data.mealCount} meals a day`}</Text>
            <Text style={{ fontSize: 12, color: "#C9CCDB", marginTop: 4 }}>Shared meals are checked against the allergies of everyone who eats them.</Text>
          </View>

          {data.rows.map((r, i) => <Person key={r.id} row={r} i={i} goal={data.goals.get(r.id) ?? ""} planned={data.planned.has(r.id)} onEdit={(id) => router.push({ pathname: "/member/[id]", params: { id } })} />)}

          {data.planned.size && data.rows.some((r) => r.status === "ready" && !data.planned.has(r.id)) ? (
            <Text style={{ fontSize: 12, color: colors.muted, marginTop: 10 }}>{`${data.rows.filter((r) => r.status === "ready" && !data.planned.has(r.id)).map((r) => r.name).join(" and ")} will be in the next week you make, not in the week you have now.`}</Text>
          ) : null}

          <View style={{ marginTop: 14 }}>
            <Button label="Add a person" onPress={() => router.push({ pathname: "/person/[id]", params: { id: "new" } })} />
          </View>
          {!data.canCreatePlan ? (
            <>
              <Button label="Finish my details" onPress={() => router.push("/onboarding")} secondary />
              <Text style={{ fontSize: 12, color: colors.muted, marginTop: 8 }}>Finish your own details first.</Text>
            </>
          ) : null}

          <View style={{ backgroundColor: colors.card, borderRadius: 24, borderWidth: 1, borderColor: colors.border, padding: 16, marginTop: 14 }}>
            <Text style={{ fontSize: 12, fontWeight: "700", color: colors.muted, letterSpacing: 0.5 }}>WHO EATS WHICH MEAL AT HOME</Text>
            {slots.map((s, si) => {
              const who = data.rows.map((r, i) => ({ r, i })).filter(({ r }) => r.meals.includes(s));
              return (
                <View key={s} accessible accessibilityLabel={`${s}: ${who.length ? who.map(({ r }) => r.name).join(", ") : "nobody"}`}
                  style={{ flexDirection: "row", alignItems: "center", paddingVertical: 10, borderTopWidth: si === 0 ? 0 : 1, borderTopColor: colors.border, marginTop: si === 0 ? 6 : 0 }}>
                  <Text style={{ width: 96, fontSize: 14, fontWeight: "700", color: colors.text }}>{s}</Text>
                  <View style={{ flexDirection: "row", gap: 6 }}>{who.map(({ r, i }) => <Initial key={r.id} name={r.name} i={i} size={28} />)}</View>
                </View>
              );
            })}
            {packed.length ? <Text style={{ fontSize: 12, color: colors.muted, marginTop: 6 }}>{`${packed.join(" and ")} take${packed.length === 1 ? "s" : ""} a packed lunch.`}</Text> : null}
          </View>
        </>
      ) : null}
    </Screen>
  );
}

export default fresh(Household);
