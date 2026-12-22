import { useState } from "react";
import { Pressable, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import { Card, Message, Page } from "../components";
import { EXAMPLE, Row, Small } from "../account-ui";
import { Header } from "../visit-ui";
import type { IconName } from "../icons";
import { Text } from "../ui";
import { colors } from "../theme";

type Item = [IconName, string, string, string, string, Href, boolean];
const TODAY: Item[] = [
  ["bag", "#EAF5D8", "2 new job requests", "Baner and Kothrud, from our team", "9:05 am", "/jobs", true],
  ["alert", "#FFF0CF", "Dinner recipe changed", "Please accept within [time]", "8:40 am", "/changed", true],
  ["clock", "#EAF5D8", "Lunch prep starts in 1 hour", "Baner · 11:00 am", "10:00 am", "/visit/lunch", false],
];
const EARLIER: Item[] = [
  ["calendar", "#EAF5D8", "Leave approved for 25 and 26 Dec", "Replacement cooks found", "Mon", "/availability", false],
  ["card", "#EEF0F5", "Payout sent", "[amount] to your bank account", "Tue", "/payouts", false],
];

/** Board 58, Notifications. */
export default function Notifications() {
  const router = useRouter();
  const [read, setRead] = useState(false);
  const group = (title: string, items: Item[]) => (
    <Card>
      <Small>{title}</Small>
      {items.map(([icon, tint, head, note, when, path, unread]) => (
        <Row key={head} icon={icon} tint={tint} title={head} note={note} onPress={() => router.push(path)} end={
          <View style={{ alignItems: "flex-end", gap: 4 }}>
            <Text style={{ fontSize: 11, color: colors.muted }}>{when}</Text>
            {unread && !read ? <View accessibilityLabel="Unread" style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors.limeDark }} /> : null}
          </View>
        } />
      ))}
    </Card>
  );
  return (
    <Page>
      <Header title="Notifications" />
      <Pressable accessibilityRole="button" onPress={() => setRead(true)} style={{ alignSelf: "flex-end", minHeight: 32 }}>
        <Text style={{ fontSize: 12, fontWeight: "800", color: "#3F7A0A" }}>Mark all read</Text>
      </Pressable>
      <Message text={EXAMPLE} />
      {group("Today", TODAY)}
      {group("Earlier", EARLIER)}
    </Page>
  );
}
