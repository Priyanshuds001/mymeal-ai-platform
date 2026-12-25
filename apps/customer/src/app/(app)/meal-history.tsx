import { useCallback, useState } from "react";
import { Pressable, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { historyView, shortDay, type HistoryWord } from "@core/consumption/nutrition";
import { Chip, Loading, Notice, Screen, card } from "../../components";
import { loadNutrition } from "../../nutrition-data";
import { Icon } from "../../icons";
import { useLoad } from "../../useLoad";
import { colors } from "../../theme";
import { Text } from "../../ui";
import { fresh } from "../../fresh";

const SLOT: Record<string, string> = { breakfast: "Breakfast", lunch: "Lunch", snack: "Snack", dinner: "Dinner" };
const KCAL = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
// the design's small pills: Eaten green, Partly amber, others grey
const PILL: Record<HistoryWord, { label: string; bg: string; fg: string }> = {
  Eaten: { label: "Eaten", bg: colors.limeTint, fg: "#3F7A0A" },
  "Partly eaten": { label: "Partly", bg: "#FFF1D6", fg: "#A35E00" },
  Skipped: { label: "Skipped", bg: "#ECEEF3", fg: colors.muted },
  "Not logged": { label: "Not logged", bg: "#ECEEF3", fg: colors.muted },
};

/**
 * Meal history (spec 009 part C, AC-EAT-23): past days by week or month, each meal as Eaten, Partly, Skipped or Not logged. Board 11 of the
 * design. Meals nobody confirmed show as not logged and are not counted. The download button of the board waits for the report (AC-EAT-24).
 */
function MealHistory() {
  const { data, error, loading, reload } = useLoad(loadNutrition);
  useFocusEffect(useCallback(() => { void reload(); }, [reload]));
  const [range, setRange] = useState<"week" | "month">("week");
  const [who, setWho] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const person = data?.people.find((p) => p.personId === who) ?? data?.people[0];
  const days = person ? (range === "week" ? person.days.slice(-7) : person.days) : [];
  // newest first. Days with no meals are left out, and so is today until something is confirmed: meals not served yet are not "not logged"
  const answered = (d: (typeof days)[number]) => !!person && !!data && d.meals.some((m) => data.logs.some((l) => l.mealId === m.mealId && l.profileId === person.personId));
  const v = person && data ? historyView([...days].reverse().filter((d) => d.meals.length > 0 && (d.date !== data.today || answered(d))), data.logs, person.personId) : null;
  const first = v?.days[0]?.date;
  const expanded = open ?? first ?? null;

  return (
    <Screen title="Meal history" header="bar">
      {error ? <Notice kind="error" text={error} /> : null}
      {loading && !data ? <Loading /> : null}
      {data && !person ? <Text style={{ fontSize: 14, color: colors.muted, marginTop: 20 }}>Confirm your week to see your meal history here.</Text> : null}
      {person && v ? (
        <>
          <View accessible style={{ backgroundColor: colors.ink, borderRadius: 24, padding: 16, marginTop: 14 }}>
            <Text style={{ fontSize: 12, color: "#B9BDD1" }}>{range === "week" ? "This week" : "Last 4 weeks"}</Text>
            <Text style={{ fontSize: 22, fontWeight: "800", color: "#fff", marginTop: 2 }}>{v.summary.confirmedText}</Text>
            <Text style={{ fontSize: 12, color: "#B9BDD1", marginTop: 2 }}>{v.summary.averageKcal === null ? "Nothing confirmed yet" : `Average ${KCAL.format(v.summary.averageKcal)} kcal a day`}</Text>
          </View>

          <View accessibilityRole="tablist" style={{ flexDirection: "row", backgroundColor: "#E4E6EE", borderRadius: 18, padding: 4, marginTop: 12 }}>
            {(["week", "month"] as const).map((r) => (
              <Pressable key={r} accessibilityRole="tab" aria-selected={range === r} accessibilityState={{ selected: range === r }} onPress={() => { setRange(r); setOpen(null); }} style={{ flex: 1, minHeight: 44, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: range === r ? "#fff" : "transparent" }}>
                <Text style={{ fontSize: 14, fontWeight: range === r ? "800" : "600", color: range === r ? colors.text : colors.muted }}>{r === "week" ? "Week" : "Month"}</Text>
              </Pressable>
            ))}
          </View>
          {data!.people.length > 1 ? (
            <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
              {data!.people.map((p) => <Chip key={p.personId} label={p.name} on={p.personId === person.personId} onPress={() => { setWho(p.personId); setOpen(null); }} />)}
            </View>
          ) : null}

          {v.days.length === 0 ? <Text style={{ fontSize: 14, color: colors.muted, marginTop: 20 }}>No meals in this period yet.</Text> : null}
          {v.days.map((d) =>
            d.date === expanded ? (
              <View key={d.date} style={{ ...card, borderRadius: 24, padding: 16, marginTop: 12 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <Text accessibilityRole="header" style={{ fontSize: 16, fontWeight: "800", color: colors.text }}>{shortDay(d.date)}</Text>
                  <Text style={{ fontSize: 12, color: colors.muted }}>{d.kcal === null ? "Not logged" : `${KCAL.format(d.kcal)} kcal`}</Text>
                </View>
                {d.meals.map((m) => {
                  const pill = PILL[m.word];
                  return (
                    <View key={m.slot} accessible accessibilityLabel={`${SLOT[m.slot]}${m.dish ? `, ${m.dish}` : ""}: ${m.word}`} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 7 }}>
                      <Text style={{ width: 74, fontSize: 13, color: colors.muted }}>{SLOT[m.slot]}</Text>
                      <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, fontWeight: "700", color: colors.text }}>{m.dish ?? ""}</Text>
                      <View style={{ backgroundColor: pill.bg, borderRadius: 10, paddingHorizontal: 9, paddingVertical: 3 }}>
                        <Text style={{ fontSize: 11, fontWeight: "700", color: pill.fg }}>{pill.label}</Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            ) : (
              <Pressable key={d.date} accessibilityRole="button" accessibilityLabel={`${shortDay(d.date)}, ${d.confirmedText}. Show meals`} onPress={() => setOpen(d.date)} style={{ ...card, borderRadius: 20, padding: 14, marginTop: 10, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <View>
                  <Text style={{ fontSize: 15, fontWeight: "800", color: colors.text }}>{shortDay(d.date)}</Text>
                  <Text style={{ fontSize: 12, color: colors.muted }}>{d.confirmedText}</Text>
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>{d.kcal === null ? "Not logged" : `${KCAL.format(d.kcal)} kcal`}</Text>
                  <View style={{ transform: [{ rotate: "180deg" }] }}><Icon name="back" size={16} color={colors.muted} /></View>
                </View>
              </Pressable>
            ),
          )}
          <Text style={{ fontSize: 11, color: colors.muted, marginTop: 14 }}>{v.footnote}</Text>
        </>
      ) : null}
    </Screen>
  );
}

export default fresh(MealHistory);
