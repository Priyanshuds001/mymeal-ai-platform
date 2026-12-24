import { Pressable, View } from "react-native";
import { Redirect, useRouter } from "expo-router";
import { amount, readyCount } from "@core/cook/visit";
import { Card, Page } from "../components";
import { useVisit } from "../visit-state";
import { Dark, Header, Pill, Plate, Round, Tick, Warning } from "../visit-ui";
import { Text } from "../ui";
import { colors } from "../theme";

/** Board 43, Recipe and prep. */
export default function Recipe() {
  const router = useRouter();
  const [state, tick] = useVisit();
  const visit = state.visit;
  if (!visit?.recipe) return <Redirect href="/today" />;
  const recipe = visit.recipe;
  const ready = readyCount(visit.ingredients.map((i) => i.id), state.ingredients);
  const method = (recipe.method ?? "").split(/\n+/).map((s) => s.trim()).filter(Boolean);
  return (
    <Page footer={
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Pressable accessibilityRole="link" onPress={() => router.push("/ingredients")} style={{ flex: 1, minHeight: 44, justifyContent: "center" }}>
          <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>{ready.left ? `${ready.left} items still to confirm` : "Everything is ready"}</Text>
          <Text style={{ fontSize: 12, color: colors.muted }}>Open the ingredient list</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => router.back()} style={{ height: 52, paddingHorizontal: 22, borderRadius: 26, backgroundColor: colors.ink, justifyContent: "center" }}>
          <Text style={{ fontSize: 14, fontWeight: "700", color: "#fff" }}>Back to visit</Text>
        </Pressable>
      </View>
    }>
      <Header title="Recipe" right={<Round icon="bell" tone="yellow" label="Notifications" onPress={() => router.push("/notifications")} />} />
      <Dark>
        <View style={{ flexDirection: "row", gap: 14, alignItems: "center" }}>
          <View style={{ width: 88, height: 88, borderRadius: 24, backgroundColor: "#1C2036", alignItems: "center", justifyContent: "center" }}><Plate size={64} dish={recipe.name} /></View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 22, fontWeight: "800", color: "#fff" }}>{recipe.name}</Text>
            <Text style={{ fontSize: 12, color: "#B9BDD0", marginBottom: 6 }}>{recipe.oil === "low" ? "Low oil" : "Regular oil"} · {recipe.spice} spice{recipe.packed ? " · packed" : ""}</Text>
            <View style={{ flexDirection: "row", gap: 6 }}><Pill text={`Serves ${visit.eaters.length}`} tone="green" />{recipe.minutes ? <Pill text={`${recipe.minutes} min`} tone="dark" /> : null}</View>
          </View>
        </View>
      </Dark>
      {visit.avoid.length ? <Warning tone="red" bold={`Allergy: ${visit.avoid.join(", ")}.`} text="Separate utensils, no shared oil." /> : null}
      {recipe.prep ? <Warning tone="amber" bold="Prepare ahead." text={recipe.prep} /> : null}
      <Card>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Text style={{ fontSize: 16, fontWeight: "800", color: colors.text }}>Ingredients</Text>
          <Text style={{ fontSize: 12, color: colors.muted }}>{ready.done} of {ready.total} ready</Text>
        </View>
        {visit.ingredients.map((i) => <Tick key={i.id} label={i.name} right={amount(i.grams)} on={state.ingredients.includes(i.id)} onPress={() => tick("ingredients", i.id)} />)}
      </Card>
      <Card>
        <Text style={{ fontSize: 16, fontWeight: "800", color: colors.text, marginBottom: 4 }}>Method</Text>
        {method.length ? method.map((step, i) => (
          <View key={`${i}-${step}`} style={{ flexDirection: "row", gap: 10, alignItems: "center", paddingVertical: 4 }}>
            <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: colors.limeTint, alignItems: "center", justifyContent: "center" }}><Text style={{ fontSize: 11, fontWeight: "800", color: "#3F7A0A" }}>{i + 1}</Text></View>
            <Text style={{ flex: 1, fontSize: 13, color: colors.text }}>{step}</Text>
          </View>
        )) : <Text style={{ fontSize: 13, color: colors.muted }}>No steps have been written for this recipe.</Text>}
      </Card>
    </Page>
  );
}
