import { useState } from "react";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { Button, Card, Message, Page } from "../components";
import { EXAMPLE } from "../account-ui";
import { Dark, Header, Round } from "../visit-ui";
import { Text } from "../ui";
import { colors } from "../theme";

const ITEMS: [string, string][] = [["Cooking oil", "500 ml"], ["Whole wheat atta", "2 kg"], ["Paneer", "900 g"], ["Rock salt", "2 tsp"], ["Onion", "1.2 kg"]];
const STATES: [string, string][] = [["In stock", colors.limeDark], ["Low", "#F5A623"], ["Out", "#E5392F"]];

/** Board 69, Check stock before cooking. */
export default function StockCheck() {
  const router = useRouter();
  const [stock, setStock] = useState<Record<string, string>>({ "Cooking oil": "Low", "Whole wheat atta": "Low", Paneer: "Out", "Rock salt": "Out", Onion: "In stock" });
  const [note, setNote] = useState<string | null>(null);
  return (
    <Page footer={<><Message text={note} /><Button label="Save stock check" onPress={() => setNote("Saving is not switched on yet. The customer cannot see this.")} /></>}>
      <Header title="Check stock" right={<Round icon="close" label="Close" onPress={() => (router.canGoBack() ? router.back() : router.replace("/today"))} />} />
      <Message text={EXAMPLE} />
      <Dark>
        <Text style={{ fontSize: 14, fontWeight: "800", color: "#fff" }}>Kitchen check · #H-2041</Text>
        <Text style={{ fontSize: 12, color: "#B9BDD0" }}>Tap what is in the kitchen before you start. The customer will see this in their Pantry once saving is switched on.</Text>
      </Dark>
      <Card>
        {ITEMS.map(([item, need]) => (
          <View key={item} style={{ paddingVertical: 8 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 6 }}>
              <Text style={{ fontSize: 13, fontWeight: "800", color: colors.text }}>{item}</Text>
              <Text style={{ fontSize: 12, color: colors.muted }}>needs {need}</Text>
            </View>
            <View style={{ flexDirection: "row", gap: 6 }}>
              {STATES.map(([state, color]) => {
                const on = stock[item] === state;
                return (
                  <Pressable key={state} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${item}: ${state}`} onPress={() => { setNote(null); setStock((s) => ({ ...s, [item]: state })); }}
                    style={{ flex: 1, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: on ? color : colors.card, borderWidth: 1, borderColor: on ? color : colors.borderStrong }}>
                    <Text style={{ fontSize: 12, fontWeight: "800", color: on ? "#fff" : colors.text }}>{state}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
      </Card>
    </Page>
  );
}
