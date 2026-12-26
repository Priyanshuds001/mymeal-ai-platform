import { Card, Message, Page } from "../components";
import { Row, Small } from "../account-ui";
import { payAmount } from "@core/cook/pay";
import { monthName } from "@core/cook/schedule";
import { readPayouts, useCook } from "../cook-data";
import { Dark, Header, Pill } from "../visit-ui";
import { Text } from "../ui";
import { colors } from "../theme";

const date = (iso: string) => `${Number(iso.slice(8))} ${monthName(iso)}`;

/** Board 55, Payouts: what the admin has recorded. No bank details are asked for or stored here. */
export default function Payouts() {
  const { data, error, loading } = useCook(readPayouts);
  const next = data?.next;
  return (
    <Page>
      <Header title="Payouts" />
      <Message text={error ?? (loading ? "Loading your payouts…" : null)} />
      <Dark>
        <Text style={{ fontSize: 12, color: "#B9BDD0" }}>Next payout</Text>
        <Text style={{ fontSize: 26, fontWeight: "800", color: "#fff" }}>{next ? payAmount(next.amountPaise) : data ? "None yet" : "–"}</Text>
        <Text style={{ fontSize: 12, color: "#B9BDD0" }}>{next ? `On ${date(next.on)} · after` : "Paid after"} visits are confirmed served</Text>
      </Dark>
      <Card>
        <Row icon="card" tint="#EAF5D8" title="Bank account" note="Not kept in this app. Our team has it." />
      </Card>
      <Card>
        <Small>Payout history</Small>
        {data?.history.map((p) => (
          <Row key={p.id} title={date(p.on)} note={payAmount(p.amountPaise)} end={
            <Pill text={p.status === "paid" ? "Paid" : "Processing"} tone={p.status === "paid" ? "green" : "amber"} />
          } />
        ))}
        {data && !data.history.length ? <Text style={{ fontSize: 13, color: colors.muted }}>No payouts recorded yet.</Text> : null}
      </Card>
    </Page>
  );
}
