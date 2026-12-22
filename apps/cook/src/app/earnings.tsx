import { View } from "react-native";
import { useRouter } from "expo-router";
import { Card, Message, Page } from "../components";
import { EXAMPLE, Row, Small, TabHeader } from "../account-ui";
import { Dark, TabBar } from "../visit-ui";
import { Text } from "../ui";
import { colors } from "../theme";

const WEEKS = [9, 10, 11, 6];
const amount = <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>[amount]</Text>;

/** Board 54, Earnings. Pay amounts are not decided, so the design's placeholders stay. */
export default function Earnings() {
  const router = useRouter();
  return (
    <Page footer={<TabBar active="Earnings" />}>
      <TabHeader small="Your pay" title="Earnings" icon="card" label="Payouts" onPress={() => router.push("/payouts")} />
      <Message text={EXAMPLE} />
      <Dark>
        <Text style={{ fontSize: 12, color: "#B9BDD0" }}>December so far</Text>
        <Text style={{ fontSize: 28, fontWeight: "800", color: "#fff" }}>[amount]</Text>
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 4 }}>
          <Text style={{ fontSize: 12, color: "#fff" }}>36 visits · 2 homes</Text>
          <Text style={{ fontSize: 12, color: "#fff" }}>Next payout [date]</Text>
        </View>
      </Dark>
      <Card>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>Visits per week</Text>
          <Text style={{ fontSize: 12, color: colors.muted }}>December</Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 18, height: 90, marginTop: 10, paddingHorizontal: 10 }}>
          {WEEKS.map((n, i) => (
            <View key={i} accessible accessibilityLabel={`Week ${i + 1}: ${n} visits`} style={{ flex: 1, alignItems: "center" }}>
              <Text style={{ fontSize: 11, fontWeight: "800", color: colors.text }}>{n}</Text>
              <View style={{ width: 28, height: n * 5, borderRadius: 8, backgroundColor: i === 3 ? "#B4B9CB" : colors.lime }} />
              <Text style={{ fontSize: 11, color: colors.muted }}>W{i + 1}</Text>
            </View>
          ))}
        </View>
      </Card>
      <Card>
        <Small>Recent days</Small>
        <Row title="Wed 16 Dec" note="Baner, Kothrud · 4 visits" end={amount} />
        <Row title="Tue 15 Dec" note="Baner, Kothrud · 4 visits" end={amount} />
        <Row title="Mon 14 Dec" note="Baner · 2 visits" end={amount} />
      </Card>
    </Page>
  );
}
