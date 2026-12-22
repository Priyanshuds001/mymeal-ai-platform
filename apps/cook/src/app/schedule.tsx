import { useState } from "react";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { Card, Message, Page } from "../components";
import { EXAMPLE, Segments, TabHeader } from "../account-ui";
import { Pill, Plate, TabBar, Warning } from "../visit-ui";
import { Text } from "../ui";
import { colors } from "../theme";

const WEEK: [string, number, string][] = [["Mon", 21, "4"], ["Tue", 22, "4"], ["Wed", 23, "3"], ["Thu", 24, "4"], ["Fri", 25, "Off"], ["Sat", 26, "Off"], ["Sun", 27, ""]];
const VISITS: [string, string, boolean][] = [
  ["11:00 am · Baner", "Lunch for 3 · includes upvas", true],
  ["1:30 pm · Kothrud", "Lunch for 2", true],
  ["6:30 pm · Baner", "Dinner for 3", true],
  ["7:30 pm · Kothrud", "Dinner for 2", false],
];

/** Board 51, Schedule. */
export default function Schedule() {
  const router = useRouter();
  const [view, setView] = useState("Week");
  const [day, setDay] = useState(21);
  const chosen = WEEK.find(([, d]) => d === day)!;
  return (
    <Page footer={<TabBar active="Schedule" />}>
      <TabHeader small="Your visits" title="Schedule" icon="calendar" label="Availability and leave" onPress={() => router.push("/availability")} />
      <Message text={EXAMPLE} />
      <Segments items={["Week", "Month"]} value={view} onChange={setView} />
      {view === "Month" ? (
        <Card><Text style={{ fontSize: 13, color: colors.muted }}>The month view is not built yet.</Text></Card>
      ) : (
        <>
          <View style={{ flexDirection: "row", gap: 5, marginTop: 10 }}>
            {WEEK.map(([name, d, count]) => {
              const on = d === day;
              return (
                <Pressable key={d} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${name} ${d} ${count}`} onPress={() => setDay(d)}
                  style={{ flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 14, backgroundColor: on ? colors.limeDark : count === "Off" ? "#E4E6EE" : colors.card }}>
                  <Text style={{ fontSize: 10, color: on ? "#fff" : colors.muted }}>{name}</Text>
                  <Text style={{ fontSize: 16, fontWeight: "800", color: on ? "#fff" : count === "Off" ? colors.muted : colors.text }}>{d}</Text>
                  <Text style={{ fontSize: 10, fontWeight: "700", color: on ? "#fff" : colors.text }}>{count || " "}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 14 }}>
            <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>{chosen[0]} {chosen[1]} Dec</Text>
            {day === 21 ? <Text style={{ fontSize: 12, color: colors.muted }}>2 homes · 4 visits</Text> : null}
          </View>
          {day === 21 ? VISITS.map(([when, what, accepted]) => (
            <Pressable key={when} accessibilityRole="button" onPress={() => router.push(accepted ? "/visit/upvas" : "/job")}>
              <Card>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <Plate size={40} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 11, color: colors.muted }}>{when}</Text>
                    <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>{what}</Text>
                  </View>
                  <Pill text={accepted ? "Accepted" : "Needs reply"} tone={accepted ? "green" : "amber"} />
                </View>
              </Card>
            </Pressable>
          )) : (
            <Card><Text style={{ fontSize: 13, color: colors.muted }}>{chosen[2] === "Off" ? "A leave day." : "The example lists the visits for Mon 21 only."}</Text></Card>
          )}
          <Warning tone="green" bold="Fri 25 and Sat 26 are leave days." text="Our team is arranging cooks for your homes." />
        </>
      )}
    </Page>
  );
}
