import { View } from "react-native";
import { Card, Message, Page } from "../components";
import { Small } from "../account-ui";
import { readReadyItems, useCook } from "../cook-data";
import { Header, Pill } from "../visit-ui";
import { Text } from "../ui";
import { colors } from "../theme";

const NOW: Record<string, string> = { full: "in stock", half: "half", low: "low", almost_gone: "almost gone", finished: "out" };

/** The stock list: what each home says it has bought, and whether it is a refill or new (spec 011 AC-GRO-05). Item names and amounts only. */
export default function ReadyItems() {
  const { data, error, loading } = useCook(readReadyItems);
  return (
    <Page>
      <Header title="Stock list" />
      <Message text={error ?? (loading ? "Loading…" : data && !data.length ? "No home has sent a list in the last 7 days." : null)} />
      {data?.map((home) => (
        <Card key={home.code}>
          <Small>{[home.name, home.code].filter(Boolean).join(" · ")}</Small>
          {home.items.map((i) => (
            <View key={i.name} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text }}>{i.name}</Text>
                <Text style={{ fontSize: 12, color: colors.muted }}>{i.grams > 0 ? `${Math.round(i.grams)} g` : "Topped up"}{i.level ? ` · now ${NOW[i.level] ?? i.level}` : ""}</Text>
              </View>
              {i.refill === undefined ? null : <Pill text={i.refill ? "Refilled" : "Bought new"} tone={i.refill ? "green" : "amber"} />}
            </View>
          ))}
        </Card>
      ))}
    </Page>
  );
}
