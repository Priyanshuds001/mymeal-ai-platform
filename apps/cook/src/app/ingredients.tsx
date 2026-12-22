import { useState } from "react";
import { Pressable, View } from "react-native";
import { Redirect, useRouter } from "expo-router";
import { amount, title } from "@core/cook/visit";
import { Button, Card, Message, Page } from "../components";
import { useVisit } from "../visit-state";
import { Header, Pill, Round, Tick, Warning } from "../visit-ui";
import { Text } from "../ui";
import { colors } from "../theme";

/** Board 45, Ingredients for the visit. */
export default function Ingredients() {
  const router = useRouter();
  const [visit, tick] = useVisit();
  const [day, setDay] = useState<"Today" | "Tomorrow">("Today");
  const [note, setNote] = useState<string | null>(null);
  const meal = visit.visit;
  if (!meal) return <Redirect href="/today" />;
  return (
    <Page footer={
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}><Button tone="white" label="Tell customer" onPress={() => setNote("Messaging the customer is not switched on yet.")} /></View>
        <View style={{ flex: 1 }}><Button label="Confirm list" onPress={() => router.back()} /></View>
      </View>
    }>
      <Header title="Ingredients" right={<Round icon="plan" label="Recipe" onPress={() => router.push("/recipe")} />} />
      <Message text={note} />
      <View style={{ flexDirection: "row", backgroundColor: "#E4E6EE", borderRadius: 22, padding: 4 }}>
        {(["Today", "Tomorrow"] as const).map((d) => (
          <Pressable key={d} accessibilityRole="tab" accessibilityState={{ selected: day === d }} onPress={() => setDay(d)} style={{ flex: 1, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: day === d ? colors.card : "transparent" }}>
            <Text style={{ fontSize: 13, fontWeight: "700", color: day === d ? colors.text : colors.muted }}>{d}</Text>
          </Pressable>
        ))}
      </View>
      {day === "Today" ? (
        <Card>
          <Text style={{ fontSize: 12, fontWeight: "700", color: colors.muted, textTransform: "uppercase" }}>{title(meal.slot)} today{meal.area ? ` · ${meal.area}` : ""}</Text>
          {meal.ingredients.map((i) => <Tick key={i.id} strike label={i.name} right={amount(i.grams)} on={visit.ingredients.includes(i.id)} onPress={() => tick("ingredients", i.id)} />)}
        </Card>
      ) : (
        <Card><Text style={{ fontSize: 13, color: colors.muted }}>Tomorrow's list opens with tomorrow's visit.</Text></Card>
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
      <Warning tone="amber" bold="Need to swap something?" text="Tell the customer before you use anything else. Suggested substitutes are not switched on yet." />
    </Page>
  );
}
