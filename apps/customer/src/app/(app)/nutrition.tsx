import { Screen } from "../../components";
import { colors } from "../../theme";
import { Text } from "../../ui";

/** Placeholder for the design's Nutrition tab. It is built in spec 009 part C, after what was eaten can be confirmed, so there is nothing real to chart yet. */
export default function Nutrition() {
  return (
    <Screen title="Nutrition" header="tab">
      <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text, marginTop: 20 }}>Coming soon</Text>
      <Text style={{ fontSize: 13, color: colors.muted, marginTop: 6 }}>Your calories, nutrients and score will show here once you can confirm what you ate.</Text>
    </Screen>
  );
}
