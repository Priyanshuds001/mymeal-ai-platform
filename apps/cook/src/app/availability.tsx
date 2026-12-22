import { useState } from "react";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { PARTS, toggleSlot, type Part } from "@core/cook/application";
import { Button, Card, Message, Page } from "../components";
import { EXAMPLE, Row, Small } from "../account-ui";
import { Header, Pill } from "../visit-ui";
import { Text } from "../ui";
import { colors } from "../theme";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const NAMES: Record<Part, string> = { morning: "Morning", afternoon: "Afternoon", evening: "Evening" };
const START = ["0-morning", "0-afternoon", "0-evening", "1-morning", "1-afternoon", "2-morning", "2-afternoon", "2-evening", "3-morning", "3-afternoon", "4-morning", "4-afternoon", "4-evening", "5-morning"];

/** Board 52, Availability and leave. */
export default function Availability() {
  const router = useRouter();
  const [slots, setSlots] = useState(START);
  const [note, setNote] = useState<string | null>(null);
  return (
    <Page footer={
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}><Button tone="white" label="Request leave" onPress={() => router.push("/leave")} /></View>
        <View style={{ flex: 1 }}><Button label="Save" onPress={() => setNote("Saving availability is not switched on yet.")} /></View>
      </View>
    }>
      <Header title="Availability" />
      <Message text={note ?? EXAMPLE} />
      <Card>
        <Small>Weekly availability</Small>
        {DAYS.map((day, i) => (
          <View key={day} style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 }}>
            <Text style={{ width: 32, fontSize: 12, fontWeight: "700", color: colors.text }}>{day}</Text>
            {PARTS.map((part) => {
              const on = slots.includes(`${i}-${part}`);
              return (
                <Pressable key={part} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${day} ${part}`} onPress={() => { setNote(null); setSlots((s) => toggleSlot(s, i, part)); }}
                  style={{ flex: 1, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: on ? colors.ink : colors.card, borderWidth: 1, borderColor: on ? colors.ink : colors.borderStrong }}>
                  <Text style={{ fontSize: 11, fontWeight: "700", color: on ? "#fff" : colors.text }}>{NAMES[part]}</Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </Card>
      <Card>
        <Small>Time off</Small>
        <Row title="Fri 25 to Sat 26 Dec" note="Family event · 6 visits affected" end={<Pill text="Replacement found" tone="green" />} />
        <Row title="Mon 4 Jan" note="Not well · requested today" end={<Pill text="Admin reviewing" tone="amber" />} />
      </Card>
    </Page>
  );
}
