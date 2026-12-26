import { useState } from "react";
import { FlatList, Pressable, View } from "react-native";
import { feetAndInches, HEIGHTS, openAtCm } from "@core/onboarding/height";
import { indiaToday } from "@core/plan-review/cutoff";
import { Icon } from "./icons";
import { Sheet } from "./sheet";
import { colors } from "./theme";
import { Text } from "./ui";

const ROW = 52;

/** AC-ONB-42: the Height card, drawn like the number cards beside it. A tap opens the list of "180 cm = 5 ft 11 in". */
export function HeightSelect({ value, age, birthDate, onPick }: { value: string; age?: string; birthDate?: string; onPick: (cm: string) => void }) {
  const [open, setOpen] = useState(false);
  const cm = Number(value.trim() || NaN);
  const chosen = Number.isFinite(cm);
  const close = () => setOpen(false);
  // three rows above the starting height, so it opens near the middle of the list
  const first = Math.max(0, openAtCm(value, age, birthDate, indiaToday(new Date())) - HEIGHTS[0].cm - 3);
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={chosen ? `Height ${value} cm, ${feetAndInches(cm)}. Change` : "Choose your height"} aria-expanded={open} onPress={() => setOpen(true)}
        style={{ width: "48.5%", backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.borderStrong, borderRadius: 20, paddingVertical: 10, paddingHorizontal: 14 }}>
        <Text style={{ fontSize: 11, fontWeight: "600", color: colors.muted }}>{chosen ? `Height · ${feetAndInches(cm)}` : "Height"}</Text>
        <View style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 2 }}>
          <Text style={{ fontSize: chosen ? 22 : 16, fontWeight: chosen ? "800" : "600", color: chosen ? colors.text : colors.muted }}>
            {chosen ? value : "Choose"}
            {chosen ? <Text style={{ fontSize: 13, fontWeight: "600", color: colors.muted }}> cm</Text> : null}
          </Text>
          <View style={{ transform: [{ rotate: "90deg" }] }}><Icon name="next" size={18} color={colors.muted} /></View>
        </View>
      </Pressable>
      <Sheet title="Height" open={open} onClose={close}>
        <FlatList data={HEIGHTS} keyExtractor={(h) => String(h.cm)} initialScrollIndex={first} getItemLayout={(_, index) => ({ length: ROW, offset: ROW * index, index })} contentContainerStyle={{ paddingBottom: 32 }}
          renderItem={({ item }) => {
            const on = item.cm === cm;
            return (
              <Pressable accessibilityRole="radio" aria-checked={on} accessibilityState={{ checked: on }} accessibilityLabel={item.label} onPress={() => { onPick(String(item.cm)); close(); }}
                style={{ height: ROW, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: on ? colors.limeTint : colors.card }}>
                <Text style={{ fontSize: 16, fontWeight: on ? "800" : "600", color: colors.text }}>{item.label}</Text>
                {on ? <Icon name="check" size={18} color={colors.limeDark} /> : null}
              </Pressable>
            );
          }} />
      </Sheet>
    </>
  );
}
