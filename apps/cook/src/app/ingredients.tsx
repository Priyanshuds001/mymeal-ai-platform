import { useState } from "react";
import { Pressable, View } from "react-native";
import { Redirect, useRouter } from "expo-router";
import { amount, title } from "@core/cook/visit";
import { Button, Card, Message, Page } from "../components";
import { useVisit } from "../visit-state";
import { confirmIngredients, readReadyItems, useCook } from "../cook-data";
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
  const [busy, setBusy] = useState(false);
  const { data: ready } = useCook(readReadyItems);
  const bought = ready?.find((h) => h.code === meal?.code);
  if (!meal) return <Redirect href="/today" />;
  const confirm = async () => {
    const used = meal.ingredients.filter((i) => visit.ingredients.includes(i.id)).map((i) => i.id);
    if (!used.length) return setNote("Tick the items you are using first.");
    if (busy) return;
    setBusy(true);
    const r = await confirmIngredients(meal.mealId, used);
    setBusy(false);
    if (!r.ok) return setNote(r.message);
    router.replace("/stock-check");
  };
  return (
    <Page footer={<><Message text={note} /><Button label={busy ? "Saving…" : "Confirm list"} onPress={() => void confirm()} /></>}>
      <Header title="Ingredients" right={<Round icon="plan" label="Recipe" onPress={() => router.push("/recipe")} />} />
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
            <Text style={{ fontSize: 12, color: colors.muted }}>{bought ? "What the home has bought" : "The home has not sent a list of bought items yet."}</Text>
          </View>
          <Pill text="Customer" tone="green" />
        </View>
        {bought?.items.map((i) => (
          <View key={i.name} style={{ flexDirection: "row", justifyContent: "space-between", paddingTop: 8 }}>
            <Text style={{ fontSize: 13, color: colors.text }}>✓ {i.name}</Text>
            <Text style={{ fontSize: 13, fontWeight: "800", color: colors.text }}>{i.grams ? amount(i.grams) : "Topped up"}</Text>
          </View>
        ))}
      </Card>
      <Warning tone="amber" bold="Need to swap something?" text="Ask the admin team before you use anything else. Suggested substitutes are not switched on yet." />
    </Page>
  );
}
