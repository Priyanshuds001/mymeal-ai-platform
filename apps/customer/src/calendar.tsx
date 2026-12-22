import { useState } from "react";
import { Pressable, View } from "react-native";
import { monthGrid, monthTitle, shiftMonth, type DayRange } from "@core/plan-review/month-grid";
import { colors } from "./theme";
import { Text } from "./ui";

const HEAD = ["M", "T", "W", "T", "F", "S", "S"];
const SPOKEN = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" });

/**
 * The month calendar from the design's "Pause service" board: a title with arrows, Monday-first weekday letters, round day cells.
 * The picked days are lime (the ends solid, the days between tinted); days outside `min` and `max` are greyed and cannot be tapped.
 * Every day has a spoken label ("Thursday 24 December 2026") and a selected state for screen readers.
 */
export function Calendar({ start, range, min, max, today, marked = [], onPick }: { start: string; range: DayRange; min?: string; max?: string; today?: string; marked?: string[]; onPick: (iso: string) => void }) {
  const [at, setAt] = useState(() => ({ year: Number(start.slice(0, 4)), month: Number(start.slice(5, 7)) }));
  const weeks = monthGrid(at.year, at.month);
  const arrow = (delta: number, label: string, glyph: string) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => setAt(shiftMonth(at, delta))} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ fontSize: 22, color: colors.text, fontWeight: "600" }}>{glyph}</Text>
    </Pressable>
  );
  return (
    <View style={{ backgroundColor: colors.card, borderRadius: 20, borderWidth: 1, borderColor: colors.border, padding: 14, marginTop: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text accessibilityRole="header" style={{ fontSize: 16, fontWeight: "800", color: colors.text }}>{monthTitle(at.year, at.month)}</Text>
        <View style={{ flexDirection: "row" }}>
          {arrow(-1, "Previous month", "‹")}
          {arrow(1, "Next month", "›")}
        </View>
      </View>
      <View style={{ flexDirection: "row", marginTop: 6 }}>
        {HEAD.map((h, i) => (
          <Text key={i} style={{ flex: 1, textAlign: "center", fontSize: 12, fontWeight: "700", color: colors.muted }}>{h}</Text>
        ))}
      </View>
      {weeks.map((w, wi) => (
        <View key={wi} style={{ flexDirection: "row", marginTop: 4 }}>
          {w.map((iso, di) => {
            if (!iso) return <View key={di} style={{ flex: 1, height: 44 }} />;
            const off = (!!min && iso < min) || (!!max && iso > max);
            const end = iso === range.start || iso === range.end;
            const between = !!range.start && !!range.end && iso > range.start && iso < range.end;
            const picked = end || between || marked.includes(iso);
            const label = SPOKEN.format(new Date(`${iso}T00:00:00Z`));
            return (
              <Pressable key={di} disabled={off} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: picked, disabled: off }} onPress={() => onPick(iso)}
                style={{ flex: 1, height: 44, alignItems: "center", justifyContent: "center" }}>
                <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: picked ? colors.limeDark : "transparent", borderWidth: iso === today && !picked ? 1.5 : 0, borderColor: colors.text }}>
                  <Text style={{ fontSize: 14, fontWeight: picked || iso === today ? "800" : "600", color: picked ? "#fff" : off ? colors.borderStrong : colors.text }}>{Number(iso.slice(8))}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}
