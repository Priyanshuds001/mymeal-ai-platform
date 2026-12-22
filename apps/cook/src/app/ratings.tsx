import { View } from "react-native";
import { Card, Message, Page } from "../components";
import { EXAMPLE, Small, Tags } from "../account-ui";
import { Header } from "../visit-ui";
import { Text } from "../ui";
import { colors } from "../theme";

const SPREAD = [82, 14, 3, 1, 0];
const REVIEWS: [string, string, string[]][] = [
  ["Household #H-1988", "Tasty and always on time", ["On time", "Clean kitchen"]],
  ["Household #H-2012", "Careful about the allergy rules", ["Followed the recipe"]],
];

/** Board 57, Ratings and reviews. */
export default function Ratings() {
  return (
    <Page>
      <Header title="Ratings and reviews" />
      <Message text={EXAMPLE} />
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
          <View style={{ alignItems: "center" }}>
            <Text style={{ fontSize: 34, fontWeight: "800", color: colors.text }}>4.8</Text>
            <Text style={{ fontSize: 11, color: colors.muted }}>126 reviews</Text>
          </View>
          <View style={{ flex: 1 }}>
            {SPREAD.map((share, i) => (
              <View key={i} accessible accessibilityLabel={`${5 - i} stars: ${share} percent`} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Text style={{ width: 8, fontSize: 11, color: colors.text }}>{5 - i}</Text>
                <View style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: colors.track }}><View style={{ width: `${share}%`, height: 5, borderRadius: 3, backgroundColor: "#F5A623" }} /></View>
              </View>
            ))}
          </View>
        </View>
      </Card>
      <View style={{ flexDirection: "row", gap: 6 }}>
        {[["4.8", "Taste"], ["4.9", "Hygiene"], ["4.7", "On time"], ["4.8", "Consistent"]].map(([n, what]) => (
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
        {REVIEWS.map(([home, words, tags]) => (
          <View key={home} style={{ paddingVertical: 8 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={{ fontSize: 12, color: colors.muted }}>{home}</Text>
              <Text accessibilityLabel="5 out of 5 stars" style={{ fontSize: 12, color: "#F5A623" }}>★★★★★</Text>
            </View>
            <Text style={{ fontSize: 14, color: colors.text, marginVertical: 4 }}>{words}</Text>
            <Tags items={tags} />
          </View>
        ))}
      </Card>
      <Text style={{ fontSize: 11, color: colors.muted, textAlign: "center", marginTop: 10 }}>Reviews show household numbers, not names.</Text>
    </Page>
  );
}
