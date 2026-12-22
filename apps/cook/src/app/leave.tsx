import { useState } from "react";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { toggle } from "@core/cook/application";
import { missingForLeave, monthCells } from "@core/cook/jobs";
import { Button, Caps, Card, Chips, Message, Page } from "../components";
import { addDays, groupLeave, monthName } from "@core/cook/schedule";
import { indiaToday, readSchedule, requestLeave, useCook } from "../cook-data";
import { Header, Warning } from "../visit-ui";
import { Icon } from "../icons";
import { Text } from "../ui";
import { colors } from "../theme";

const FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Board 53, Request leave. */
export default function Leave() {
  const router = useRouter();
  const today = indiaToday();
  const [ahead, setAhead] = useState(0);
  const [days, setDays] = useState<string[]>([]);
  const [reason, setReason] = useState("Family");
  const [note, setNote] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const start = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 + ahead, 1));
  const year = start.getUTCFullYear();
  const month = start.getUTCMonth() + 1;
  const first = start.toISOString().slice(0, 10);
  const length = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const { data } = useCook(() => readSchedule(first, addDays(first, length - 1)), first);
  const [seen, setSeen] = useState<Record<string, number>>({});
  const visitsOn = (d: string) => seen[d] ?? data?.find((x) => x.day === d)?.visits.filter((v) => v.accepted).length ?? 0;
  const send = async () => {
    if (sending) return;
    const missing = missingForLeave(days.map((d) => Number(d.slice(8))), reason);
    if (missing.length) return setNote(`Please choose ${missing.join(" and ")}.`);
    setSending(true);
    const r = await requestLeave(days, reason);
    setSending(false);
    if (!r.ok) return setNote(r.message);
    router.back();
  };
  const move = (by: number) => { setNote(null); setAhead((a) => Math.min(3, Math.max(0, a + by))); };
  const total = days.reduce((sum, d) => sum + visitsOn(d), 0);
  const summary = groupLeave(days.map((day) => ({ day, reason, status: "requested", visits: 0 }))).map((g) => g.title).join(", ");
  const arrow = (label: string, flip: boolean) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={10} onPress={() => move(flip ? 1 : -1)} style={{ transform: [{ scaleX: flip ? -1 : 1 }], padding: 6 }}>
      <Icon name="back" size={18} />
    </Pressable>
  );
  const cells = monthCells(year, month);
  return (
    <Page footer={<><Message text={note} /><Button label="Send request" onPress={() => void send()} /></>}>
      <Header title="Request leave" />
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Text style={{ flex: 1, fontSize: 14, fontWeight: "800", color: colors.text }}>{FULL[month - 1]} {year}</Text>
          {arrow("Previous month", false)}
          {arrow("Next month", true)}
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 6 }}>
          {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <Text key={i} style={{ width: "14.28%", textAlign: "center", fontSize: 11, color: colors.muted }}>{d}</Text>)}
          {cells.map((d, i) => {
            const iso = `${first.slice(0, 8)}${String(d).padStart(2, "0")}`;
            const past = iso <= today;
            const on = days.includes(iso);
            return d ? (
              <Pressable key={i} accessibilityRole="button" accessibilityLabel={`${d} ${monthName(first)}`} accessibilityState={{ selected: on, disabled: past }} disabled={past} onPress={() => { setNote(null); setSeen((m) => ({ ...m, [iso]: visitsOn(iso) })); setDays((all) => toggle(all, iso)); }}
                style={{ width: "14.28%", height: 36, alignItems: "center", justifyContent: "center", borderRadius: 18, backgroundColor: on ? colors.limeDark : "transparent" }}>
                <Text style={{ fontSize: 13, fontWeight: on ? "800" : "500", color: on ? "#fff" : past ? "#B0B5C6" : colors.text }}>{d}</Text>
              </Pressable>
            ) : <View key={i} style={{ width: "14.28%", height: 36 }} />;
          })}
        </View>
      </Card>
      <Caps>Reason</Caps>
      <Chips items={["Not well", "Family", "Travel", "Other"]} chosen={[reason]} onPress={(r) => { setNote(null); setReason(r); }} />
      {days.length ? <Warning tone="green" bold={`${summary} · ${total} visit${total === 1 ? "" : "s"} affected.`} text="Our team arranges a replacement cook for each home. You will be told when it is done." /> : null}
    </Page>
  );
}
