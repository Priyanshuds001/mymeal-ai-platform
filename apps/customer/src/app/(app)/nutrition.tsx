import { useState } from "react";
import { Pressable, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import type { LogRow } from "@core/consumption/intake";
import { caloriesView, dayLetter, macrosView, nutrientsView, rangeLabel, scoreDay, shortDay, type DayScore } from "@core/consumption/nutrition";
import { Button, Chip, Loading, Notice, Screen, card } from "../../components";
import { loadNutrition, type NutritionPerson } from "../../nutrition-data";
import { useLoad } from "../../useLoad";
import { colors } from "../../theme";
import { Text } from "../../ui";
import { fresh } from "../../fresh";

type Tab = "calories" | "nutrients" | "macros" | "score";
const TABS: { key: Tab; label: string }[] = [{ key: "calories", label: "Calories" }, { key: "nutrients", label: "Nutrients" }, { key: "macros", label: "Macros" }, { key: "score", label: "Score" }];
const SLOT: Record<string, string> = { breakfast: "Breakfast", lunch: "Lunch", snack: "Snack", dinner: "Dinner" };
const KCAL = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const AMBER = "#F5A623";
const RED = "#E0382F";
const WEEK = 7;

const Title = ({ children, right, small }: { children: string; right?: string; small?: boolean }) => (
  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
    <Text accessibilityRole="header" style={{ fontSize: 15, fontWeight: "800", color: colors.text }}>{children}</Text>
    {right ? <Text style={{ flexShrink: 1, fontSize: small ? 10 : 12, color: colors.muted, textAlign: "right" }}>{right}</Text> : null}
  </View>
);

/** The goal line: a dashed rule, drawn as a bordered empty view. */
const GoalLine = ({ bottom }: { bottom: number }) => <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom, borderTopWidth: 1, borderStyle: "dashed", borderColor: colors.muted, opacity: 0.6 }} />;

function Calories({ p, days, logs }: { p: NutritionPerson; days: NutritionPerson["days"]; logs: LogRow[] }) {
  const v = caloriesView(days, logs, p.personId, p.goals.kcal);
  const H = 100;
  const top = Math.max(p.goals.kcal * 1.15, ...v.days.map((d) => d.kcal ?? 0));
  const hOf = (k: number) => Math.max(8, (k / top) * H);
  const maxSlot = Math.max(1, ...v.byMeal.map((m) => m.kcal));
  return (
    <>
      <View style={{ ...card, borderRadius: 24, padding: 16, marginTop: 14 }}>
        <Title right="Confirmed meals only">Calories per day</Title>
        <View style={{ height: H + 22, marginTop: 14, justifyContent: "flex-end" }}>
          <GoalLine bottom={(p.goals.kcal / top) * H} />
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" }}>
            {v.days.map((d) => (
              <View key={d.date} accessible accessibilityRole="image" accessibilityLabel={d.kcal === null ? `${d.date}: not logged` : `${d.date}: ${KCAL.format(d.kcal)} kcal`} style={{ width: 38, alignItems: "center" }}>
                <Text style={{ fontSize: 10, color: colors.text, fontWeight: "600", marginBottom: 3 }}>{d.kcal === null ? "" : KCAL.format(d.kcal)}</Text>
                {d.kcal === null ? (
                  <View style={{ width: 26, height: 40, borderRadius: 10, borderWidth: 1, borderStyle: "dashed", borderColor: colors.borderStrong }} />
                ) : (
                  <View style={{ width: 26, height: hOf(d.kcal), borderRadius: 10, backgroundColor: colors.lime }} />
                )}
              </View>
            ))}
          </View>
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 6 }}>
          {v.days.map((d) => (
            <View key={d.date} style={{ width: 38, alignItems: "center" }}>
              <Text style={{ fontSize: 11, fontWeight: "800", color: colors.text }}>{d.letter}</Text>
              <Text style={{ fontSize: 10, color: colors.muted }}>{Number(d.date.slice(8))}</Text>
            </View>
          ))}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 }}>
          <View style={{ width: 18, borderTopWidth: 1, borderStyle: "dashed", borderColor: colors.muted }} />
          <Text style={{ fontSize: 12, color: colors.muted }}>Daily goal, {KCAL.format(p.goals.kcal)} kcal</Text>
        </View>
      </View>

      <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
        {[
          { v: v.average === null ? "Not logged" : KCAL.format(v.average), l: "Avg per day" },
          { v: KCAL.format(p.goals.kcal), l: "Daily goal" },
          { v: v.daysOnTarget.text, l: "Days on target" },
        ].map((s) => (
          <View key={s.l} accessible style={{ flex: 1, backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 12 }}>
            <Text style={{ fontSize: 18, fontWeight: "800", color: colors.text }}>{s.v}</Text>
            <Text style={{ fontSize: 11, color: colors.muted }}>{s.l}</Text>
          </View>
        ))}
      </View>

      <View style={{ ...card, borderRadius: 24, padding: 16, marginTop: 10 }}>
        <Text style={{ fontSize: 12, fontWeight: "700", color: colors.muted, marginBottom: 6 }}>Average by meal</Text>
        {v.byMeal.length === 0 ? <Text style={{ fontSize: 13, color: colors.muted, paddingVertical: 6 }}>Nothing confirmed yet.</Text> : null}
        {v.byMeal.map((m) => (
          <View key={m.slot} accessible accessibilityLabel={`${SLOT[m.slot]}: ${KCAL.format(m.kcal)} kcal`} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 8 }}>
            <Text style={{ width: 78, fontSize: 13, fontWeight: "600", color: colors.text }}>{SLOT[m.slot]}</Text>
            <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: colors.track }}>
              <View style={{ width: `${(m.kcal / maxSlot) * 100}%`, height: 8, borderRadius: 4, backgroundColor: colors.lime }} />
            </View>
            <Text style={{ width: 76, textAlign: "right", fontSize: 13, fontWeight: "800", color: colors.text }}>{KCAL.format(m.kcal)} kcal</Text>
          </View>
        ))}
      </View>
    </>
  );
}

// Sample figures from the design board, shown only when the customer asks for the demo. They are not from anyone's meals.
const DEMO: { name: string; value: number; of: number; unit: string; note: string; good: boolean; limit?: boolean }[] = [
  { name: "Fibre", value: 24, of: 30, unit: "g", note: "On track", good: true },
  { name: "Sodium", value: 1980, of: 2300, unit: "mg limit", note: "Under limit", good: true, limit: true },
  { name: "Calcium", value: 640, of: 1000, unit: "mg", note: "Low", good: false },
  { name: "Iron", value: 12, of: 17, unit: "mg", note: "Low", good: false },
  { name: "Vitamin C", value: 70, of: 80, unit: "mg", note: "On track", good: true },
];

function Nutrients() {
  const rows = nutrientsView();
  const [demo, setDemo] = useState(false);
  if (demo) {
    return (
      <>
        <View accessibilityRole="alert" style={{ backgroundColor: "#FFF1D6", borderRadius: 16, padding: 12, marginTop: 14 }}>
          <Text style={{ fontSize: 12, fontWeight: "700", color: "#A35E00" }}>Demo figures, not from your meals. They show how this tab will look once nutrient data is added.</Text>
        </View>
        <View style={{ ...card, borderRadius: 24, padding: 16, marginTop: 10 }}>
          <Title right="Daily value">Daily average, last 7 days</Title>
          {DEMO.map((r) => (
            <View key={r.name} accessible accessibilityLabel={`Demo: ${r.name} ${r.value} of ${r.of} ${r.unit}, ${r.note}`} style={{ paddingVertical: 10 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text }}>{r.name}</Text>
                <View style={{ borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: r.good ? colors.limeTint : "#FFF1D6" }}>
                  <Text style={{ fontSize: 11, fontWeight: "800", color: r.good ? colors.limeDark : "#A35E00" }}>{r.note}</Text>
                </View>
              </View>
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 4, marginTop: 4 }}>
                <Text style={{ fontSize: 20, fontWeight: "800", color: colors.text }}>{new Intl.NumberFormat("en-IN").format(r.value)}</Text>
                <Text style={{ fontSize: 12, color: colors.muted }}>/ {new Intl.NumberFormat("en-IN").format(r.of)} {r.unit}</Text>
              </View>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.track, marginTop: 6, overflow: "hidden" }}>
                <View style={{ width: `${Math.min(100, Math.round((r.value / r.of) * 100))}%`, height: 6, borderRadius: 3, backgroundColor: r.good ? colors.lime : AMBER }} />
              </View>
            </View>
          ))}
        </View>
        <View style={{ ...card, borderRadius: 24, padding: 16, marginTop: 10 }}>
          <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>Calcium is low on 4 of 6 days</Text>
          <Text style={{ fontSize: 12, color: colors.muted, marginTop: 2 }}>Add curd or milk to lunch? You approve every change.</Text>
        </View>
        <View style={{ marginTop: 6 }}><Button label="Hide demo figures" secondary onPress={() => setDemo(false)} /></View>
      </>
    );
  }
  return (
    <View style={{ ...card, borderRadius: 24, padding: 16, marginTop: 14 }}>
      <Title right="Daily value">Daily average, last 7 days</Title>
      {rows.map((r) => (
        <View key={r.name} accessible accessibilityLabel={`${r.name}: ${r.text}`} style={{ paddingVertical: 10 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text }}>{r.name}</Text>
            <Text style={{ fontSize: 13, color: colors.muted }}>{r.text}</Text>
          </View>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.track, marginTop: 6 }} />
        </View>
      ))}
      <Text style={{ fontSize: 12, color: colors.muted, marginTop: 6 }}>We do not have these figures from your meals yet, so none are shown. Nothing is guessed.</Text>
      {/* sample figures are for development only; a released app never offers them */}
      {__DEV__ ? <Button label="Show demo figures (development only)" secondary onPress={() => setDemo(true)} /> : null}
    </View>
  );
}

function Macros({ p, days, logs }: { p: NutritionPerson; days: NutritionPerson["days"]; logs: LogRow[] }) {
  const v = macrosView(days, logs, p.personId, p.goals);
  const COLORS = { carbs: colors.lime, fat: AMBER, protein: RED } as const;
  // each day's stack is that day's macro calories as a share, drawn at a height set by the day's calories
  const byDay = days.map((d) => {
    const one = macrosView([d], logs, p.personId, p.goals);
    const g = (k: "carbs" | "fat" | "protein") => one.rows.find((r) => r.key === k)!.averageG;
    const c = g("carbs"), f = g("fat"), pr = g("protein");
    if (c === null || f === null || pr === null) return { date: d.date, parts: null as null | { key: "carbs" | "fat" | "protein"; kcal: number }[] };
    return { date: d.date, parts: [{ key: "protein" as const, kcal: pr * 4 }, { key: "fat" as const, kcal: f * 9 }, { key: "carbs" as const, kcal: c * 4 }] };
  });
  const maxK = Math.max(1, ...byDay.map((d) => (d.parts ? d.parts.reduce((s, x) => s + x.kcal, 0) : 0)));
  const H = 96;
  return (
    <>
      <View style={{ ...card, borderRadius: 24, padding: 16, marginTop: 14 }}>
        <Title right="Confirmed meals only">Last 7 days</Title>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", height: H, marginTop: 14 }}>
          {byDay.map((d) => {
            return (
              <View key={d.date} style={{ width: 38, alignItems: "center", justifyContent: "flex-end" }} accessible accessibilityRole="image" accessibilityLabel={d.parts ? `${d.date}: macros` : `${d.date}: not logged`}>
                {d.parts ? d.parts.map((x) => <View key={x.key} style={{ width: 14, height: Math.max(4, (x.kcal / maxK) * H * 0.92), borderRadius: 7, backgroundColor: COLORS[x.key], marginTop: 2 }} />) : <View style={{ width: 14, height: 28, borderRadius: 7, borderWidth: 1, borderStyle: "dashed", borderColor: colors.borderStrong }} />}
              </View>
            );
          })}
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 6 }}>
          {days.map((d) => (
            <View key={d.date} style={{ width: 38, alignItems: "center" }}>
              <Text style={{ fontSize: 11, fontWeight: "800", color: colors.text }}>{dayLetter(d.date)}</Text>
              <Text style={{ fontSize: 10, color: colors.muted }}>{Number(d.date.slice(8))}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={{ ...card, borderRadius: 24, padding: 16, marginTop: 10 }}>
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 22, paddingRight: 2 }}>
          <Text style={{ fontSize: 11, color: colors.muted, width: 36, textAlign: "right" }}>Avg</Text>
          <Text style={{ fontSize: 11, color: colors.muted, width: 36, textAlign: "right" }}>Goal</Text>
        </View>
        {v.rows.map((r) => (
          <View key={r.key} accessible accessibilityRole="image" accessibilityLabel={`${r.label}: ${r.averagePct === null ? "not logged" : `${r.averagePct} percent, goal ${r.goalPct} percent`}`} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 9 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS[r.key], marginRight: 10 }} />
            <Text style={{ flex: 1, fontSize: 14, color: colors.text }}>{r.label}{r.averageG === null ? "" : ` (${r.averageG} g)`}</Text>
            <Text style={{ width: 36, textAlign: "right", fontSize: 14, fontWeight: "800", color: colors.text }}>{r.averagePct === null ? "—" : `${r.averagePct}%`}</Text>
            <Text style={{ width: 36, marginLeft: 22, textAlign: "right", fontSize: 14, fontWeight: "800", color: colors.limeDark }}>{r.goalPct}%</Text>
          </View>
        ))}
      </View>

      {v.note ? (
        <View accessible style={{ backgroundColor: colors.limeDark, borderRadius: 24, padding: 16, marginTop: 10 }}>
          <Text style={{ fontSize: 17, fontWeight: "800", color: "#fff" }}>{v.note}</Text>
          <Text style={{ fontSize: 12, color: "#E6F2D3", marginTop: 4 }}>Worked out from the meals you confirmed.</Text>
        </View>
      ) : null}
    </>
  );
}

const scoreColor = (n: number) => (n >= 75 ? colors.lime : n >= 60 ? AMBER : RED);

function Ring({ value }: { value: number }) {
  // an arc from the top, clockwise, as long as the score: drawn as a path so no rotation is needed
  const r = 36;
  const a = (Math.min(99.99, value) / 100) * 2 * Math.PI;
  const d = `M 44 ${44 - r} A ${r} ${r} 0 ${a > Math.PI ? 1 : 0} 1 ${44 + r * Math.sin(a)} ${44 - r * Math.cos(a)}`;
  return (
    <View style={{ width: 88, height: 88, alignItems: "center", justifyContent: "center" }} accessible accessibilityLabel={`Score ${value} out of 100`}>
      <Svg width={88} height={88} viewBox="0 0 88 88" style={{ position: "absolute" }}>
        <Circle cx={44} cy={44} r={r} stroke="#2A2D45" strokeWidth={8} fill="none" />
        <Path d={d} stroke={colors.lime} strokeWidth={8} fill="none" strokeLinecap="round" />
      </Svg>
      <Text style={{ fontSize: 26, fontWeight: "800", color: "#fff" }}>{value}</Text>
      <Text style={{ fontSize: 9, color: "#B9BDD1" }}>out of 100</Text>
    </View>
  );
}

function Score({ p, days, logs, today }: { p: NutritionPerson; days: NutritionPerson["days"]; logs: LogRow[]; today: string }) {
  const scores = days.map((d) => ({ date: d.date, s: scoreDay(d, logs, p.personId, p.goals) }));
  const shown = [...scores].reverse().find((x) => x.s) as { date: string; s: DayScore } | undefined;
  const yesterday = days[days.length - 2]?.date;
  const pill = shown?.date === today ? "Today" : shown?.date === yesterday ? "Yesterday" : null;
  const todayScored = scores[scores.length - 1]?.s;
  return (
    <>
      <View style={{ backgroundColor: colors.ink, borderRadius: 24, padding: 16, marginTop: 14, flexDirection: "row", alignItems: "center", gap: 16 }}>
        {shown ? <Ring value={shown.s.total} /> : null}
        <View style={{ flex: 1 }}>
          {shown ? (
            <>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={{ fontSize: 12, color: "#B9BDD1" }}>{shortDay(shown.date)}</Text>
                {pill ? <View style={{ backgroundColor: colors.limeTint, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 }}><Text style={{ fontSize: 11, fontWeight: "700", color: colors.limeDark }}>{pill}</Text></View> : null}
              </View>
              <Text style={{ fontSize: 22, fontWeight: "800", color: "#fff", marginTop: 2 }}>{shown.s.band}</Text>
            </>
          ) : (
            <Text style={{ fontSize: 18, fontWeight: "800", color: "#fff" }}>No score yet</Text>
          )}
          {!todayScored ? <Text style={{ fontSize: 12, color: "#B9BDD1", marginTop: 2 }}>Today score appears after you confirm your meals.</Text> : null}
        </View>
      </View>

      <View style={{ ...card, borderRadius: 24, padding: 16, marginTop: 10 }}>
        <Title small right="Green 75+ · orange 60 to 74 · red below 60">Last 7 days</Title>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", height: 84, marginTop: 14 }}>
          {scores.map((x) => (
            <View key={x.date} accessible accessibilityLabel={x.s ? `${shortDay(x.date)}: score ${x.s.total}` : `${shortDay(x.date)}: no score`} style={{ width: 38, alignItems: "center", justifyContent: "flex-end" }}>
              <Text style={{ fontSize: 10, fontWeight: "700", color: colors.text, marginBottom: 3 }}>{x.s ? x.s.total : x.date === today ? "soon" : ""}</Text>
              {x.s ? <View style={{ width: 26, height: Math.max(8, (x.s.total / 100) * 56), borderRadius: 8, backgroundColor: scoreColor(x.s.total) }} /> : <View style={{ width: 26, height: 40, borderRadius: 8, borderWidth: 1, borderStyle: "dashed", borderColor: colors.borderStrong }} />}
            </View>
          ))}
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 6 }}>
          {scores.map((x) => <Text key={x.date} style={{ width: 38, textAlign: "center", fontSize: 11, fontWeight: "800", color: colors.text }}>{dayLetter(x.date)}</Text>)}
        </View>
      </View>

      {shown ? (
        <View style={{ ...card, borderRadius: 24, padding: 16, marginTop: 10 }}>
          <Text style={{ fontSize: 11, fontWeight: "800", color: colors.muted, letterSpacing: 0.5 }}>HOW {shown.s.total} WAS MADE</Text>
          {shown.s.parts.map((x) => (
            <View key={x.name} accessible accessibilityLabel={`${x.name}: ${x.points} out of ${x.max}`} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 7 }}>
              <Text style={{ width: 118, fontSize: 13, color: colors.text }}>{x.name}</Text>
              <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.track }}>
                <View style={{ width: `${(x.points / x.max) * 100}%`, height: 6, borderRadius: 3, backgroundColor: x.points / x.max >= 0.75 ? colors.lime : AMBER }} />
              </View>
              <Text style={{ width: 62, textAlign: "right", fontSize: 13, fontWeight: "800", color: colors.text }}>{x.points}/{x.max}</Text>
            </View>
          ))}
          {shown.s.leftOut.map((x) => (
            <View key={x.name} accessible style={{ flexDirection: "row", alignItems: "center", paddingVertical: 7 }}>
              <Text style={{ width: 118, fontSize: 13, color: colors.muted }}>{x.name}</Text>
              <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.track }} />
              <Text style={{ width: 62, textAlign: "right", fontSize: 11, color: colors.muted }}>not scored</Text>
            </View>
          ))}
        </View>
      ) : null}

      <View accessible style={{ backgroundColor: colors.limeTint, borderRadius: 18, padding: 14, marginTop: 10 }}>
        <Text style={{ fontSize: 12, color: colors.limeDark }}>
          {shown ? `Fibre and sodium are not scored yet, so this score is out of the ${shown.s.possible} points that can be scored, scaled to 100. ` : ""}The score is a guide, not a medical measure.
        </Text>
      </View>
    </>
  );
}

/** Nutrition (spec 009 part C, AC-EAT-19 to 22): four tabs over the last 7 days, from confirmed meals only. Boards 01, 03, 05 and 07 of the design. */
function Nutrition() {
  const { data, error, loading } = useLoad(loadNutrition, "nutrition");
  const [tab, setTab] = useState<Tab>("calories");
  const [who, setWho] = useState<string | null>(null);

  const person = data?.people.find((p) => p.personId === who) ?? data?.people[0];
  const week = person ? person.days.slice(-WEEK) : [];
  return (
    <Screen title="Nutrition" header="tab" kicker={week.length ? rangeLabel(week.map((d) => d.date)) : undefined}>
      {error ? <Notice kind="error" text={error} /> : null}
      {loading && !data ? <Loading /> : null}
      {data && !person ? <Text style={{ fontSize: 14, color: colors.muted, marginTop: 20 }}>Confirm your week to see your nutrition here.</Text> : null}
      {person ? (
        <>
          <View accessibilityRole="tablist" style={{ flexDirection: "row", backgroundColor: "#E4E6EE", borderRadius: 18, padding: 4, marginTop: 12 }}>
            {TABS.map((t) => (
              <Pressable key={t.key} accessibilityRole="tab" aria-selected={tab === t.key} accessibilityState={{ selected: tab === t.key }} onPress={() => setTab(t.key)} style={{ flex: 1, minHeight: 44, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: tab === t.key ? "#fff" : "transparent" }}>
                <Text style={{ fontSize: 13, fontWeight: tab === t.key ? "800" : "600", color: tab === t.key ? colors.text : colors.muted }}>{t.label}</Text>
              </Pressable>
            ))}
          </View>
          {data!.people.length > 1 ? (
            <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
              {data!.people.map((p) => <Chip key={p.personId} label={p.name} on={p.personId === person.personId} onPress={() => setWho(p.personId)} />)}
            </View>
          ) : null}
          {tab === "calories" ? <Calories p={person} days={week} logs={data!.logs} /> : null}
          {tab === "nutrients" ? <Nutrients /> : null}
          {tab === "macros" ? <Macros p={person} days={week} logs={data!.logs} /> : null}
          {tab === "score" ? <Score p={person} days={week} logs={data!.logs} today={data!.today} /> : null}
          <Text style={{ fontSize: 11, color: colors.muted, marginTop: 14 }}>Only meals you confirm are counted. These figures are a guide, not medical advice.</Text>
        </>
      ) : null}
    </Screen>
  );
}

export default fresh(Nutrition);
