import { useState } from "react";
import { View } from "react-native";
import { Button, Card, Message, Page } from "../components";
import { EXAMPLE, Header, Plate, Round, Warning } from "../visit-ui";
import { Text } from "../ui";
import { colors } from "../theme";

/** Board 47, Recipe changed. */
export default function Changed() {
  const [note, setNote] = useState<string | null>(null);
  const reply = () => setNote("Sending your answer is not switched on yet.");
  return (
    <Page footer={
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}><Button tone="white" label="I cannot do this" onPress={reply} /></View>
        <View style={{ flex: 1 }}><Button label="Accept change" onPress={reply} /></View>
      </View>
    }>
      <Header title="Recipe changed" right={<Round icon="bell" tone="yellow" label="Notifications" onPress={() => setNote("Notifications are not built yet.")} />} />
      <Message text={note ?? EXAMPLE} />
      <Warning tone="amber" bold="The customer changed the dinner recipe." text="Please accept within [time] because the visit is in less than 24 hours." />
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Plate size={44} />
          <View>
            <Text style={{ fontSize: 12, color: colors.muted }}>Dinner · 6:30 pm · Kothrud</Text>
            <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text }}>Dinner for 2</Text>
          </View>
        </View>
      </Card>
      <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
        {[["Before", "Dal palak, jeera rice, raita", "#E9EBF2"], ["After", "Dal palak, 2 jowar roti, raita", colors.limeTint]].map(([when, what, bg]) => (
          <View key={when} style={{ flex: 1, backgroundColor: bg, borderRadius: 18, padding: 12 }}>
            <Text style={{ fontSize: 11, fontWeight: "700", color: colors.muted, textTransform: "uppercase" }}>{when}</Text>
            <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text }}>{what}</Text>
          </View>
        ))}
      </View>
      <Card>
        <Text style={{ fontSize: 12, fontWeight: "700", color: colors.muted, textTransform: "uppercase", marginBottom: 4 }}>What changes in the kitchen</Text>
        {[["Jowar flour", "+ 120 g"], ["Basmati rice", "− 150 g"], ["Cooking time", "Same, 35 min"]].map(([what, by]) => (
          <View key={what} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 6 }}>
            <Text style={{ fontSize: 13, color: colors.muted }}>{what}</Text>
            <Text style={{ fontSize: 13, fontWeight: "800", color: colors.text }}>{by}</Text>
          </View>
        ))}
      </Card>
      <Warning tone="green" bold="Allergy check passed." text="No peanuts or shellfish. Special prep still applies." />
    </Page>
  );
}
