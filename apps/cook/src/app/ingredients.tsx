import { useState } from "react";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { Button, Card, Message, Page } from "../components";
import { INGREDIENTS } from "../sample";
import { useVisit } from "../visit-state";
import { EXAMPLE, Header, Pill, Round, Tick, Warning } from "../visit-ui";
import { Text } from "../ui";
import { colors } from "../theme";

/** Board 45, Ingredients for the visit. */
export default function Ingredients() {
  const router = useRouter();
  const [visit, tick] = useVisit();
  const [day, setDay] = useState<"Today" | "Tomorrow">("Today");
  const [note, setNote] = useState<string | null>(null);
  return (
    <Page footer={
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}><Button tone="white" label="Tell customer" onPress={() => setNote("Messaging the customer is not switched on yet.")} /></View>
        <View style={{ flex: 1 }}><Button label="Confirm list" onPress={() => router.back()} /></View>
      </View>
    }>
      <Header title="Ingredients" right={<Round icon="plan" label="Recipe" onPress={() => router.push("/recipe")} />} />
      <Message text={note ?? EXAMPLE} />
      <View style={{ flexDirection: "row", backgroundColor: "#E4E6EE", borderRadius: 22, padding: 4 }}>
        {(["Today", "Tomorrow"] as const).map((d) => (
          <Pressable key={d} accessibilityRole="tab" accessibilityState={{ selected: day === d }} onPress={() => setDay(d)} style={{ flex: 1, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: day === d ? colors.card : "transparent" }}>
            <Text style={{ fontSize: 13, fontWeight: "700", color: day === d ? colors.text : colors.muted }}>{d}</Text>
          </Pressable>
        ))}
      </View>
      {day === "Today" ? (
        <Card>
          <Text style={{ fontSize: 12, fontWeight: "700", color: colors.muted, textTransform: "uppercase" }}>Lunch today · Baner</Text>
          {INGREDIENTS.map(([name, amount]) => <Tick key={name} strike label={name} right={amount} on={visit.ingredients.includes(name)} onPress={() => tick("ingredients", name)} />)}
        </Card>
      ) : (
        <Card><Text style={{ fontSize: 13, color: colors.muted }}>The example has no list for tomorrow.</Text></Card>
      )}
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>Bought by</Text>
            <Text style={{ fontSize: 12, color: colors.muted }}>Customer buys. You confirm what is in the kitchen.</Text>
          </View>
          <Pill text="Customer" tone="green" />
        </View>
      </Card>
      <Warning tone="amber" bold="Need to swap something?" text="Tell the customer. We suggest a safe substitute and recheck allergies before you use it." />
    </Page>
  );
}
