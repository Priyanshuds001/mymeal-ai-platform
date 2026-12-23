import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { savedLine, withWaiting } from "@core/cook/offline";
import { clock, dayLabel, readyCount, title, visitState, homeColor } from "@core/cook/visit";
import { Card, Message, Page } from "../components";
import { DoneCard } from "../done-card";
import { Icon } from "../icons";
import { readNotices, readReadyItems, readToday, readVisit, useCook, type VisitRow } from "../cook-data";
import { useVisit } from "../visit-state";
import { CHECKS } from "../sample";
import { Dark, LinkCard, Plate, Round, TabBar } from "../visit-ui";
import { Text } from "../ui";
import { useWaiting } from "../outbox";
import { colors } from "../theme";

/** Board 41, Cook App: Today. No address and no health details here (AC-COOK-15, 19). */
export default function Today() {
  const router = useRouter();
  const waiting = useWaiting();
  // read again when something waiting has been sent
  const { data, error, loading, savedAt } = useCook(readToday, String(waiting.length));
  // asked again every half minute, so a new notice shows while this screen stays open
  const [tickNo, setTickNo] = useState(0);
  useEffect(() => { const t = setInterval(() => setTickNo((n) => n + 1), 30_000); return () => clearInterval(t); }, []);
  const { data: notices } = useCook(readNotices, String(tickNo));
  const { data: ready } = useCook(readReadyItems, String(tickNo));
  const unread = !!notices?.some((n) => !n.read_at);
  const visits = (data?.visits ?? []).map((v) => withWaiting(v, waiting));
  // the clock moves on while the screen is open
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const stateOf = (v: VisitRow) => visitState(v, data?.day ?? "", now);
  const waitingToCook = visits.filter((v) => stateOf(v) === "open");
  const next = waitingToCook[0];
  const later = waitingToCook.slice(1);
  const done = visits.filter((v) => stateOf(v) !== "open");
  const [state, tick, openVisit] = useVisit();
  const [note, setNote] = useState<string | null>(null);
  const mine = next && state.visit?.mealId === next.mealId ? state.checks : [];
  const checks = readyCount(CHECKS.map((c) => c.key), mine);
  const acknowledged = mine.includes("allergy");
  /** The checklist, recipe and allergy answer belong to the next visit, so it is opened first. */
  const withVisit = async (v: VisitRow, then: () => void) => {
    const r = await readVisit(v.mealId);
    if (!r.ok) return setNote(r.message);
    openVisit(r.data);
    then();
  };
  const open = (v: VisitRow) => router.push(`/visit/${v.mealId}`);
  const count = (v: VisitRow) => `${title(v.slot)} for ${v.members.length}`;
  return (
    <Page offline={!!savedAt} footer={<TabBar active="Today" newJobs={data?.newRequests} />}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 }}>
        <Round icon="user" tone="grey" label="Profile" onPress={() => router.push("/profile")} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 12, color: colors.muted }}>{data ? dayLabel(data.day) : ""}</Text>
          <Text accessibilityRole="header" style={{ fontSize: 22, fontWeight: "800", color: colors.text }}>{data ? `Today, ${visits.length} meal${visits.length === 1 ? "" : "s"}` : "Today"}</Text>
        </View>
        <Round icon="bell" tone="yellow" label="Notifications" dot={unread} onPress={() => router.push("/notifications")} />
      </View>
      <Message text={note ?? error ?? (loading ? "Loading your day…" : savedAt ? savedLine(savedAt) : null)} />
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
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginVertical: 3 }}>
                  <View style={{ backgroundColor: homeColor(next.code), borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 }}><Text style={{ fontSize: 12, fontWeight: "800", color: "#fff" }}>{next.code}</Text></View>
                  <Text style={{ flex: 1, fontSize: 13, color: "#fff" }}>{next.members.join(", ")}</Text>
                </View>
                <Text style={{ fontSize: 13, color: "#B9BDD0" }}>{count(next)} · {next.dish}</Text>
              </View>
              <View style={{ width: 76, height: 76, borderRadius: 24, backgroundColor: "#1C2036", alignItems: "center", justifyContent: "center" }}><Plate size={52} dish={next.dish} /></View>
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
                <Pressable accessibilityRole="button" accessibilityState={{ disabled: acknowledged }} disabled={acknowledged} onPress={() => void withVisit(next, () => tick("checks", "allergy"))}
                  style={{ marginTop: 10, minHeight: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: acknowledged ? "#F5C2BE" : "#C4281F" }}>
                  <Text style={{ fontSize: 13, fontWeight: "800", color: acknowledged ? "#8E1C14" : "#fff" }}>{acknowledged ? "✓ You will follow this" : "I will follow this"}</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
          <View style={{ flexDirection: "row", gap: 10, marginTop: 10 }}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Hygiene checklist, ${checks.done} of ${checks.total} done`} onPress={() => void withVisit(next, () => router.push("/hygiene"))}
              style={{ flex: 1, backgroundColor: colors.card, borderRadius: 20, borderWidth: 1, borderColor: colors.border, padding: 14 }}>
              <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>Hygiene checklist</Text>
              <Text style={{ fontSize: 12, color: colors.muted }}>{checks.done} of {checks.total} done</Text>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.track, marginTop: 8 }}><View style={{ height: 6, borderRadius: 3, backgroundColor: colors.lime, width: `${(checks.done / checks.total) * 100}%` }} /></View>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Recipe and quantities" onPress={() => void withVisit(next, () => router.push("/recipe"))}
              style={{ flex: 1, backgroundColor: colors.card, borderRadius: 20, borderWidth: 1, borderColor: colors.border, padding: 14 }}>
              <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>Recipe and quantities</Text>
              <Text style={{ fontSize: 12, color: colors.muted }}>Open full recipe</Text>
            </Pressable>
          </View>
          {next.fasting.length ? <Message text={`Fasting today: ${next.fasting.map((f) => f.name).join(", ")}.`} /> : null}
        </>
      ) : data ? (
        <Card><Text style={{ fontSize: 13, color: colors.muted }}>{visits.length ? "No more meals to cook today." : "No meals are assigned to you today."}</Text></Card>
      ) : null}
      {later.length ? (
        <View>
          <Text style={{ fontSize: 16, fontWeight: "800", color: colors.text, marginTop: 14 }}>{next ? "Later today" : "Today"}</Text>
          {later.map((v) => (
            <Pressable key={v.mealId} accessibilityRole="button" onPress={() => open(v)}>
              <Card accent={homeColor(v.code)}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <Plate size={44} dish={v.dish} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 12, color: colors.muted }}>{clock(v.visitStart)} · {v.householdName} · <Text style={{ fontWeight: "800", color: homeColor(v.code) }}>{v.code}</Text></Text>
                    <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>{count(v)}: {v.dish}</Text>
                  </View>
                </View>
              </Card>
            </Pressable>
          ))}
        </View>
      ) : null}
      {ready?.length ? (
        <View style={{ marginTop: 10 }}>
          <LinkCard title="Stock list" note={`Sent by ${ready.map((h) => h.code).join(", ")}`} pill={`${ready.reduce((n, h) => n + h.items.length, 0)} items`} tone="green" onPress={() => router.push("/ready-items")} />
        </View>
      ) : null}
      {done.length ? (
        <View>
          <Text style={{ fontSize: 16, fontWeight: "800", color: colors.text, marginTop: 14 }}>Done today</Text>
          {done.map((v) => {
            const st = stateOf(v);
            return <DoneCard key={v.mealId} visit={v} count={count(v)} state={st === "served" ? "Served" : st === "skipped" ? "Skipped by the family" : "Skipped · time over"} served={st === "served"} />;
          })}
        </View>
      ) : null}
      {savedAt && !waiting.some((w) => w.failed) ? <Text style={{ fontSize: 11, color: "#5E637A", textAlign: "center", marginTop: 10 }}>All saved</Text> : null}
    </Page>
  );
}
