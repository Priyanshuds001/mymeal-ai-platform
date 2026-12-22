import { useState } from "react";
import { Pressable, View } from "react-native";
import { Button, Card, Message, Page } from "../components";
import { Row, Small } from "../account-ui";
import { payAmount } from "@core/cook/pay";
import { monthName } from "@core/cook/schedule";
import { readPayouts, useCook } from "../cook-data";
import { Dark, Header, Pill } from "../visit-ui";
import { Icon } from "../icons";
import { Text } from "../ui";
import { colors } from "../theme";

const date = (iso: string) => `${Number(iso.slice(8))} ${monthName(iso)}`;

/** Board 55, Payouts: what the admin has recorded. No bank details are asked for or stored here. */
export default function Payouts() {
  const [note, setNote] = useState<string | null>(null);
  const { data, error, loading } = useCook(readPayouts);
  const next = data?.next;
  return (
    <Page>
      <Header title="Payouts" />
      <Message text={note ?? error ?? (loading ? "Loading your payouts…" : null)} />
      <Dark>
        <Text style={{ fontSize: 12, color: "#B9BDD0" }}>Next payout</Text>
        <Text style={{ fontSize: 26, fontWeight: "800", color: "#fff" }}>{next ? payAmount(next.amountPaise) : data ? "None yet" : "–"}</Text>
        <Text style={{ fontSize: 12, color: "#B9BDD0" }}>{next ? `On ${date(next.on)} · after` : "Paid after"} visits are confirmed served</Text>
      </Dark>
      <Card>
        <Row icon="card" tint="#EAF5D8" title="Bank account" note="Not kept in this app" end={<Button tone="white" label="Change" onPress={() => setNote("Bank details are not kept in this app. Speak to the admin team.")} />} />
      </Card>
      <Card>
        <Small>Payout history</Small>
        {data?.history.map((p) => (
          <Row key={p.id} title={date(p.on)} note={payAmount(p.amountPaise)} end={
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Pill text={p.status === "paid" ? "Paid" : "Processing"} tone={p.status === "paid" ? "green" : "amber"} />
              <Pressable accessibilityRole="button" accessibilityLabel={`Download statement for ${date(p.on)}`} hitSlop={12} onPress={() => setNote("Statements are not switched on yet.")}>
                <Icon name="download" size={18} />
              </Pressable>
            </View>
          } />
        ))}
        {data && !data.history.length ? <Text style={{ fontSize: 13, color: colors.muted }}>No payouts recorded yet.</Text> : null}
      </Card>
    </Page>
  );
}
