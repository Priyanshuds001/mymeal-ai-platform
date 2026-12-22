import { useState } from "react";
import { Pressable, View } from "react-native";
import { toggle } from "@core/cook/application";
import { leaveSummary, missingForLeave, monthCells } from "@core/cook/jobs";
import { Button, Caps, Card, Chips, Message, Page } from "../components";
import { EXAMPLE } from "../account-ui";
import { Header, Warning } from "../visit-ui";
import { Icon } from "../icons";
import { Text } from "../ui";
import { colors } from "../theme";

const TODAY = 17;
const VISITS = { 25: 3, 26: 3 };

/** Board 53, Request leave. The example month is December 2026. */
export default function Leave() {
  const [days, setDays] = useState<number[]>([25, 26]);
  const [reason, setReason] = useState("Family");
  const [note, setNote] = useState<string | null>(null);
  const send = () => {
    const missing = missingForLeave(days, reason);
    setNote(missing.length ? `Please choose ${missing.join(" and ")}.` : "Leave requests are not sent yet. Nothing has gone to our team.");
  };
  const arrow = (label: string, flip: boolean) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={10} onPress={() => setNote("The example shows December only.")} style={{ transform: [{ scaleX: flip ? -1 : 1 }], padding: 6 }}>
      <Icon name="back" size={18} />
    </Pressable>
  );
  const cells = monthCells(2026, 12);
  return (
    <Page footer={<><Message text={note} /><Button label="Send request" onPress={send} /></>}>
      <Header title="Request leave" />
      <Message text={EXAMPLE} />
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Text style={{ flex: 1, fontSize: 14, fontWeight: "800", color: colors.text }}>December 2026</Text>
          {arrow("Previous month", false)}
          {arrow("Next month", true)}
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 6 }}>
          {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <Text key={i} style={{ width: "14.28%", textAlign: "center", fontSize: 11, color: colors.muted }}>{d}</Text>)}
          {cells.map((d, i) => {
            const past = d < TODAY;
            const on = days.includes(d);
            return d ? (
              <Pressable key={i} accessibilityRole="button" accessibilityLabel={`${d} December`} accessibilityState={{ selected: on, disabled: past }} disabled={past} onPress={() => { setNote(null); setDays((all) => toggle(all, d)); }}
                style={{ width: "14.28%", height: 36, alignItems: "center", justifyContent: "center", borderRadius: 18, backgroundColor: on ? colors.limeDark : "transparent" }}>
                <Text style={{ fontSize: 13, fontWeight: on ? "800" : "500", color: on ? "#fff" : past ? "#B0B5C6" : colors.text }}>{d}</Text>
              </Pressable>
            ) : <View key={i} style={{ width: "14.28%", height: 36 }} />;
          })}
        </View>
      </Card>
      <Caps>Reason</Caps>
      <Chips items={["Not well", "Family", "Travel", "Other"]} chosen={[reason]} onPress={(r) => { setNote(null); setReason(r); }} />
      {days.length ? <Warning tone="green" bold={leaveSummary(days, VISITS)} text="Our team arranges a replacement cook for each home. You will be told when it is done." /> : null}
    </Page>
  );
}
