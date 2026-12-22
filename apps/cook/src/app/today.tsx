import { useState } from "react";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { readyCount } from "@core/cook/visit";
import { Button, Card, Message, Page } from "../components";
import { Icon } from "../icons";
import { CHECKS } from "../sample";
import { useVisit } from "../visit-state";
import { Dark, EXAMPLE, Plate, Round, TabBar } from "../visit-ui";
import { Text } from "../ui";
import { colors } from "../theme";

/** Board 41, Cook App: Today. */
export default function Today() {
  const router = useRouter();
  const [visit] = useVisit();
  const [agreed, setAgreed] = useState(false);
  const checks = readyCount(CHECKS.map((c) => c.key), visit.checks);
  return (
    <Page footer={<TabBar active="Today" />}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 }}>
        <Round icon="user" tone="grey" label="Profile" onPress={() => router.push("/profile")} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 12, color: colors.muted }}>Thursday 17 December</Text>
          <Text accessibilityRole="header" style={{ fontSize: 22, fontWeight: "800", color: colors.text }}>Today, 3 meals</Text>
        </View>
        <Round icon="bell" tone="yellow" label="Notifications" onPress={() => router.push("/notifications")} />
      </View>
      <Message text={EXAMPLE} />
      <Pressable accessibilityRole="button" accessibilityLabel="2 new job requests from our team, view" onPress={() => router.push("/jobs")}
        style={{ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: colors.limeTint, borderWidth: 1, borderColor: colors.lime, borderRadius: 18, padding: 10, marginBottom: 10 }}>
        <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: colors.limeDark, alignItems: "center", justifyContent: "center" }}><Icon name="bag" size={16} color="#fff" /></View>
        <Text style={{ flex: 1, fontSize: 13, color: colors.text }}><Text style={{ fontWeight: "800" }}>2 new job requests </Text>from our team</Text>
        <Text style={{ fontSize: 13, fontWeight: "800", color: colors.text }}>View</Text>
      </Pressable>
      <Dark>
        <Text style={{ fontSize: 12, color: "#B9BDD0" }}>Next · 11:00 am to 1:00 pm</Text>
        <View style={{ flexDirection: "row", alignItems: "center", marginTop: 8, marginBottom: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 24, fontWeight: "800", color: "#fff" }}>Kulkarni Family</Text>
            <Text style={{ fontSize: 13, color: "#fff" }}>H-2041 · Asha, Rohan, Aarav</Text>
            <Text style={{ fontSize: 13, color: "#B9BDD0" }}>Lunch for 3 · Paneer bhurji, roti</Text>
          </View>
          <View style={{ width: 76, height: 76, borderRadius: 24, backgroundColor: "#1C2036", alignItems: "center", justifyContent: "center" }}><Plate size={52} /></View>
        </View>
        <Pressable accessibilityRole="button" onPress={() => router.push("/visit/lunch")} style={{ height: 52, borderRadius: 26, backgroundColor: colors.lime, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontSize: 15, fontWeight: "800", color: colors.ink }}>Start lunch</Text>
        </Pressable>
      </Dark>
      <View style={{ backgroundColor: "#FDECEA", borderColor: "#F5C2BE", borderWidth: 1, borderRadius: 20, padding: 14, marginTop: 10, flexDirection: "row", gap: 12 }}>
        <Icon name="alert" size={22} color="#C4281F" />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 14, fontWeight: "800", color: "#8E1C14" }}>Severe peanut allergy</Text>
          <Text style={{ fontSize: 12, color: "#8E1C14", marginTop: 2, marginBottom: 8 }}>Use separate utensils and no shared oil. Check labels on packaged spice mixes.</Text>
          <Pressable accessibilityRole="button" accessibilityState={{ selected: agreed }} onPress={() => setAgreed(true)} style={{ height: 44, borderRadius: 22, backgroundColor: "#C4281F", alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontSize: 14, fontWeight: "800", color: "#fff" }}>{agreed ? "Noted on this phone" : "I will follow this"}</Text>
          </Pressable>
        </View>
      </View>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Pressable accessibilityRole="button" onPress={() => router.push("/hygiene")} style={{ flex: 1 }}>
          <Card>
            <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>Hygiene checklist</Text>
            <Text style={{ fontSize: 12, color: colors.muted }}>{checks.done} of {checks.total} done</Text>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.track, marginTop: 6 }}><View style={{ height: 6, borderRadius: 3, backgroundColor: colors.lime, width: `${(checks.done / checks.total) * 100}%` }} /></View>
          </Card>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => router.push("/recipe")} style={{ flex: 1 }}>
          <Card>
            <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>Recipe and quantities</Text>
            <Text style={{ fontSize: 12, color: colors.muted }}>Open full recipe</Text>
          </Card>
        </Pressable>
      </View>
      <Text style={{ fontSize: 16, fontWeight: "800", color: colors.text, marginTop: 14 }}>Later today</Text>
      <Pressable accessibilityRole="button" onPress={() => router.push("/changed")}>
        <Card>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Plate size={44} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 12, color: colors.muted }}>6:30 pm · Sharma Family</Text>
              <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>Dinner for 2: dal palak, jeera rice</Text>
            </View>
          </View>
        </Card>
      </Pressable>
      <View style={{ marginTop: 10, gap: 8 }}>
        <Button tone="white" label="Upvas day example: Mon 21 Dec" onPress={() => router.push("/visit/upvas")} />
        <Button tone="white" label="Meal log example" onPress={() => router.push("/log/day")} />
        <Button tone="white" label="Kitchen stock check example" onPress={() => router.push("/stock-check")} />
      </View>
    </Page>
  );
}
