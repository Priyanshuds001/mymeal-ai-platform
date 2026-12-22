import { useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { Button, Card, Message, Page } from "../components";
import { EXAMPLE, Facts, Row, Segments, TabHeader, Tags } from "../account-ui";
import { Pill, TabBar } from "../visit-ui";
import { Text } from "../ui";
import { colors } from "../theme";

/** Board 49, Job requests. */
export default function Jobs() {
  const router = useRouter();
  const [tab, setTab] = useState("New 2");
  const [note, setNote] = useState<string | null>(null);
  return (
    <Page footer={<TabBar active="Jobs" />}>
      <TabHeader small="Assigned by our team" title="Jobs" icon="bell" tone="yellow" label="Notifications" onPress={() => router.push("/notifications")} />
      <Message text={note ?? EXAMPLE} />
      <Segments items={["New 2", "Upcoming", "Past"]} value={tab} onChange={setTab} />
      {tab !== "New 2" ? (
        <Card><Text style={{ fontSize: 13, color: colors.muted }}>The example has no {tab.toLowerCase()} jobs.</Text></Card>
      ) : (
        <>
          <Card>
            <Row title="#H-2041 · Baner" note="1 km from you · Lean and Green" end={<Pill text="New" tone="green" />} />
            <Facts rows={[["People", "3"], ["Meals", "14 a week"], ["Starts", "Mon 21 Dec"], ["Visits", "11:00 am, 6:30 pm"], ["Per visit", "[amount]"]]} />
            <View style={{ marginVertical: 10 }}><Tags items={["Allergy-aware", "Vegetarian", "Low oil"]} /></View>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <View style={{ flex: 1 }}><Button tone="white" label="Decline" onPress={() => setNote("Declining is not switched on yet.")} /></View>
              <View style={{ flex: 1 }}><Button tone="green" label="View request" onPress={() => router.push("/job")} /></View>
            </View>
          </Card>
          <Card>
            <Row icon="bag" tint="#FFF1CF" title="#H-2038 · Kothrud" note="Replacing another cook · starts Mon 21 Dec" end={<Button tone="white" label="View" onPress={() => setNote("The example has details for #H-2041 only.")} />} />
          </Card>
          <Text style={{ fontSize: 11, color: colors.muted, textAlign: "center", marginTop: 10 }}>Our team chose you for these homes. Reply within [time] so we can find someone else if you cannot.</Text>
        </>
      )}
    </Page>
  );
}
