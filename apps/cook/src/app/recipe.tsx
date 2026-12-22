import { useState } from "react";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { readyCount } from "@core/cook/visit";
import { Card, Message, Page } from "../components";
import { INGREDIENTS, METHOD } from "../sample";
import { useVisit } from "../visit-state";
import { Dark, EXAMPLE, Header, Pill, Plate, Round, Tick, Warning } from "../visit-ui";
import { Text } from "../ui";
import { colors } from "../theme";

/** Board 43, Recipe and prep. */
export default function Recipe() {
  const router = useRouter();
  const [visit, tick] = useVisit();
  const [note, setNote] = useState<string | null>(null);
  const ready = readyCount(INGREDIENTS.map(([n]) => n), visit.ingredients);
  return (
    <Page footer={
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Pressable accessibilityRole="link" onPress={() => router.push("/ingredients")} style={{ flex: 1, minHeight: 44, justifyContent: "center" }}>
          <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>{ready.left ? `${ready.left} items still to confirm` : "Everything is ready"}</Text>
          <Text style={{ fontSize: 12, color: colors.muted }}>Open the ingredient list</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => setNote("Recording the start time is not switched on yet.")} style={{ height: 52, paddingHorizontal: 22, borderRadius: 26, backgroundColor: colors.ink, justifyContent: "center" }}>
          <Text style={{ fontSize: 14, fontWeight: "700", color: "#fff" }}>Start preparing</Text>
        </Pressable>
      </View>
    }>
      <Header title="Recipe" right={<Round icon="bell" tone="yellow" label="Notifications" onPress={() => setNote("Notifications are not built yet.")} />} />
      <Message text={note ?? EXAMPLE} />
      <Dark>
        <View style={{ flexDirection: "row", gap: 14, alignItems: "center" }}>
          <View style={{ width: 88, height: 88, borderRadius: 24, backgroundColor: "#1C2036", alignItems: "center", justifyContent: "center" }}><Plate size={64} /></View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 22, fontWeight: "800", color: "#fff" }}>Paneer bhurji</Text>
            <Text style={{ fontSize: 12, color: "#B9BDD0", marginBottom: 6 }}>With 6 multigrain roti and kachumber</Text>
            <View style={{ flexDirection: "row", gap: 6 }}><Pill text="Serves 3" tone="green" /><Pill text="45 min" tone="dark" /></View>
          </View>
        </View>
      </Dark>
      <Warning tone="red" bold="No peanuts." text="Separate utensils, no shared oil." />
      <Card>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Text style={{ fontSize: 16, fontWeight: "800", color: colors.text }}>Ingredients</Text>
          <Text style={{ fontSize: 12, color: colors.muted }}>{ready.done} of {ready.total} ready</Text>
        </View>
        {INGREDIENTS.map(([name, amount]) => <Tick key={name} label={name} right={amount} on={visit.ingredients.includes(name)} onPress={() => tick("ingredients", name)} />)}
      </Card>
      <Card>
        <Text style={{ fontSize: 16, fontWeight: "800", color: colors.text, marginBottom: 4 }}>Method</Text>
        {METHOD.map((step, i) => (
          <View key={step} style={{ flexDirection: "row", gap: 10, alignItems: "center", paddingVertical: 4 }}>
            <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: colors.limeTint, alignItems: "center", justifyContent: "center" }}><Text style={{ fontSize: 11, fontWeight: "800", color: "#3F7A0A" }}>{i + 1}</Text></View>
            <Text style={{ flex: 1, fontSize: 13, color: colors.text }}>{step}</Text>
          </View>
        ))}
      </Card>
    </Page>
  );
}
