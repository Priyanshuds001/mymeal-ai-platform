import { useState } from "react";
import { Pressable, View } from "react-native";
import { Button, Card, Message, Page } from "../components";
import { EXAMPLE, Row, Small } from "../account-ui";
import { Dark, Header, Pill } from "../visit-ui";
import { Icon } from "../icons";
import { Text } from "../ui";

const HISTORY: [string, "Paid" | "Processing"][] = [["1 Dec", "Paid"], ["24 Nov", "Paid"], ["17 Nov", "Processing"]];

/** Board 55, Payouts. No bank details are asked for or stored here. */
export default function Payouts() {
  const [note, setNote] = useState<string | null>(null);
  return (
    <Page>
      <Header title="Payouts" />
      <Message text={note ?? EXAMPLE} />
      <Dark>
        <Text style={{ fontSize: 12, color: "#B9BDD0" }}>Next payout</Text>
        <Text style={{ fontSize: 26, fontWeight: "800", color: "#fff" }}>[amount]</Text>
        <Text style={{ fontSize: 12, color: "#B9BDD0" }}>On [date] · after visits are confirmed served</Text>
      </Dark>
      <Card>
        <Row icon="card" tint="#EAF5D8" title="Bank account" note="•••• 4321 · verified" end={<Button tone="white" label="Change" onPress={() => setNote("Changing bank details is not switched on yet.")} />} />
      </Card>
      <Card>
        <Small>Payout history</Small>
        {HISTORY.map(([date, state]) => (
          <Row key={date} title={date} note="[amount]" end={
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Pill text={state} tone={state === "Paid" ? "green" : "amber"} />
              <Pressable accessibilityRole="button" accessibilityLabel={`Download statement for ${date}`} hitSlop={12} onPress={() => setNote("Statements are not switched on yet.")}>
                <Icon name="download" size={18} />
              </Pressable>
            </View>
          } />
        ))}
      </Card>
    </Page>
  );
}
