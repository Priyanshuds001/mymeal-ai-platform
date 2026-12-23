import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { Card, Message, Page } from "../components";
import { Row, Small, Tags } from "../account-ui";
import { availableDaysText } from "@core/cook/schedule";
import { payAmount } from "@core/cook/pay";
import { readEarnings, readFiles, readMe, signOut, useCook } from "../cook-data";
import { Dark, Header, Round } from "../visit-ui";
import { Icon } from "../icons";
import { Text } from "../ui";
import { colors } from "../theme";

/** Board 56, Profile. */
export default function Profile() {
  const router = useRouter();
  const { data: me, error, loading } = useCook(readMe);
  const { data: pay } = useCook(readEarnings);
  const { data: files } = useCook(readFiles);
  const documents = new Set(files?.filter((f) => f.kind !== "meal_photo").map((f) => f.kind)).size;
  const thisMonth = pay?.amountPaise == null ? "–" : payAmount(pay.amountPaise);
  return (
    <Page>
      <Header title="Profile" right={<Round icon="edit" label="Edit profile" onPress={() => router.push("/edit-profile")} />} />
      <Message text={error ?? (loading ? "Loading your profile…" : null)} />
      <Dark>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: colors.lime, alignItems: "center", justifyContent: "center" }}><Text style={{ fontSize: 22, fontWeight: "800", color: colors.ink }}>{me?.name.charAt(0) ?? ""}</Text></View>
          <View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Text style={{ fontSize: 17, fontWeight: "800", color: "#fff" }}>{me?.name ?? ""}</Text>
              {me?.status === "approved" ? <Icon name="check" size={14} color={colors.lime} stroke={3} /> : null}
            </View>
            <Text style={{ fontSize: 12, color: "#B9BDD0" }}>Home cook{me?.area ? ` · ${me.area} area` : ""}{me?.experienceYears != null ? ` · ${me.experienceYears} years` : ""}</Text>
            
          </View>
        </View>
      </Dark>
      <View style={{ flexDirection: "row", gap: 6 }}>
        {([[String(me?.homesToday ?? "–"), "Homes today", "/today"], [String(me?.mealsThisWeek ?? "–"), "Meals this week", "/schedule"], [thisMonth, "This month", "/earnings"]] as const).map(([n, what, to]) => (
          <Pressable key={what} accessibilityRole="button" accessibilityLabel={`${what}: ${n}. Open`} onPress={() => router.push(to)} style={{ flex: 1 }}>
            <Card>
              <Text style={{ fontSize: 16, fontWeight: "800", color: colors.text }}>{n}</Text>
              <Text style={{ fontSize: 11, color: colors.muted }}>{what}</Text>
            </Card>
          </Pressable>
        ))}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Edit your skills" onPress={() => router.push("/edit-profile")}>
        <Card><Small>Skills</Small><Tags items={[...(me?.cuisines ?? []), ...(me?.skills ?? []), ...(me?.languages ?? [])]} /><Text style={{ fontSize: 12, fontWeight: "700", color: "#3F7A0A", marginTop: 8 }}>Edit profile</Text></Card>
      </Pressable>
      <View style={{ marginTop: 12 }}><Small>Work</Small></View>
      <Card>
        <Row icon="calendar" title="Availability and leave" note={me ? `${availableDaysText(me.availableDays)} · ${me.leaveRequests} time-off request${me.leaveRequests === 1 ? "" : "s"}` : undefined} onPress={() => router.push("/availability")} />
        <Row icon="star" title="Ratings and reviews" note={me ? (me.reviews ? `${me.rating} from ${me.reviews} review${me.reviews === 1 ? "" : "s"}` : "No reviews yet") : undefined} onPress={() => router.push("/ratings")} />
        <Row icon="plan" title="Documents and verification" note={files ? `${documents} of 4 uploaded` : undefined} onPress={() => router.push("/apply/2")} />
        <Row icon="card" title="Payout details" note="Payments from our team" onPress={() => router.push("/payouts")} />
      </Card>
      <View style={{ marginTop: 12 }}><Small>Account</Small></View>
      <Card>
        <Row icon="alert" title="Help and report an issue" onPress={() => router.push("/help")} />
        <Row icon="bell" title="Notifications" onPress={() => router.push("/notifications")} />
        <Row icon="back" title="Log out" onPress={() => void signOut().then(() => router.replace("/sign-in"))} />
      </Card>
    </Page>
  );
}
