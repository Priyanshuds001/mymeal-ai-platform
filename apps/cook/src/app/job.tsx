import { useState } from "react";
import { View } from "react-native";
import { Button, Card, Message, Page } from "../components";
import { EXAMPLE, Facts, Small, Tags } from "../account-ui";
import { Dark, Header, Plate } from "../visit-ui";
import { Icon } from "../icons";
import { Text } from "../ui";
import { colors } from "../theme";

/** Board 50, Job request detail. No address before accepting and never health details (spec 008). */
export default function Job() {
  const [note, setNote] = useState<string | null>(null);
  return (
    <Page footer={
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}><Button tone="white" label="Decline" onPress={() => setNote("Declining is not switched on yet.")} /></View>
        <View style={{ flex: 2 }}><Button tone="green" label="Accept job" onPress={() => setNote("Accepting is not switched on yet. No job was accepted.")} /></View>
      </View>
    }>
      <Header title="Job request" />
      <Message text={note ?? EXAMPLE} />
      <Dark>
        <Text style={{ fontSize: 12, color: "#B9BDD0" }}>Chosen for you by our team</Text>
        <Text style={{ fontSize: 22, fontWeight: "800", color: "#fff" }}>#H-2041 · Baner</Text>
        <Text style={{ fontSize: 12, color: "#B9BDD0" }}>Lean and Green · 3 people · starts Mon 21 Dec</Text>
      </Dark>
      <View accessibilityLabel="Map showing Baner, about 1 km away" style={{ height: 92, borderRadius: 20, backgroundColor: "#E4E6EE", marginTop: 10, overflow: "hidden", alignItems: "center", justifyContent: "center" }}>
        <View style={{ position: "absolute", left: 0, right: 0, top: 58, height: 8, backgroundColor: "#fff" }} />
        <View style={{ position: "absolute", top: 0, bottom: 0, left: 90, width: 8, backgroundColor: "#fff" }} />
        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.limeDark, alignItems: "center", justifyContent: "center" }}><Icon name="home" size={18} color="#fff" /></View>
        <Text style={{ position: "absolute", right: 8, bottom: 6, fontSize: 11, fontWeight: "700", color: colors.text, backgroundColor: "#fff", borderRadius: 8, paddingHorizontal: 6 }}>Baner · about 1 km</Text>
      </View>
      <Card><Facts rows={[["Meals", "14 a week, 4 a day"], ["Visits", "11:00 am and 6:30 pm"], ["Distance", "About 1 km"], ["Per visit", "[amount]"]]} /></Card>
      <Card>
        <Small>They need a cook who can</Small>
        <Tags items={["Follow peanut and shellfish rules", "Vegetarian", "Low oil", "Cook for 3", "Cook upvas food on fasting days"]} />
        <Text style={{ fontSize: 11, color: colors.muted, marginTop: 8 }}>You see recipes and prep notes only, never health details.</Text>
      </Card>
      <Card>
        <Small>Sample dishes</Small>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {["Moong chilla", "Paneer bhurji", "Dal palak"].map((d) => (
            <View key={d} style={{ flex: 1, alignItems: "center", backgroundColor: colors.track, borderRadius: 14, padding: 8 }}>
              <Plate size={40} />
              <Text style={{ fontSize: 11, color: colors.text, textAlign: "center", marginTop: 4 }}>{d}</Text>
            </View>
          ))}
        </View>
      </Card>
      <Text style={{ fontSize: 11, color: colors.muted, textAlign: "center", marginTop: 10 }}>You will see the full address after you accept.</Text>
    </Page>
  );
}
