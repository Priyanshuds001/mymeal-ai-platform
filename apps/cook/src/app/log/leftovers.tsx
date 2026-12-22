import { useState } from "react";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { halves, leftoversAnswered, setLeftover } from "@core/cook/log";
import { toggle } from "@core/cook/application";
import { Button, Chips, Message, Page } from "../../components";
import { MEMBERS, useLog } from "../../log-state";
import { Amount, Box, EXAMPLE, Heading, LogHeader } from "../../log-ui";
import { Plate } from "../../visit-ui";
import { Text } from "../../ui";
import { colors } from "../../theme";

const DISHES: [string, number, string][] = [["Moong chilla", 6, ""], ["Mint chutney", 1, " bowl"]];
const WHO = [...MEMBERS, "Not sure"];

/** Board 72, step 1: what was left (AC-COOK-24). */
export default function Leftovers() {
  const router = useRouter();
  const [log, set] = useLog();
  const [note, setNote] = useState<string | null>(null);
  const next = () => (leftoversAnswered(log) ? router.push("/log/dishes") : setNote("Mark what was left and who left it, or tap Nothing left."));
  return (
    <Page footer={
      <View style={{ gap: 8 }}>
        <Message text={note} />
        <Button tone="white" label="Nothing left" onPress={() => { set((l) => ({ ...l, leftovers: {}, nothingLeft: true })); router.push("/log/dishes"); }} />
        <Button label="Next: What to make today →" onPress={next} />
      </View>
    }>
      <LogHeader step={1} />
      <Message text={EXAMPLE} />
      <Heading small="1. Leftovers" title="What was left from breakfast?" note="Tap each dish that has some left. This tells the AI how much the family ate. If nothing is left, tap Nothing left." />
      {DISHES.map(([dish, count, unit]) => {
        const left = log.leftovers[dish];
        return (
          <Box key={dish} on={!!left}>
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: !!left }} accessibilityLabel={`${dish} has some left`} onPress={() => { setNote(null); set((l) => setLeftover(l, dish, { halves: left ? 0 : 1 })); }}
              style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 }}>
              <Plate size={40} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>{dish}</Text>
                <Text style={{ fontSize: 12, color: colors.muted }}>{left ? `Made ${count}${unit} · Eaten ${halves(Math.max(0, count * 2 - left.halves)) || "0"} · ${halves(left.halves)} left${left.by.length ? ` · ${left.by.join(", ")}` : ""}` : `Made ${count}${unit} · all eaten`}</Text>
              </View>
              <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: left ? colors.limeDark : colors.card, borderWidth: left ? 0 : 2, borderColor: colors.borderStrong }} />
            </Pressable>
            {left ? (
              <>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 10 }}>
                  <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>Left over</Text>
                  <Amount label={`${dish} left over`} value={halves(left.halves)} onChange={(by) => set((l) => setLeftover(l, dish, { halves: Math.min(count * 2, left.halves + by) }))} />
                </View>
                <Text style={{ fontSize: 11, fontWeight: "800", color: colors.muted, textTransform: "uppercase", marginVertical: 6 }}>Left by</Text>
                <Chips items={WHO} chosen={left.by} onPress={(who) => { setNote(null); set((l) => setLeftover(l, dish, { by: toggle(left.by, who) })); }} />
              </>
            ) : null}
          </Box>
        );
      })}
    </Page>
  );
}
