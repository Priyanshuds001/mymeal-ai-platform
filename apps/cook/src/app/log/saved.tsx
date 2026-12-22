import { View } from "react-native";
import { useRouter } from "expo-router";
import { emptyLog } from "@core/cook/log";
import { Button, Card, Page } from "../../components";
import { useLog } from "../../log-state";
import { Icon } from "../../icons";
import { Text } from "../../ui";
import { colors } from "../../theme";

/** Board 79. Nothing is stored yet, so this says so where the design says "Uploaded". */
export default function Saved() {
  const router = useRouter();
  const [, set] = useLog();
  return (
    <Page footer={
      <View style={{ gap: 8 }}>
        <Button label="Back to today" onPress={() => { set(emptyLog); router.replace("/today"); }} />
        <Button tone="white" label="Log out" onPress={() => { set(emptyLog); router.replace("/sign-in"); }} />
      </View>
    }>
      <View style={{ alignItems: "center", marginTop: 140 }}>
        <View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: colors.limeDark, alignItems: "center", justifyContent: "center" }}>
          <Icon name="check" size={44} color="#fff" stroke={3} />
        </View>
        <Text accessibilityRole="header" style={{ fontSize: 26, fontWeight: "800", color: colors.text, marginTop: 20 }}>Finished. Thank you!</Text>
      </View>
      <Card>
        <View style={{ alignItems: "center" }}>
          <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>Kulkarni Family · all sections done</Text>
          <Text style={{ fontSize: 12, color: colors.muted }}>Today: 1 of 3 meals logged (example)</Text>
          <Text style={{ fontSize: 12, fontWeight: "800", color: "#8A5A00" }}>Not saved or uploaded</Text>
        </View>
      </Card>
    </Page>
  );
}
