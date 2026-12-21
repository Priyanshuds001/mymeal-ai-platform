import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { onboardingFrom } from "@core/onboarding/context-from-client";
import { buildHouseholdView } from "@core/onboarding/household-view";
import { buildProfile, REVIEW_NOTE, type ProfileRow } from "@core/account/profile";
import { cookCardFor } from "@core/account/my-plan";
import { Loading, Notice, Screen } from "../../components";
import { Icon } from "../../icons";
import { supabase } from "../../supabase";
import { useSession } from "../../session";
import { useLoad } from "../../useLoad";
import { colors } from "../../theme";
import { Text } from "../../ui";

async function loadProfile() {
  const ctx = await onboardingFrom(supabase);
  const answers = await ctx.submit.answers(ctx.householdId);
  if (!answers) throw new Error("no_household");
  const today = ctx.today();
  const cook = await supabase.rpc("my_cook");
  if (cook.error) throw new Error("cook_unavailable");
  return {
    profile: buildProfile(answers, today),
    household: buildHouseholdView(answers, today),
    holder: answers.members.find((m) => m.isAccountHolder)?.name ?? "You",
    cook: ((cook.data as { cook_name: string | null; visit_times: string | null; status: string }[] | null) ?? [])[0] ?? null,
  };
}

/** Rows that open a screen. A row appears here once its screen is built, so every row on the Profile goes somewhere (AC-ACC-21). */
const MENU: { group: string; rows: { label: string; href: string }[] }[] = [
  { group: "PLAN AND MEALS", rows: [{ label: "Pause service", href: "/pause" }, { label: "Skip meals", href: "/plan" }, { label: "Fasting days", href: "/fasting" }] },
  { group: "ACCOUNT", rows: [{ label: "Subscription and payment", href: "/subscription" }, { label: "Choose a plan", href: "/choose-plan" }, { label: "Notifications", href: "/notifications" }, { label: "Help and support", href: "/help" }, { label: "Privacy and data", href: "/privacy" }] },
];

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <View style={{ marginTop: 18 }}>
    <Text style={{ fontSize: 12, fontWeight: "700", color: colors.muted, letterSpacing: 0.5, marginBottom: 8 }}>{title}</Text>
    <View style={{ backgroundColor: colors.card, borderRadius: 24, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 16 }}>{children}</View>
  </View>
);

const Line = ({ row, last }: { row: ProfileRow; last?: boolean }) => (
  <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 16, paddingVertical: 12, borderBottomWidth: last ? 0 : 1, borderBottomColor: colors.border }}>
    <Text style={{ fontSize: 14, color: colors.muted }}>{row.label}</Text>
    <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text, flexShrink: 1, textAlign: "right" }}>{row.value}</Text>
  </View>
);

const Rows = ({ rows }: { rows: ProfileRow[] }) => <>{rows.map((r, i) => <Line key={r.label} row={r} last={i === rows.length - 1} />)}</>;

/** The design's Profile board (FR-CUS-14): who you are, your answers by section, the household, home and cook, shortcuts, and Log out. */
export default function Profile() {
  const router = useRouter();
  const { signOut } = useSession();
  const { data, error, loading } = useLoad(loadProfile);
  const cook = cookCardFor(data?.cook ? { status: data.cook.status, cookName: data.cook.cook_name } : null);

  return (
    <Screen title="Profile" header="bar" back={{ href: "/", label: "Home" }}>
      {loading && !data ? <Loading /> : null}
      {error ? <Notice kind="error" text={error} /> : null}
      {data ? (
        <>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14, marginTop: 16 }}>
            <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.limeTint, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontSize: 22, fontWeight: "800", color: colors.limeDark }}>{data.holder.slice(0, 1).toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text accessibilityRole="header" style={{ fontSize: 20, fontWeight: "800", color: colors.text }}>{data.holder}</Text>
              <Text style={{ fontSize: 12, color: colors.muted }}>{data.household.rows.length} {data.household.rows.length === 1 ? "person" : "people"} in your household</Text>
            </View>
          </View>

          <Section title="BODY AND GOAL"><Rows rows={data.profile.body} /></Section>
          <Section title="FOOD AND HEALTH">
            <Rows rows={data.profile.food} />
            <Text style={{ fontSize: 12, color: colors.muted, paddingBottom: 12 }}>{REVIEW_NOTE}</Text>
          </Section>
          <Section title="TASTES AND KITCHEN"><Rows rows={data.profile.tastes} /></Section>

          <Section title={`HOUSEHOLD · ${data.household.rows.length} ${data.household.rows.length === 1 ? "PERSON" : "PEOPLE"}`}>
            {data.household.rows.map((r, i) => (
              <View key={r.id} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderBottomWidth: i === data.household.rows.length - 1 ? 0 : 1, borderBottomColor: colors.border }}>
                <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.limeTint, alignItems: "center", justifyContent: "center" }}>
                  <Text style={{ fontSize: 14, fontWeight: "800", color: colors.limeDark }}>{r.name.slice(0, 1).toUpperCase()}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>{r.name}{r.isAccountHolder ? " (you)" : ""}</Text>
                  <Text style={{ fontSize: 12, color: colors.muted }}>{[r.relationLabel, r.ageLabel].filter(Boolean).join(" · ")}</Text>
                </View>
                {r.targets ? <Text style={{ fontSize: 12, fontWeight: "700", color: colors.text }}>{r.targets.kcal.toLocaleString("en-IN")} kcal</Text> : null}
              </View>
            ))}
            <Pressable accessibilityRole="button" accessibilityLabel="Add a person or manage household" onPress={() => router.push("/household")} style={{ paddingVertical: 14 }}>
              <Text style={{ fontSize: 14, fontWeight: "800", color: colors.limeDark }}>Add a person · Manage household</Text>
            </Pressable>
          </Section>

          <Section title="HOME AND COOK">
            <Line row={{ label: "Cook", value: cook.kind === "assigned" ? `${cook.name}, assigned by our team` : "Our team is assigning your cook" }} last={!data.cook?.visit_times} />
            {data.cook?.visit_times ? <Line row={{ label: "Visits", value: data.cook.visit_times }} last /> : null}
          </Section>

          {MENU.map((g) => (
            <Section key={g.group} title={g.group}>
              {g.rows.map((r, i) => (
                <Pressable key={r.label} accessibilityRole="button" accessibilityLabel={r.label} onPress={() => router.push(r.href as never)}
                  style={{ minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 12, borderBottomWidth: i === g.rows.length - 1 ? 0 : 1, borderBottomColor: colors.border }}>
                  <Text style={{ fontSize: 14, fontWeight: "600", color: colors.text }}>{r.label}</Text>
                  <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ transform: [{ rotate: "180deg" }] }}><Icon name="back" size={16} color={colors.muted} /></View>
                </Pressable>
              ))}
            </Section>
          ))}

          <Pressable accessibilityRole="button" accessibilityLabel="Log out" onPress={() => void signOut().catch(() => {})}
            style={{ marginTop: 18, height: 52, borderRadius: 26, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontSize: 15, fontWeight: "800", color: "#B42318" }}>Log out</Text>
          </Pressable>
        </>
      ) : null}
    </Screen>
  );
}
