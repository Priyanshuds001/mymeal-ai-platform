import { useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { statusSteps } from "@core/cook/application";
import { BackButton, Button, Card, Message, Page } from "../components";
import { Icon } from "../icons";
import { Text } from "../ui";
import { colors } from "../theme";

/** Board 40, Application status. No application can be sent yet, so this shows an example and says so (AC-COOK-07). */
export default function Status() {
  const router = useRouter();
  const [note, setNote] = useState("Example only: this is not your application.");
  const steps = statusSteps("submitted");
  return (
    <Page>
      <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 12 }}>
        <BackButton />
        <Text accessibilityRole="header" style={{ flex: 1, textAlign: "center", marginRight: 44, fontSize: 16, fontWeight: "800", color: colors.text }}>Application</Text>
      </View>
      <Message text={note} />
      <View style={{ backgroundColor: colors.ink, borderRadius: 24, padding: 14 }}>
        <Text style={{ fontSize: 12, color: "#B9BDD0" }}>Status</Text>
        <Text style={{ fontSize: 22, fontWeight: "800", color: "#fff" }}>Under review</Text>
        <Text style={{ fontSize: 12, color: "#D5D8E6" }}>We will notify you. You cannot receive jobs until you are approved.</Text>
      </View>
      <Card>
        {steps.map((s, i) => (
          <View key={s.title} style={{ flexDirection: "row", gap: 12, minHeight: 46 }}>
            <View style={{ alignItems: "center" }}>
              <View accessibilityLabel={s.state === "done" ? "Done" : s.state === "now" ? "In progress" : "Not started"}
                style={{ width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: s.state === "done" ? colors.limeDark : s.state === "now" ? "#F9A825" : colors.card, borderWidth: s.state === "waiting" ? 2 : 0, borderColor: colors.borderStrong }}>
                {s.state === "done" ? <Icon name="check" size={14} color="#fff" stroke={3} /> : s.state === "now" ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.ink }} /> : null}
              </View>
              {i < steps.length - 1 ? <View style={{ flex: 1, width: 2, backgroundColor: colors.border }} /> : null}
            </View>
            <View style={{ flex: 1, paddingBottom: 10 }}>
              <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text }}>{s.title}</Text>
              <Text style={{ fontSize: 12, color: colors.muted }}>{s.note}</Text>
            </View>
          </View>
        ))}
      </Card>
      <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
        <View style={{ flex: 1 }}><Button tone="white" label="Edit application" onPress={() => router.push("/apply/1")} /></View>
        <View style={{ flex: 1 }}><Button tone="white" label="Contact support" onPress={() => setNote("Messaging support is not switched on yet. Ask the admin team.")} /></View>
      </View>
    </Page>
  );
}
