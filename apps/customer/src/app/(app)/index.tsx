import { Pressable, ScrollView, View } from "react-native";
import { useRouter } from "expo-router";
import { todaysMeals } from "@core/plan-review/screen-view";
import { Button, Chip, card } from "../../components";
import { Icon } from "../../icons";
import { loadPlan } from "../../plan-data";
import { useSession } from "../../session";
import { useLoad } from "../../useLoad";
import { colors, ui } from "../../theme";
import { Text } from "../../ui";

const SLOT: Record<string, string> = { breakfast: "BREAKFAST", lunch: "LUNCH", snack: "SNACK", dinner: "DINNER" };

function Shortcut({ title, note, dark, onPress }: { title: string; note: string; dark?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}. ${note}`} onPress={onPress}
      style={{ flex: 1, minHeight: 64, borderRadius: 20, padding: 12, justifyContent: "center", backgroundColor: dark ? colors.ink : colors.card, borderWidth: 1, borderColor: dark ? colors.ink : colors.border }}>
      <Text style={{ fontSize: 14, fontWeight: "800", color: dark ? "#fff" : colors.text }}>{title}</Text>
      <Text style={{ fontSize: 11, color: dark ? "#C9CCDA" : colors.muted }}>{note}</Text>
    </Pressable>
  );
}

/** The design's Home board: a greeting, one big line about today, the next meal with a Change button, and shortcuts. */
export default function Home() {
  const { signOut } = useSession();
  const router = useRouter();
  const { data } = useLoad(loadPlan);
  const loaded = data?.ctx.loaded ?? null;
  const today = loaded ? todaysMeals(loaded.plan, { now: data!.ctx.now(), hasConsent: loaded.hasConsent }) : null;
  const cooking = today?.meals.filter((m) => !m.skipped) ?? [];
  const next = cooking[0];
  return (
    <ScrollView style={{ backgroundColor: colors.page }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 48, flexGrow: 1 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, height: 48 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Your profile" onPress={() => router.push("/profile")}
          style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" }}>
          <Icon name="user" size={20} />
        </Pressable>
        <Text style={{ flex: 1, fontSize: 15, fontWeight: "700", color: colors.text }}>Hey there</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Notifications" onPress={() => router.push("/notifications")}
          style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: "#FFC21A", alignItems: "center", justifyContent: "center" }}>
          <Icon name="bell" size={20} />
        </Pressable>
      </View>
      <Text accessibilityRole="header" style={[ui.title, { fontSize: 32, marginTop: 14 }]}>{today ? (cooking.length ? "Today's plan" : "Nothing to cook today") : "Welcome"}</Text>
      <Text style={{ fontSize: 22, fontWeight: "700", color: colors.muted, letterSpacing: -0.4, marginTop: 2 }}>
        {today ? `${cooking.length} ${cooking.length === 1 ? "meal" : "meals"} planned today` : "Your household and your meal plan."}
      </Text>
      {next ? (
        <View style={[card, { padding: 14, marginTop: 18 }]}>
          <Text style={{ fontSize: 11, fontWeight: "800", color: colors.limeDark, letterSpacing: 0.4 }}>NEXT MEAL · {SLOT[next.slot] ?? next.slot}</Text>
          <Text style={{ fontSize: 16, fontWeight: "800", color: colors.text, marginTop: 2 }}>{next.name}</Text>
          <Text style={{ fontSize: 12, color: colors.muted }}>{next.eaters.map((e) => e.name).join(" · ")}</Text>
          {next.canChange ? (
            <View style={{ flexDirection: "row", marginTop: 10 }}>
              <Chip label="Change" accessibilityLabel={`Change ${next.name}`} onPress={() => router.push({ pathname: "/meal/[key]", params: { key: next.key } })} />
            </View>
          ) : null}
        </View>
      ) : null}
      <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
        <Shortcut title="Today's meals" note="What is planned" dark onPress={() => router.push("/today")} />
        <Shortcut title="Your week" note="Review and confirm" onPress={() => router.push("/plan")} />
      </View>
      <View style={{ flexDirection: "row", gap: 10, marginTop: 10 }}>
        <Shortcut title="Household" note="People and details" onPress={() => router.push("/household")} />
        <Shortcut title="Pause service" note="Pick days away" onPress={() => router.push("/pause")} />
      </View>
      <View style={{ flexDirection: "row", gap: 10, marginTop: 10 }}>
        <Shortcut title="Grocery list" note="What to buy this week" onPress={() => router.push("/groceries" as never)} />
        <Shortcut title="Pantry" note="What is at home" onPress={() => router.push("/pantry" as never)} />
        <Shortcut title="Meal history" note="Past days and weeks" onPress={() => router.push("/meal-history" as never)} />
      </View>
      <Button label="Sign out" secondary onPress={() => void signOut()} />
    </ScrollView>
  );
}
