import { useState } from "react";
import { Pressable, View } from "react-native";
import { missingToServe } from "@core/cook/visit";
import { Button, Card, Message, Page } from "../components";
import { useVisit } from "../visit-state";
import { Dark, EXAMPLE, Header, Pill, Round, Tick } from "../visit-ui";
import { Text, TextInput } from "../ui";
import { colors } from "../theme";

const STAGES = ["Accepted", "Preparing", "Prepared", "Served"];

/** Board 48, Finish visit (AC-COOK-38). */
export default function Finish() {
  const [visit, tick] = useVisit();
  const [text, setText] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const serve = () => {
    const missing = missingToServe(visit.serve);
    setNote(missing.length ? `Please confirm ${missing.join(", ")}.` : "Everything is confirmed, but marking a meal as served is not switched on yet. Nothing was sent.");
  };
  const row = (key: string, label: string, sub: string) => <Tick label={label} note={sub} on={visit.serve.includes(key)} onPress={() => tick("serve", key)} />;
  return (
    <Page footer={<><Message text={note} /><Button label="Mark as served" onPress={serve} /></>}>
      <Header title="Finish visit" />
      <Message text={EXAMPLE} />
      <Dark>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={{ fontSize: 12, color: "#B9BDD0" }}>Lunch for 3 · Baner</Text>
          <Pill text="Prepared" tone="green" />
        </View>
        <View style={{ flexDirection: "row", gap: 6, marginTop: 10 }}>
          {STAGES.map((s, i) => (
            <View key={s} style={{ flex: 1 }}>
              <Text style={{ fontSize: 11, fontWeight: i === 3 ? "800" : "500", color: i === 3 ? "#fff" : "#B9BDD0", textAlign: "center", marginBottom: 6 }}>{s}</Text>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: i < 3 ? colors.lime : "#262A40" }} />
            </View>
          ))}
        </View>
      </Dark>
      <Card>
        {row("served", "Lunch served at 1:10 pm", "Paneer bhurji, 6 roti, kachumber salad")}
        {row("portions", "Portions measured for 3", "As in the recipe")}
        {row("kitchen", "Kitchen cleaned", "Surfaces, utensils, bin")}
      </Card>
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>Add a photo of the meal</Text>
            <Text style={{ fontSize: 12, color: colors.muted }}>Optional. Helps if there is a complaint</Text>
          </View>
          <Round icon="plan" label="Add a photo" onPress={() => setNote("Adding a photo is not switched on yet.")} />
        </View>
      </Card>
      <TextInput accessibilityLabel="Note for the customer, optional" value={text} onChangeText={setText} multiline maxLength={300} placeholder="Note for the customer (optional)" placeholderTextColor="#9399AE"
        style={{ minHeight: 90, marginTop: 10, borderWidth: 1, borderColor: colors.border, borderRadius: 18, padding: 14, fontSize: 13, color: colors.text, backgroundColor: colors.card, textAlignVertical: "top" }} />
      <Pressable accessibilityRole="button" onPress={() => setNote("Reporting a problem is not switched on yet. Call the admin team.")} style={{ minHeight: 44, alignItems: "center", justifyContent: "center", marginTop: 6 }}>
        <Text style={{ fontSize: 13, fontWeight: "800", color: "#C4281F" }}>Report a problem</Text>
      </Pressable>
    </Page>
  );
}
