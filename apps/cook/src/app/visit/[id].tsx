import { useState } from "react";
import { Pressable, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { readyCount } from "@core/cook/visit";
import { Button, Card, Message, Page } from "../../components";
import { Icon } from "../../icons";
import { CHECKS, INGREDIENTS } from "../../sample";
import { useVisit } from "../../visit-state";
import { Dark, EXAMPLE, Header, LinkCard, Pill, Plate, Warning } from "../../visit-ui";
import { Text } from "../../ui";
import { colors } from "../../theme";

/** Boards 42 (an ordinary day) and 46 (a fasting day). No health condition is ever shown here (AC-COOK-19, 20). */
export default function Visit() {
  const upvas = useLocalSearchParams<{ id: string }>().id === "upvas";
  const router = useRouter();
  const [visit] = useVisit();
  const [note, setNote] = useState<string | null>(null);
  const ready = readyCount(INGREDIENTS.map(([n]) => n), visit.ingredients);
  const checks = readyCount(CHECKS.map((c) => c.key), visit.checks);
  return (
    <Page footer={<Button label="Start preparing" onPress={() => setNote("Recording the start time is not switched on yet.")} />}>
      <Header title="Visit details" />
      <Message text={note ?? EXAMPLE} />
      <Dark>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={{ fontSize: 12, color: "#B9BDD0" }}>{upvas ? "Mon 21 Dec · 11:00 am · Baner" : "Today · 11:00 am to 1:00 pm"}</Text>
          <Pill text={upvas ? "Upvas day" : "Accepted"} tone={upvas ? "amber" : "green"} />
        </View>
        <Text style={{ fontSize: 24, fontWeight: "800", color: "#fff", marginTop: 8 }}>Lunch for 3</Text>
        <Text style={{ fontSize: 13, color: "#D5D8E6", marginTop: 4 }}>{upvas ? "Two menus today: one person is fasting." : "Paneer bhurji, 6 multigrain roti, kachumber salad"}</Text>
      </Dark>
      {upvas ? (
        <>
          <Card>
            {[["Asha · upvas", "Kuttu roti, potato curry, raita"], ["Rohan and Aarav", "Paneer bhurji, roti, salad (packed for the day)"]].map(([who, what]) => (
              <View key={who} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 4 }}>
                <Plate size={44} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 12, color: colors.muted }}>{who}</Text>
                  <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text }}>{what}</Text>
                </View>
              </View>
            ))}
          </Card>
          <Card>
            <Text style={{ fontSize: 12, fontWeight: "700", color: colors.muted, textTransform: "uppercase", marginBottom: 8 }}>Upvas rules for Asha</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {["Rock salt only", "No grains", "No onion or garlic", "Separate utensils"].map((r) => <Pill key={r} text={r} tone="grey" />)}
              <Pill text="Peanut-free" tone="red" />
            </View>
            <Text style={{ fontSize: 11, color: colors.muted, marginTop: 8 }}>Sabudana and kuttu dishes must be made without peanuts. Do not use the pan or oil from the regular menu.</Text>
          </Card>
        </>
      ) : (
        <>
          <Card>
            <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
              <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.limeTint, alignItems: "center", justifyContent: "center" }}><Icon name="home" size={18} color={colors.limeDark} /></View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text }}>Household #H-2041 · Baner</Text>
                <Text style={{ fontSize: 12, color: colors.muted }}>[building and flat] · access note: [note]</Text>
              </View>
            </View>
            <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
              {["Directions", "Contact via support"].map((label) => (
                <Pressable key={label} accessibilityRole="button" onPress={() => setNote(`${label} is not switched on yet.`)} style={{ flex: 1, minHeight: 40, borderRadius: 20, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 }}>
                  <Text style={{ fontSize: 12, fontWeight: "700", color: colors.text, textAlign: "center" }}>{label}</Text>
                </Pressable>
              ))}
            </View>
          </Card>
          <Warning tone="red" bold="Severe peanut allergy." text="Separate utensils, no shared oil." />
        </>
      )}
      {upvas ? <LinkCard title="Ingredients" note="Upvas items added to the list" pill="2 of 8" onPress={() => setNote("The upvas ingredient list is an example and does not open yet.")} />
        : <LinkCard title="Ingredients" note="Confirm what is ready" pill={`${ready.done} of ${ready.total}`} onPress={() => router.push("/ingredients")} />}
      <LinkCard title="Hygiene checklist" note={upvas ? "Includes separate upvas utensils" : "Before you start cooking"} pill={upvas ? "0 of 6" : `${checks.done} of ${checks.total}`} onPress={() => router.push("/hygiene")} />
      {upvas ? null : <LinkCard title="Recipe and quantities" note="Serves 3 · 45 min" pill="Open" tone="green" onPress={() => router.push("/recipe")} />}
      {upvas ? null : <View style={{ marginTop: 10 }}><Button tone="white" label="Finish visit" onPress={() => router.push("/finish")} /></View>}
    </Page>
  );
}
