import { Text, View } from "react-native";
import type { MealCard } from "@core/plan-review/screen-view";
import { Button, card } from "./components";
import { colors, ui } from "./theme";

const SLOT: Record<string, string> = { breakfast: "Breakfast", lunch: "Lunch", snack: "Snack", dinner: "Dinner" };

/** One meal on the Week and Today screens. Buttons only appear when the rules allow the change (same `canSwap` and `canSkip` as the web app). */
export function MealRow({ m, busy, onSkip, onChange }: { m: MealCard; busy: boolean; onSkip: (key: string) => void; onChange: (key: string) => void }) {
  return (
    <View style={card}>
      <Text style={{ fontSize: 13, fontWeight: "700", color: colors.muted, textTransform: "uppercase" }}>{SLOT[m.slot] ?? m.slot}</Text>
      <Text style={{ fontSize: 18, fontWeight: "600", color: m.skipped ? "#737373" : colors.text, textDecorationLine: m.skipped ? "line-through" : "none" }}>{m.name}</Text>
      <Text style={ui.body}>{m.eaters.map((e) => `${e.name} ${Math.round(e.portion * 10) / 10}×`).join(" · ")}</Text>
      {m.skipped ? <Text style={ui.body}>{m.skippedBecause === "paused" ? "Paused" : "Skipped"}</Text> : null}
      {m.fasting && !m.skipped ? <Text style={{ color: "#92400e", marginTop: 4 }}>Fasting</Text> : null}
      {m.changedAfterConfirm ? <Text style={ui.body}>Changed after you confirmed. Your cook has been told.</Text> : null}
      {m.lockedReason && !m.skipped ? <Text style={ui.body}>{m.lockedReason}</Text> : null}
      {m.canChange ? <Button label={`Change ${m.name}`} secondary disabled={busy} onPress={() => onChange(m.key)} /> : null}
      {m.canSkip ? <Button label={`Skip ${m.name}`} secondary disabled={busy} onPress={() => onSkip(m.key)} /> : null}
    </View>
  );
}
