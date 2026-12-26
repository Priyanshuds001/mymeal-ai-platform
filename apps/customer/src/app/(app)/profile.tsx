import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { onboardingFrom } from "@core/onboarding/context-from-client";
import { buildHouseholdView } from "@core/onboarding/household-view";
import { buildProfile, REVIEW_NOTE, type ProfileRow } from "@core/account/profile";
import { cookCardFor, planName } from "@core/account/my-plan";
import { Loading, Notice, Screen } from "../../components";
import { Icon } from "../../icons";
import { AvatarPicker } from "../../avatar";
import { NameEditor } from "../../name-editor";
import { readPlanRows } from "../../plan-offer";
import { planOffer } from "@core/billing/access";
import { loadPlan } from "../../plan-data";
import { supabase } from "../../supabase";
import { useSession } from "../../session";
import { useLoad } from "../../useLoad";
import { colors } from "../../theme";
import { Text } from "../../ui";
import { fresh } from "../../fresh";

async function loadProfile() {
  const [{ ctx, answers }, cook, session, plan] = await Promise.all([
    onboardingFrom(supabase).then(async (c) => ({ ctx: c, answers: await c.submit.answers(c.householdId) })),
    supabase.rpc("my_cook"),
    supabase.auth.getSession(),
    // the plan chip ("Lean and Green · Active"); a failed plan read only hides the chip's status
    loadPlan("current").then((r) => r.ctx.loaded?.plan ?? null).catch(() => null),
  ]);
  if (!answers) throw new Error("no_household");
  const today = ctx.today();
  if (cook.error) throw new Error("cook_unavailable");
  const phone = session.data.session?.user.phone ?? null;
  const me = answers.members.find((m) => m.isAccountHolder);
  const home = await supabase.from("household_addresses").select("address_line").eq("household_id", ctx.householdId).maybeSingle();
  if (home.error) throw new Error("address_unavailable");
  const choose = planOffer(await readPlanRows(ctx.householdId), today) !== null;
  return {
    householdId: ctx.householdId,
    /** AC-SUB-04: "Choose a plan" stays here until the household has one. */
    menu: MENU.map((g) => (choose && g.group === "PLAN AND MEALS" ? { ...g, rows: [{ label: "Choose a plan", href: "/choose-plan" }, ...g.rows] } : g)),
    address: (home.data as { address_line: string } | null)?.address_line ?? null,
    phone,
    planChip: me?.goal ? `${planName([me.goal])}${plan && (plan.status === "confirmed" || plan.status === "in_progress") ? " · Active" : ""}` : null,
    profile: buildProfile(answers, today),
    household: buildHouseholdView(answers, today),
    holder: answers.members.find((m) => m.isAccountHolder)?.name ?? "You",
    cook: ((cook.data as { cook_name: string | null; visit_times: string | null; status: string }[] | null) ?? [])[0] ?? null,
  };
}

/** Rows that open a screen. A row appears here once its screen is built, so every row on the Profile goes somewhere (AC-ACC-21). */
const MENU: { group: string; rows: { label: string; href: string }[] }[] = [
  { group: "PLAN AND MEALS", rows: [{ label: "Subscription and payment", href: "/subscription" }, { label: "Pause service", href: "/pause" }, { label: "Skip meals", href: "/skip" }, { label: "Fasting days", href: "/fasting" }, { label: "Meal history", href: "/meal-history" }] },
  { group: "FEEDBACK AND HELP", rows: [{ label: "Rate a meal", href: "/today" }, { label: "Raise a complaint", href: "/complaint" }, { label: "Help and support", href: "/help" }] },
  { group: "ACCOUNT", rows: [{ label: "Privacy and data", href: "/privacy" }, { label: "Notifications", href: "/notifications" }] },
];

/** "+919876543210" as "+91 98••• ••210"; null when the account has no number. */
const maskPhone = (p: string | null) => {
  const d = (p ?? "").replace(/\D/g, "");
  return d.length >= 10 ? `+${d.slice(0, d.length - 10) || "91"} ${d.slice(-10, -8)}••• ••${d.slice(-3)}` : null;
};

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

/** Opens the sign-up step that holds this section's answers. */
const EditLink = ({ label, step }: { label: string; step: 3 | 4 }) => {
  const router = useRouter();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => router.push(`/onboarding/${step}`)} style={{ minHeight: 44, justifyContent: "center" }}>
      <Text style={{ fontSize: 13, fontWeight: "800", color: colors.limeDark }}>{label}</Text>
    </Pressable>
  );
};

/** The design's Profile board (FR-CUS-14): who you are, your answers by section, the household, home and cook, shortcuts, and Log out. */
function Profile() {
  const router = useRouter();
  const { signOut } = useSession();
  const { data, error, loading, reload } = useLoad(loadProfile, "profile");
  const cook = cookCardFor(data?.cook ? { status: data.cook.status, cookName: data.cook.cook_name } : null);

  return (
    <Screen title="Profile" header="tab"
      right={data?.household.rows.find((r) => r.isAccountHolder) ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Edit your details" hitSlop={4} onPress={() => router.push("/onboarding/1")}
          style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" }}>
          <Icon name="edit" size={18} />
        </Pressable>
      ) : undefined}>
      {loading && !data ? <Loading /> : null}
      {error ? <Notice kind="error" text={error} /> : null}
      {data ? (
        <>
          <View style={{ backgroundColor: colors.card, borderRadius: 28, borderWidth: 1, borderColor: colors.border, padding: 16, marginTop: 14, flexDirection: "row", alignItems: "center", gap: 14 }}>
            <AvatarPicker initial={data.holder.slice(0, 1).toUpperCase()} />
            <View style={{ flex: 1, gap: 2 }}>
              <NameEditor name={data.holder} householdId={data.householdId} onSaved={reload} />
              <Text style={{ fontSize: 12, color: colors.muted }}>{[maskPhone(data.phone), `${data.household.rows.length} ${data.household.rows.length === 1 ? "person" : "people"} in your household`].filter(Boolean).join(" · ")}</Text>
              {data.planChip ? (
                <View style={{ alignSelf: "flex-start", backgroundColor: colors.limeTint, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3, marginTop: 4 }}>
                  <Text style={{ fontSize: 11, fontWeight: "700", color: colors.limeDark }}>{data.planChip}</Text>
                </View>
              ) : null}
            </View>
          </View>

          <Section title="BODY AND GOAL">
            <View style={{ flexDirection: "row", flexWrap: "wrap", paddingTop: 12 }}>
              {data.profile.body.filter((r) => r.label !== "Goal").map((r) => (
                <Pressable key={r.label} accessibilityRole="button" accessibilityLabel={`${r.label} ${r.value}. Edit`} onPress={() => router.push("/onboarding/1")} style={{ width: "50%", paddingBottom: 12 }}>
                  <Text style={{ fontSize: 11, color: colors.muted }}>{r.label}</Text>
                  <Text style={{ fontSize: 16, fontWeight: "800", color: colors.text }}>{r.value}</Text>
                </Pressable>
              ))}
            </View>
            {data.profile.body.filter((r) => r.label === "Goal").map((r) => (
              <Pressable key={r.label} accessibilityRole="button" accessibilityLabel={`${r.label} ${r.value}. Edit`} onPress={() => router.push("/onboarding/1")} style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingVertical: 12 }}>
                <Text style={{ fontSize: 11, color: colors.muted }}>{r.label}</Text>
                <Text style={{ fontSize: 16, fontWeight: "800", color: colors.text }}>{r.value}</Text>
                {data.household.rows.find((r) => r.isAccountHolder)?.targets ? <Text style={{ fontSize: 12, color: colors.muted }}>{`Daily target ${data.household.rows.find((r) => r.isAccountHolder)!.targets!.kcal.toLocaleString("en-IN")} kcal · ${data.household.rows.find((r) => r.isAccountHolder)!.targets!.proteinG} g protein`}</Text> : null}
                <Text style={{ fontSize: 13, fontWeight: "800", color: colors.limeDark, marginTop: 8 }}>Edit body and goal</Text>
              </Pressable>
            ))}
          </Section>
          <Section title="FOOD AND HEALTH">
            {data.profile.food.map((r) => (
              <View key={r.label} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                <Text style={{ fontSize: 14, color: colors.muted }}>{r.label}</Text>
                {r.label === "Allergies" && r.value !== "None declared" && r.value !== "Not set" ? (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, justifyContent: "flex-end", flexShrink: 1 }}>
                    {r.value.split(", ").map((a) => (
                      <View key={a} style={{ backgroundColor: "#FDECEA", borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3 }}><Text style={{ fontSize: 12, fontWeight: "700", color: "#B42318" }}>{a}</Text></View>
                    ))}
                  </View>
                ) : <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text, flexShrink: 1, textAlign: "right" }}>{r.value}</Text>}
              </View>
            ))}
            <Text style={{ fontSize: 12, color: colors.muted, paddingTop: 12 }}>{REVIEW_NOTE}</Text>
            <EditLink label="Edit food and health" step={3} />
          </Section>
          <Section title="TASTES AND KITCHEN">
            <Rows rows={data.profile.tastes} />
            <EditLink label="Edit tastes and kitchen" step={4} />
          </Section>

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
            <Pressable accessibilityRole="button" accessibilityLabel={data.address ? `Address, ${data.address}. Edit` : "Add your address"} onPress={() => router.push("/address")}>
              <Line row={{ label: "Address", value: data.address ?? "Add your address" }} />
            </Pressable>
            <Line row={{ label: "Cook", value: cook.kind === "assigned" ? `${cook.name}, assigned by our team` : "Our team is assigning your cook" }} last={!data.cook?.visit_times} />
            {data.cook?.visit_times ? <Line row={{ label: "Visits", value: data.cook.visit_times }} last /> : null}
          </Section>

          {data.menu.map((g) => (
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

export default fresh(Profile);
