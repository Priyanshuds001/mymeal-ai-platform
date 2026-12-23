import { View } from "react-native";
import { Card, Message, Page } from "../components";
import { Small } from "../account-ui";
import { readReadyItems, useCook } from "../cook-data";
import { Header } from "../visit-ui";
import { Text } from "../ui";
import { colors } from "../theme";

/** What each home says it has bought, opened from the cook's notice (spec 011 AC-GRO-05). Item names and amounts only. */
export default function ReadyItems() {
  const { data, error, loading } = useCook(readReadyItems);
  return (
    <Page>
      <Header title="Items ready" />
      <Message text={error ?? (loading ? "Loading…" : data && !data.length ? "No home has sent a list in the last 7 days." : null)} />
      {data?.map((home) => (
        <Card key={home.code}>
          <Small>{[home.name, home.code].filter(Boolean).join(" · ")}</Small>
          {home.items.map((i) => (
            <View key={i.name} style={{ flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 8 }}>
              <Text style={{ flex: 1, fontSize: 14, fontWeight: "700", color: colors.text }}>{i.name}</Text>
              <Text style={{ fontSize: 14, color: colors.muted }}>{i.grams > 0 ? `${Math.round(i.grams)} g` : "Topped up"}</Text>
            </View>
          ))}
        </Card>
      ))}
    </Page>
  );
}
