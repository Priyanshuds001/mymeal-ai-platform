import { useState } from "react";
import { Pressable, View } from "react-native";
import { Redirect, useRouter } from "expo-router";
import { amount } from "@core/cook/visit";
import { Button, Card, Message, Page } from "../components";
import { readHomeStock, saveStockCheck, useCook } from "../cook-data";
import { useVisit } from "../visit-state";
import { Dark, Header, Round } from "../visit-ui";
import { Text } from "../ui";
import { colors } from "../theme";

const STATES: [string, string][] = [["In stock", colors.limeDark], ["Low", "#F5A623"], ["Out", "#E5392F"]];

/** Board 69, Check stock before cooking. */
export default function StockCheck() {
  const router = useRouter();
  const [{ visit }] = useVisit();
  const [stock, setStock] = useState<Record<string, string>>({});
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { data: home, error } = useCook(async () => (visit ? readHomeStock(visit.mealId) : { ok: true as const, data: [] }), visit?.mealId ?? "");
  if (!visit) return <Redirect href="/today" />;
  const of = (id: string) => home?.find((h) => h.id === id);
  const save = async () => {
    const levels = Object.entries(stock).map(([item, level]) => ({ item, level }));
    if (!levels.length) return setNote("Mark at least one item.");
    if (busy) return;
    setBusy(true);
    const r = await saveStockCheck(visit.mealId, levels);
    setBusy(false);
    if (!r.ok) return setNote(r.message);
    router.navigate(`/visit/${visit.mealId}`);
  };
  return (
    <Page footer={<><Message text={note} /><Button label={busy ? "Saving…" : "Save stock check"} onPress={() => void save()} /></>}>
      <Header title="Check stock" right={<Round icon="close" label="Close" onPress={() => (router.canGoBack() ? router.back() : router.replace("/today"))} />} />
      <Dark>
        <Text style={{ fontSize: 13, fontWeight: "700", color: "#fff" }}>Kitchen check · #{visit.code}</Text>
        <Text style={{ fontSize: 12, color: "#B9BDD0", marginTop: 4 }}>Tap what is in the kitchen before you start. The family sees this in their Pantry.</Text>
      </Dark>
      <Message text={error ?? null} />
      {home?.some((h) => h.usedToday > 0) ? (
        <Card>
          <Text style={{ fontSize: 12, fontWeight: "700", color: colors.muted, textTransform: "uppercase", marginBottom: 4 }}>Used today</Text>
          {home.filter((h) => h.usedToday > 0).map((h) => (
            <View key={h.id} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 5, gap: 8 }}>
              <Text style={{ flex: 1, fontSize: 13, fontWeight: "700", color: colors.text }}>{h.name}</Text>
              <Text style={{ fontSize: 12, color: colors.muted }}>used {amount(h.usedToday)}</Text>
              <Text style={{ fontSize: 12, fontWeight: "800", color: h.left === 0 ? "#C4281F" : colors.text }}>{h.left == null ? "left: not known" : `${amount(h.left)} left`}</Text>
            </View>
          ))}
        </Card>
      ) : null}
      <Card>
        {visit.ingredients.map((i) => (
          <View key={i.id} style={{ paddingVertical: 8 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text }}>{i.name}</Text>
              <Text style={{ fontSize: 12, color: colors.muted }}>needs {amount(i.grams)}{of(i.id)?.left != null ? ` · ${amount(of(i.id)!.left!)} left` : ""}</Text>
            </View>
            <View style={{ flexDirection: "row", gap: 6, marginTop: 6 }}>
              {STATES.map(([state, color]) => {
                const on = stock[i.id] === state;
                return (
                  <Pressable key={state} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${i.name}: ${state}`} onPress={() => { setNote(null); setStock((s) => ({ ...s, [i.id]: state })); }}
                    style={{ flex: 1, minHeight: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: on ? color : colors.border, backgroundColor: on ? color : colors.card }}>
                    <Text style={{ fontSize: 12, fontWeight: "700", color: on ? "#fff" : colors.text }}>{state}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
        {visit.ingredients.length ? null : <Text style={{ fontSize: 13, color: colors.muted }}>This meal has no ingredient list.</Text>}
      </Card>
    </Page>
  );
}
