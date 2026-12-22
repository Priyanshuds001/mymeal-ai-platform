import { View } from "react-native";
import { useRouter } from "expo-router";
import { Card, Message, Page } from "../components";
import { Row, Small, TabHeader } from "../account-ui";
import { payAmount, weekBars } from "@core/cook/pay";
import { monthName, shortDay } from "@core/cook/schedule";
import { indiaToday, readEarnings, useCook } from "../cook-data";
import { Dark, TabBar } from "../visit-ui";
import { Text } from "../ui";
import { colors } from "../theme";

const FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const date = (iso: string) => `${Number(iso.slice(8))} ${monthName(iso)}`;

/** Board 54, Earnings. Amounts appear only once the admin has set pay per visit. */
export default function Earnings() {
  const router = useRouter();
  const today = indiaToday();
  const { data, error, loading } = useCook(readEarnings);
  const month = FULL[Number((data?.month ?? today).slice(5, 7)) - 1];
  return (
    <Page footer={<TabBar active="Earnings" />}>
      <TabHeader small="Your pay" title="Earnings" icon="card" label="Payouts" onPress={() => router.push("/payouts")} />
      <Message text={error ?? (loading ? "Loading your earnings…" : null)} />
      <Dark>
        <Text style={{ fontSize: 12, color: "#B9BDD0" }}>{month} so far</Text>
        <Text style={{ fontSize: data?.amountPaise == null ? 20 : 28, fontWeight: "800", color: "#fff" }}>{data ? payAmount(data.amountPaise) : "–"}</Text>
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 4 }}>
          <Text style={{ fontSize: 12, color: "#fff" }}>{data ? `${count(data.visits, "visit")} · ${count(data.homes, "home")}` : " "}</Text>
          <Text style={{ fontSize: 12, color: "#fff" }}>{data?.nextPayoutOn ? `Next payout ${date(data.nextPayoutOn)}` : "No payout scheduled"}</Text>
        </View>
      </Dark>
      <Card>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>Visits per week</Text>
          <Text style={{ fontSize: 12, color: colors.muted }}>{month}</Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 18, height: 90, marginTop: 10, paddingHorizontal: 10 }}>
          {weekBars(data?.weeks ?? [0, 0, 0, 0, 0], today).map((w) => (
            <View key={w.label} accessible accessibilityLabel={`${w.label}: ${count(w.visits, "visit")}`} style={{ flex: 1, alignItems: "center" }}>
              <Text style={{ fontSize: 11, fontWeight: "800", color: colors.text }}>{w.visits}</Text>
              <View style={{ width: 28, height: w.height, borderRadius: 8, backgroundColor: w.current ? "#B4B9CB" : colors.lime }} />
              <Text style={{ fontSize: 11, color: colors.muted }}>{w.label}</Text>
            </View>
          ))}
        </View>
      </Card>
      <Card>
        <Small>Recent days</Small>
        {data?.days.map((d) => (
          <Row key={d.day} title={`${shortDay(d.day)} ${monthName(d.day)}`} note={`${d.areas ? `${d.areas} · ` : ""}${count(d.visits, "visit")}`}
            end={<Text style={{ fontSize: d.amountPaise == null ? 12 : 14, fontWeight: "800", color: colors.text }}>{d.amountPaise == null ? "To be set" : payAmount(d.amountPaise)}</Text>} />
        ))}
        {data && !data.days.length ? <Text style={{ fontSize: 13, color: colors.muted }}>No served visits yet.</Text> : null}
      </Card>
    </Page>
  );
}
