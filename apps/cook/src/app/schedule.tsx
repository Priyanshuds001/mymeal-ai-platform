import { useState } from "react";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { clock, title, homeColor } from "@core/cook/visit";
import { addDays, monthName, shortDay, weekdayOf, weekOf } from "@core/cook/schedule";
import { Card, Message, Page } from "../components";
import { Segments, TabHeader } from "../account-ui";
import { indiaToday, readSchedule, useCook, type ScheduleVisit } from "../cook-data";
import { TabBar, Warning } from "../visit-ui";
import { Text } from "../ui";
import { colors } from "../theme";

const ORDER = ["breakfast", "lunch", "snack", "dinner"];
const LOOK = {
  accepted: { label: "Accepted", color: "#3F7A0A", tint: "#F1F8E6" },
  reply: { label: "Needs reply", color: "#B26A00", tint: "#FFF4DC" },
  done: { label: "Done", color: "#5E637A", tint: "#EEF0F5" },
};
const look = (v: ScheduleVisit) => (!v.accepted ? LOOK.reply : v.status === "served" || v.status === "skipped" ? LOOK.done : LOOK.accepted);

/** Board 51, Schedule. */
export default function Schedule() {
  const router = useRouter();
  const today = indiaToday();
  const [view, setView] = useState("Week");
  const [day, setDay] = useState(today);
  const first = `${today.slice(0, 8)}01`;
  const month = Array.from({ length: 31 }, (_, i) => addDays(first, i)).filter((d) => d.startsWith(today.slice(0, 7)));
  const days = view === "Week" ? weekOf(today) : month;
  const { data, error, loading } = useCook(() => readSchedule(days[0], days[days.length - 1]), view);
  const of = (iso: string) => data?.find((d) => d.day === iso);
  const chosen = of(day);
  const visits = [...(chosen?.visits ?? [])].sort((x, y) => x.visitStart.localeCompare(y.visitStart) || ORDER.indexOf(x.slot) - ORDER.indexOf(y.slot));
  const homes = new Set(visits.map((v) => v.code)).size;
  const leave = days.filter((d) => of(d)?.leave);
  const open = (v: ScheduleVisit) => {
    if (!v.accepted) return router.push({ pathname: "/job", params: { id: v.jobId! } });
    // the visit screen opens for the past week, today and tomorrow
    if (day >= addDays(today, -7) && day <= addDays(today, 1)) router.push(`/visit/${v.mealId}`);
  };
  const cell = (d: string) => {
    const info = of(d);
    const on = d === day;
    const off = info?.leave === "approved" || info?.leave === "replacement_found";
    const count = off ? "Off" : info?.visits.length ? String(info.visits.length) : "";
    return (
      <Pressable key={d} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${shortDay(d)} ${count}`} onPress={() => setDay(d)}
        style={{ width: view === "Week" ? undefined : "14.28%", flex: view === "Week" ? 1 : undefined, alignItems: "center", paddingVertical: 8, borderRadius: 14, backgroundColor: on ? colors.limeDark : off ? "#E4E6EE" : colors.card }}>
        {view === "Week" ? <Text style={{ fontSize: 10, color: on ? "#fff" : colors.muted }}>{shortDay(d).slice(0, 3)}</Text> : null}
        <Text style={{ fontSize: 16, fontWeight: "800", color: on ? "#fff" : off ? colors.muted : colors.text }}>{Number(d.slice(8))}</Text>
        <Text style={{ fontSize: 10, fontWeight: "700", color: on ? "#fff" : colors.text }}>{count || " "}</Text>
      </Pressable>
    );
  };
  return (
    <Page footer={<TabBar active="Schedule" />}>
      <TabHeader small="Your visits" title="Schedule" icon="calendar" label="Availability and leave" onPress={() => router.push("/availability")} />
      <Message text={error ?? (loading ? "Loading your schedule…" : null)} />
      <Segments items={["Week", "Month"]} value={view} onChange={(v) => { setDay(today); setView(v); }} />
      {view === "Week" ? (
        <View style={{ flexDirection: "row", gap: 5, marginTop: 10 }}>{days.map(cell)}</View>
      ) : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 10 }}>
          {Array.from({ length: weekdayOf(first) }, (_, i) => <View key={`blank-${i}`} style={{ width: "14.28%" }} />)}
          {days.map(cell)}
        </View>
      )}
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 14 }}>
        <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>{shortDay(day)} {monthName(day)}</Text>
        {visits.length ? <Text style={{ fontSize: 12, color: colors.muted }}>{homes} home{homes === 1 ? "" : "s"} · {visits.length} visit{visits.length === 1 ? "" : "s"}</Text> : null}
      </View>
      {visits.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 8 }}>
          {Object.values(LOOK).map((l) => (
            <View key={l.label} style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
              <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: l.color }} />
              <Text style={{ fontSize: 11, color: colors.muted }}>{l.label}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {[...new Set(visits.map((v) => v.code))].map((code) => {
        const meals = visits.filter((v) => v.code === code);
        const waiting = meals.filter((v) => look(v) === LOOK.reply).length;
        return (
          <Card key={code} accent={homeColor(code)}>
            <Text accessibilityRole="header" style={{ fontSize: 15, fontWeight: "800", color: colors.text }}>{meals.find((v) => v.home)?.home ?? "New home"}</Text>
            <Text style={{ fontSize: 11, color: colors.muted, marginBottom: 4 }}>{[code, meals[0].area, waiting ? `${waiting} need${waiting === 1 ? "s" : ""} your reply` : `${meals.length} accepted`].filter(Boolean).join(" · ")}</Text>
            {meals.map((v) => (
              <Pressable key={`${v.mealId ?? v.jobId}-${v.slot}`} accessibilityRole="button" accessibilityLabel={`${title(v.slot)}, ${look(v).label}`} onPress={() => open(v)}
                style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 6, padding: 8, borderRadius: 14, borderLeftWidth: 4, borderLeftColor: look(v).color, backgroundColor: look(v).tint }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>{title(v.slot)} for {v.people}{v.upvas ? " · includes upvas" : ""}</Text>
                  <Text style={{ fontSize: 11, color: colors.muted }}>{clock(v.visitStart)}</Text>
                </View>
                <Text style={{ fontSize: 11, fontWeight: "800", color: look(v).color }}>{look(v).label}</Text>
              </Pressable>
            ))}
          </Card>
        );
      })}
      {data && !visits.length ? <Card><Text style={{ fontSize: 13, color: colors.muted }}>{chosen?.leave ? "A leave day." : "No visits on this day."}</Text></Card> : null}
      {leave.length ? <Warning tone="green" bold={`Leave asked: ${leave.map((d) => `${shortDay(d)} ${monthName(d)}`).join(", ")}.`} text="Our team arranges cooks for your homes once it is approved." /> : null}
    </Page>
  );
}
