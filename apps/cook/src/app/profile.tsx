import { useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { Card, Message, Page } from "../components";
import { EXAMPLE, Row, Small, Tags } from "../account-ui";
import { Dark, Header, Round } from "../visit-ui";
import { Icon } from "../icons";
import { Text } from "../ui";
import { colors } from "../theme";

/** Board 56, Profile. */
export default function Profile() {
  const router = useRouter();
  const [note, setNote] = useState<string | null>(null);
  return (
    <Page>
      <Header title="Profile" right={<Round icon="edit" label="Edit profile" onPress={() => setNote("Editing your profile is not switched on yet.")} />} />
      <Message text={note ?? EXAMPLE} />
      <Dark>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: colors.lime, alignItems: "center", justifyContent: "center" }}><Text style={{ fontSize: 22, fontWeight: "800", color: colors.ink }}>S</Text></View>
          <View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Text style={{ fontSize: 17, fontWeight: "800", color: "#fff" }}>Sunita</Text>
              <Icon name="check" size={14} color={colors.lime} stroke={3} />
            </View>
            <Text style={{ fontSize: 12, color: "#B9BDD0" }}>Home cook · Baner area · 8 years</Text>
            <Text style={{ fontSize: 12, color: "#B9BDD0" }}><Text style={{ fontWeight: "800", color: "#fff" }}>4.8</Text> (126 reviews)</Text>
          </View>
        </View>
      </Dark>
      <View style={{ flexDirection: "row", gap: 6 }}>
        {[["2", "Homes today"], ["41", "Meals this week"], ["[amount]", "This month"]].map(([n, what]) => (
          <View key={what} style={{ flex: 1 }}>
            <Card>
              <Text style={{ fontSize: 16, fontWeight: "800", color: colors.text }}>{n}</Text>
              <Text style={{ fontSize: 11, color: colors.muted }}>{what}</Text>
            </Card>
          </View>
        ))}
      </View>
      <Card><Small>Skills</Small><Tags items={["North Indian", "Maharashtrian", "Allergy-aware", "Low oil", "Diabetes-friendly", "Upvas cooking"]} /></Card>
      <View style={{ marginTop: 12 }}><Small>Work</Small></View>
      <Card>
        <Row icon="calendar" title="Availability and leave" note="Mon to Sat · 2 time-off requests" onPress={() => router.push("/availability")} />
        <Row icon="star" title="Ratings and reviews" note="4.8 from 126 reviews" onPress={() => router.push("/ratings")} />
        <Row icon="plan" title="Documents and verification" note="Experience letter pending" onPress={() => router.push("/apply/2")} />
        <Row icon="card" title="Payout details" note="Bank account •••• 4321" onPress={() => router.push("/payouts")} />
      </Card>
      <View style={{ marginTop: 12 }}><Small>Account</Small></View>
      <Card>
        <Row icon="alert" title="Help and report an issue" onPress={() => router.push("/help")} />
        <Row icon="bell" title="Notifications" onPress={() => router.push("/notifications")} />
        <Row icon="back" title="Log out" onPress={() => router.replace("/sign-in")} />
      </Card>
    </Page>
  );
}
