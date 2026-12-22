import { View } from "react-native";
import { Card, Message, Page } from "../components";
import { Small, Tags } from "../account-ui";
import { shares } from "@core/cook/schedule";
import { readRatings, useCook } from "../cook-data";
import { Header } from "../visit-ui";
import { Text } from "../ui";
import { colors } from "../theme";

const TAGS: Record<string, string> = { on_time: "On time", clean_kitchen: "Clean kitchen", followed_recipe: "Followed the recipe" };

/** Board 57, Ratings and reviews. */
export default function Ratings() {
  const { data, error, loading } = useCook(readRatings);
  const spread = shares(data?.stars ?? [0, 0, 0, 0, 0]);
  return (
    <Page>
      <Header title="Ratings and reviews" />
      <Message text={error ?? (loading ? "Loading your ratings…" : null)} />
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
          <View style={{ alignItems: "center" }}>
            <Text style={{ fontSize: 34, fontWeight: "800", color: colors.text }}>{data?.average ?? "–"}</Text>
            <Text style={{ fontSize: 11, color: colors.muted }}>{data?.count ?? 0} review{data?.count === 1 ? "" : "s"}</Text>
          </View>
          <View style={{ flex: 1 }}>
            {spread.map((share, i) => (
              <View key={i} accessible accessibilityLabel={`${5 - i} stars: ${share} percent`} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Text style={{ width: 8, fontSize: 11, color: colors.text }}>{5 - i}</Text>
                <View style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: colors.track }}><View style={{ width: `${share}%`, height: 5, borderRadius: 3, backgroundColor: "#F5A623" }} /></View>
              </View>
            ))}
          </View>
        </View>
      </Card>
      <View style={{ flexDirection: "row", gap: 6 }}>
        {[[String(data?.taste ?? "–"), "Taste"], ["–", "Hygiene"], ["–", "On time"], ["–", "Consistent"]].map(([n, what]) => (
          <View key={what} style={{ flex: 1 }}>
            <Card>
              <Text style={{ fontSize: 15, fontWeight: "800", color: colors.text, textAlign: "center" }}>{n}</Text>
              <Text style={{ fontSize: 10, color: colors.muted, textAlign: "center" }}>{what}</Text>
            </Card>
          </View>
        ))}
      </View>
      <Card>
        <Small>Recent reviews</Small>
        {data?.recent.map((r, i) => (
          <View key={i} style={{ paddingVertical: 8 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={{ fontSize: 12, color: colors.muted }}>Household #{r.code}</Text>
              <Text accessibilityLabel={`${r.stars} out of 5 stars`} style={{ fontSize: 12, color: "#F5A623" }}>{"★".repeat(r.stars)}</Text>
            </View>
            <Tags items={r.tags.map((t) => TAGS[t] ?? t)} />
          </View>
        ))}
        {data && !data.recent.length ? <Text style={{ fontSize: 13, color: colors.muted }}>No reviews yet.</Text> : null}
      </Card>
      <Text style={{ fontSize: 11, color: colors.muted, textAlign: "center", marginTop: 10 }}>Reviews show household numbers, not names.</Text>
    </Page>
  );
}
