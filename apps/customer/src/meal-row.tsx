import { Pressable, View } from "react-native";
import { slotTime } from "@core/consumption/home";
import type { MealCard } from "@core/plan-review/screen-view";
import { Chip, card } from "./components";
import { Icon } from "./icons";
import { colors } from "./theme";
import { Text } from "./ui";

const SLOT: Record<string, string> = { breakfast: "Breakfast", lunch: "Lunch", snack: "Snack", dinner: "Dinner" };

/**
 * One meal on the Week and Today screens, drawn like the design's meal rows: slot in small type, the dish in bold, a round "Swap" button
 * on the right. The buttons only appear when the rules allow the change (the same `canChange` and `canSkip` as the web app).
 */
export function MealRow({ m, busy, onSkip, onUndoSkip, onChange, figures, fastNote }: { m: MealCard; busy: boolean; onSkip: (key: string) => void; onUndoSkip: (key: string) => void; onChange: (key: string) => void; figures?: string; fastNote?: string }) {
  const note = m.skipped ? (m.skippedBecause === "paused" ? "Paused" : "Skipped") : m.lockedReason;
  return (
    <View style={card}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        {/* the design shows a dish photo; none are supplied yet, so a plain leaf tile stands in */}
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: 52, height: 52, borderRadius: 14, backgroundColor: colors.limeTint, alignItems: "center", justifyContent: "center" }}>
          <Icon name="leaf" size={22} color={colors.limeDark} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 11, fontWeight: "500", color: colors.muted }}>{`${SLOT[m.slot] ?? m.slot} · ${slotTime(m.slot)}`}</Text>
          <Text style={{ fontSize: 15, fontWeight: "800", color: m.skipped ? colors.muted : colors.text, textDecorationLine: m.skipped ? "line-through" : "none" }}>{m.name}</Text>
          <Text style={{ fontSize: 12, color: colors.muted }}>{figures ?? m.eaters.map((e) => `${e.name} ${Math.round(e.portion * 10) / 10}×`).join(" · ")}</Text>
        </View>
        <View style={{ gap: 2, alignItems: "center" }}>
          {m.canChange ? <Chip label="Swap" accessibilityLabel={`Change ${m.name}`} disabled={busy} onPress={() => onChange(m.key)} /> : null}
          {m.canSkip ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`Skip ${m.name}`} accessibilityState={{ disabled: busy }} disabled={busy} hitSlop={6} onPress={() => onSkip(m.key)} style={{ minHeight: 32, justifyContent: "center" }}>
              <Text style={{ fontSize: 12, fontWeight: "700", color: colors.muted }}>Skip</Text>
            </Pressable>
          ) : null}
          {m.canUndoSkip ? <Chip label="Undo" accessibilityLabel={`Undo skipping ${m.name}`} disabled={busy} onPress={() => onUndoSkip(m.key)} /> : null}
        </View>
      </View>
      {m.fasting && !m.skipped ? <Text style={{ fontSize: 12, fontWeight: "600", color: "#92400E", marginTop: 6 }}>{fastNote ?? "Fasting day"}</Text> : null}
      {m.held ? <Text style={{ fontSize: 12, fontWeight: "700", color: "#7A5200", marginTop: 6 }}>Waiting for a safety check. It will not be cooked yet.</Text> : null}
      {m.changedAfterConfirm && !m.held ? <Text style={{ fontSize: 12, fontWeight: "600", color: colors.limeDark, marginTop: 6 }}>Changed after you confirmed. Your cook has been told.</Text> : null}
      {note ? <Text style={{ fontSize: 12, color: colors.muted, marginTop: 6 }}>{note}</Text> : null}
    </View>
  );
}
