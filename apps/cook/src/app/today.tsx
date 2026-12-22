import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { savedLine, withWaiting } from "@core/cook/offline";
import { clock, dayLabel, nextVisit, title } from "@core/cook/visit";
import { Card, Message, Page } from "../components";
import { Icon } from "../icons";
import { readToday, useCook, type VisitRow } from "../cook-data";
import { Dark, Plate, Round, TabBar } from "../visit-ui";
import { Text } from "../ui";
import { useWaiting } from "../outbox";
import { colors } from "../theme";

/** Board 41, Cook App: Today. No address and no health details here (AC-COOK-15, 19). */
export default function Today() {
  const router = useRouter();
  const waiting = useWaiting();
  // read again when something waiting has been sent
  const { data, error, loading, savedAt } = useCook(readToday, String(waiting.length));
  const visits = (data?.visits ?? []).map((v) => withWaiting(v, waiting));
  const next = nextVisit(visits);
  const later = visits.filter((v) => v !== next);
  const open = (v: VisitRow) => router.push(`/visit/${v.mealId}`);
  const count = (v: VisitRow) => `${title(v.slot)} for ${v.members.length}`;
  return (
    <Page offline={!!savedAt} footer={<TabBar active="Today" />}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 }}>
        <Round icon="user" tone="grey" label="Profile" onPress={() => router.push("/profile")} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 12, color: colors.muted }}>{data ? dayLabel(data.day) : ""}</Text>
          <Text accessibilityRole="header" style={{ fontSize: 22, fontWeight: "800", color: colors.text }}>{data ? `Today, ${visits.length} meal${visits.length === 1 ? "" : "s"}` : "Today"}</Text>
        </View>
        <Round icon="bell" tone="yellow" label="Notifications" onPress={() => router.push("/notifications")} />
      </View>
      <Message text={error ?? (loading ? "Loading your day…" : savedAt ? savedLine(savedAt) : null)} />
      {waiting.map((w) => {
        const what = `${w.label} ${w.kind ?? "log"}`;
        return <Message key={w.clientId} text={w.failed ? `${what}: not sent. ${w.failed} Call the admin team.` : `${what}: saved on this phone.`} />;
      })}
      {data?.newRequests ? (
        <Pressable accessibilityRole="button" onPress={() => router.push("/jobs")}
          style={{ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: colors.limeTint, borderWidth: 1, borderColor: colors.lime, borderRadius: 18, padding: 10, marginBottom: 10 }}>
          <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: colors.limeDark, alignItems: "center", justifyContent: "center" }}><Icon name="bag" size={16} color="#fff" /></View>
          <Text style={{ flex: 1, fontSize: 13, color: colors.text }}><Text style={{ fontWeight: "800" }}>{data.newRequests} new job request{data.newRequests === 1 ? "" : "s"} </Text>from our team</Text>
          <Text style={{ fontSize: 13, fontWeight: "800", color: colors.text }}>View</Text>
        </Pressable>
      ) : null}
      {next ? (
        <>
          <Dark>
            <Text style={{ fontSize: 12, color: "#B9BDD0" }}>Next · {clock(next.visitStart)} to {clock(next.visitEnd)}</Text>
            <View style={{ flexDirection: "row", alignItems: "center", marginTop: 8, marginBottom: 12 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 24, fontWeight: "800", color: "#fff" }}>{next.householdName}</Text>
                <Text style={{ fontSize: 13, color: "#fff" }}>{next.code} · {next.members.join(", ")}</Text>
                <Text style={{ fontSize: 13, color: "#B9BDD0" }}>{count(next)} · {next.dish}</Text>
              </View>
              <View style={{ width: 76, height: 76, borderRadius: 24, backgroundColor: "#1C2036", alignItems: "center", justifyContent: "center" }}><Plate size={52} /></View>
            </View>
            <Pressable accessibilityRole="button" onPress={() => open(next)} style={{ height: 52, borderRadius: 26, backgroundColor: colors.lime, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontSize: 15, fontWeight: "800", color: colors.ink }}>{next.status === "preparing" ? "Continue" : "Start"} {next.slot}</Text>
            </Pressable>
          </Dark>
          {next.avoid.length ? (
            <View style={{ backgroundColor: "#FDECEA", borderColor: "#F5C2BE", borderWidth: 1, borderRadius: 20, padding: 14, marginTop: 10, flexDirection: "row", gap: 12 }}>
              <Icon name="alert" size={22} color="#C4281F" />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, fontWeight: "800", color: "#8E1C14" }}>Allergy: {next.avoid.join(", ")}</Text>
                <Text style={{ fontSize: 12, color: "#8E1C14", marginTop: 2 }}>Use separate utensils and no shared oil. Check labels on packaged spice mixes.</Text>
              </View>
            </View>
          ) : null}
          {next.fasting.length ? <Message text={`Fasting today: ${next.fasting.map((f) => f.name).join(", ")}.`} /> : null}
        </>
      ) : data ? (
        <Card><Text style={{ fontSize: 13, color: colors.muted }}>{visits.length ? "All of today's meals are done." : "No meals are assigned to you today."}</Text></Card>
      ) : null}
      {later.length ? <Text style={{ fontSize: 16, fontWeight: "800", color: colors.text, marginTop: 14 }}>{next ? "Later today" : "Today"}</Text> : null}
      {later.map((v) => (
        <Pressable key={v.mealId} accessibilityRole="button" onPress={() => open(v)}>
          <Card>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Plate size={44} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 12, color: colors.muted }}>{clock(v.visitStart)} · {v.householdName}{v.status === "served" ? " · Served" : v.status === "skipped" ? " · Skipped" : ""}</Text>
                <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>{count(v)}: {v.dish}</Text>
              </View>
            </View>
          </Card>
        </Pressable>
      ))}
      {savedAt && !waiting.some((w) => w.failed) ? <Text style={{ fontSize: 11, color: "#5E637A", textAlign: "center", marginTop: 10 }}>All saved</Text> : null}
    </Page>
  );
}
