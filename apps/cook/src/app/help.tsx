import { useState } from "react";
import { Pressable, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { Button, Card, Message, Page } from "../components";
import { Row, Small } from "../account-ui";
import { raiseReport, readReports, useCook } from "../cook-data";
import { Chips } from "../components";
import { Header, Pill } from "../visit-ui";
import { Icon, type IconName } from "../icons";
import { Text, TextInput } from "../ui";
import { SUPPORT_PHONE, callSupport } from "../support-phone";
import { colors } from "../theme";

const TOPICS: [IconName, string, string][] = [["user", "A household problem", "household"], ["card", "Pay or payout", "pay"], ["alert", "Allergy or safety incident", "safety"], ["phone", "App problem", "app"]];
const URGENT = "If someone is unwell, call emergency services (112) first. Then send this report.";

/** Board 59, Help and report an issue. */
export default function Help() {
  const [note, setNote] = useState<string | null>(null);
  const { data, error, reload } = useCook(readReports);
  // "Contact via support" on a visit opens this screen with the home already chosen
  const from = useLocalSearchParams<{ topic?: string; home?: string }>();
  const [topic, setTopic] = useState<string | null>(from.topic ?? null);
  const [detail, setDetail] = useState("");
  const [home, setHome] = useState<string | null>(from.home ?? null);
  const [sending, setSending] = useState(false);
  const homes = data?.homes ?? [];
  const aboutHome = topic === "household" || topic === "safety";
  const chosen = homes.length === 1 ? homes[0] : homes.find((h) => h.code === home);
  const choose = (next: string) => { setTopic(next); setNote(next === "safety" ? URGENT : null); };
  const send = async () => {
    if (!topic) return setNote("Choose what the report is about.");
    if (!detail.trim()) return setNote("Say what happened.");
    if (aboutHome && homes.length > 1 && !chosen) return setNote("Choose the home.");
    if (sending) return;
    setSending(true);
    const r = await raiseReport(topic, detail.trim(), aboutHome ? (chosen?.id ?? null) : null);
    setSending(false);
    if (!r.ok) return setNote(r.message);
    setTopic(null);
    setDetail("");
    setNote("Sent. You can follow it under My reports.");
    reload();
  };
  return (
    <Page footer={
      <>
        <Message text={note} />
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}><Button label={topic ? "Send report" : "Report an issue"} onPress={() => void send()} /></View>
          {SUPPORT_PHONE ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Call the admin team" onPress={() => void callSupport().then((ok) => { if (!ok) setNote(`Call ${SUPPORT_PHONE}.`); })}
              style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" }}>
              <Icon name="phone" size={20} />
            </Pressable>
          ) : null}
        </View>
      </>
    }>
      <Header title="Help" />
      <Message text={error ?? null} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
        {TOPICS.map(([icon, name, key]) => {
          const urgent = icon === "alert";
          const on = topic === key;
          return (
            <Pressable key={name} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => choose(key)}
              style={{ width: "48%", flexGrow: 1, padding: 12, borderRadius: 18, borderWidth: on ? 2 : 1, borderColor: on ? colors.ink : urgent ? "#F5C2BE" : colors.border, backgroundColor: urgent ? "#FDECEA" : colors.card }}>
              <Icon name={icon} size={20} color={urgent ? "#C4281F" : colors.limeDark} />
              <Text style={{ fontSize: 13, fontWeight: "800", color: urgent ? "#C4281F" : colors.text, marginTop: 6 }}>{name}</Text>
            </Pressable>
          );
        })}
      </View>
      {topic ? (
        <Card>
          <Small>What happened</Small>
          {aboutHome && homes.length > 1 ? <Chips items={homes.map((h) => h.code)} chosen={home ? [home] : []} onPress={setHome} /> : null}
          <TextInput accessibilityLabel="What happened" value={detail} onChangeText={setDetail} maxLength={500} multiline placeholder="Type what happened" placeholderTextColor="#686D84" style={{ minHeight: 72, fontSize: 14, color: colors.text }} />
        </Card>
      ) : null}
      <Card>
        <Small>My reports</Small>
        {data?.reports.map((r) => <Row key={r.no} title={r.detail} note={`#K-${r.no}${r.area ? ` · ${r.area}` : ""}`} end={<Pill text={r.closed ? "Closed" : "In review"} tone={r.closed ? "amber" : "green"} />} />)}
        {data && !data.reports.length ? <Text style={{ fontSize: 13, color: colors.muted }}>You have not sent a report.</Text> : null}
      </Card>
    </Page>
  );
}
