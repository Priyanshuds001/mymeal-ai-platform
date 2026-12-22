import { useState } from "react";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { PARTS, toggleSlot, type Part } from "@core/cook/application";
import { Button, Card, Message, Page } from "../components";
import { Row, Small } from "../account-ui";
import { groupLeave } from "@core/cook/schedule";
import { readAvailability, readLeave, saveAvailability, useCook } from "../cook-data";
import { Header, Pill } from "../visit-ui";
import { Text } from "../ui";
import { colors } from "../theme";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const NAMES: Record<Part, string> = { morning: "Morning", afternoon: "Afternoon", evening: "Evening" };
const ANSWER: Record<string, [string, "green" | "amber"]> = {
  requested: ["Admin reviewing", "amber"], approved: ["Approved", "green"], replacement_found: ["Replacement found", "green"], declined: ["Not approved", "amber"],
};

/** Board 52, Availability and leave. */
export default function Availability() {
  const router = useRouter();
  const saved = useCook(readAvailability);
  const leave = useCook(readLeave);
  const [edited, setEdited] = useState<string[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const slots = edited ?? saved.data ?? [];
  const save = async () => {
    if (!saved.data) return setNote("Your availability has not loaded yet.");
    const r = await saveAvailability(slots);
    setNote(r.ok ? "Saved." : r.message);
  };
  const off = groupLeave(leave.data ?? []);
  return (
    <Page footer={
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}><Button tone="white" label="Request leave" onPress={() => router.push("/leave")} /></View>
        <View style={{ flex: 1 }}><Button label="Save" onPress={() => void save()} /></View>
      </View>
    }>
      <Header title="Availability" />
      <Message text={note ?? saved.error ?? leave.error ?? (saved.loading ? "Loading…" : null)} />
      <Card>
        <Small>Weekly availability</Small>
        {DAYS.map((day, i) => (
          <View key={day} style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 }}>
            <Text style={{ width: 32, fontSize: 12, fontWeight: "700", color: colors.text }}>{day}</Text>
            {PARTS.map((part) => {
              const on = slots.includes(`${i}-${part}`);
              return (
                <Pressable key={part} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${day} ${part}`} onPress={() => { if (!saved.data) return; setNote(null); setEdited(toggleSlot(slots, i, part)); }}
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
        {off.map((g) => <Row key={g.title} title={g.title} note={`${g.reason} · ${g.visits} visit${g.visits === 1 ? "" : "s"} affected`} end={<Pill text={ANSWER[g.status][0]} tone={ANSWER[g.status][1]} />} />)}
        {leave.data && !off.length ? <Text style={{ fontSize: 13, color: colors.muted }}>No time off asked for.</Text> : null}
      </Card>
    </Page>
  );
}
