import { Screen } from "../../components";
import { colors } from "../../theme";
import { Text } from "../../ui";

/** Placeholder for the design's AI assistant (P3). It needs the language-model adapter (spec 005b), which is not built, so it does not pretend to answer. */
export default function Assistant() {
  return (
    <Screen title="AI assistant" header="tab">
      <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text, marginTop: 20 }}>Coming soon</Text>
      <Text style={{ fontSize: 13, color: colors.muted, marginTop: 6 }}>You will be able to ask about your meals and approve any change before your cook sees it.</Text>
    </Screen>
  );
}
