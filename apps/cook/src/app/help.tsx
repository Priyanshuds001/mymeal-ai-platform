import { useState } from "react";
import { Pressable, View } from "react-native";
import { Button, Card, Message, Page } from "../components";
import { EXAMPLE, Row, Small } from "../account-ui";
import { Header, Pill } from "../visit-ui";
import { Icon, type IconName } from "../icons";
import { Text, TextInput } from "../ui";
import { colors } from "../theme";

const TOPICS: [IconName, string][] = [["user", "A household problem"], ["card", "Pay or payout"], ["alert", "Allergy or safety incident"], ["phone", "App problem"]];
const GUIDES = ["Cooking for a severe allergy", "Hygiene and food handling"];
const NOT_SENT = "Reports are not sent yet. Nothing has reached our team.";
const URGENT = "Reports are not sent from this app yet. If someone is unwell, call emergency services (112) first, then tell our team.";

/** Board 59, Help and report an issue. */
export default function Help() {
  const [search, setSearch] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const guides = GUIDES.filter((g) => g.toLowerCase().includes(search.trim().toLowerCase()));
  return (
    <Page footer={
      <>
        <Message text={note} />
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}><Button label="Report an issue" onPress={() => setNote(NOT_SENT)} /></View>
          <Pressable accessibilityRole="button" accessibilityLabel="Call the admin team" onPress={() => setNote("Calling is not switched on yet: no number is set.")}
            style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" }}>
            <Icon name="phone" size={20} />
          </Pressable>
        </View>
      </>
    }>
      <Header title="Help" />
      <Message text={EXAMPLE} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 48, borderRadius: 24, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, paddingHorizontal: 14 }}>
        <Icon name="search" size={16} color={colors.muted} />
        <TextInput accessibilityLabel="Search help" value={search} onChangeText={setSearch} maxLength={60} placeholder="Search help" placeholderTextColor="#9399AE" style={{ flex: 1, fontSize: 14, color: colors.text }} />
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
        {TOPICS.map(([icon, name]) => {
          const urgent = icon === "alert";
          return (
            <Pressable key={name} accessibilityRole="button" onPress={() => setNote(urgent ? URGENT : NOT_SENT)}
              style={{ width: "48%", flexGrow: 1, padding: 12, borderRadius: 18, borderWidth: 1, borderColor: urgent ? "#F5C2BE" : colors.border, backgroundColor: urgent ? "#FDECEA" : colors.card }}>
              <Icon name={icon} size={20} color={urgent ? "#C4281F" : colors.limeDark} />
              <Text style={{ fontSize: 13, fontWeight: "800", color: urgent ? "#C4281F" : colors.text, marginTop: 6 }}>{name}</Text>
            </Pressable>
          );
        })}
      </View>
      <Card>
        <Small>Guides</Small>
        {guides.map((g) => <Row key={g} icon="plan" title={g} onPress={() => setNote("This guide is not written yet.")} />)}
        {guides.length ? null : <Text style={{ fontSize: 13, color: colors.muted }}>No guide matches that.</Text>}
      </Card>
      <Card>
        <Small>My reports</Small>
        <Row title="Gas stove not working" note="#K-118 · Baner" end={<Pill text="In review" tone="green" />} />
      </Card>
    </Page>
  );
}
