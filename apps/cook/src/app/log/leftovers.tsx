import { useState } from "react";
import { Pressable, View } from "react-native";
import { Redirect, useRouter } from "expo-router";
import { halves, leftoversAnswered, setLeftover } from "@core/cook/log";
import { toggle } from "@core/cook/application";
import { Button, Chips, Message, Page } from "../../components";
import { useLog } from "../../log-state";
import { useVisit } from "../../visit-state";
import { Amount, Box, Heading, LogHeader } from "../../log-ui";
import { Plate } from "../../visit-ui";
import { Text } from "../../ui";
import { colors } from "../../theme";

/** Board 72, step 1: what was left (AC-COOK-24). */
export default function Leftovers() {
  const router = useRouter();
  const [log, set] = useLog();
  const [note, setNote] = useState<string | null>(null);
  const [{ visit }] = useVisit();
  if (!visit) return <Redirect href="/today" />;
  const previous = visit.previous;
  const dishes = previous ? [previous.dish] : [];
  const who = [...visit.members, { id: "unsure", name: "Not sure" }];
  const nameOf = (id: string) => who.find((w) => w.id === id)?.name ?? "";
  const nothing = () => { set((l) => ({ ...l, leftovers: {}, nothingLeft: true })); router.push("/log/dishes"); };
  const next = () => {
    if (!previous) return nothing();
    if (leftoversAnswered(log)) return router.push("/log/dishes");
    setNote("Mark what was left and who left it, or tap Nothing left.");
  };
  return (
    <Page footer={
      <View style={{ gap: 8 }}>
        <Message text={note} />
        <Button tone="white" label="Nothing left" onPress={nothing} />
        <Button label="Next: What to make today →" onPress={next} />
      </View>
    }>
      <LogHeader step={1} />
      <Heading small="1. Leftovers" title={previous ? `What was left from ${previous.slot}?` : "No earlier meal today"} note={previous ? "Tap each dish that has some left. This shows how much the family ate. If nothing is left, tap Nothing left." : "There is nothing to carry over. Tap Next."} />
      {dishes.map((dish) => {
        const left = log.leftovers[dish];
        return (
          <Box key={dish} on={!!left}>
            <Pressable accessibilityRole="checkbox" aria-checked={!!left} accessibilityState={{ checked: !!left }} accessibilityLabel={`${dish} has some left`} onPress={() => { setNote(null); set((l) => setLeftover(l, dish, { halves: left ? 0 : 1 })); }}
              style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 }}>
              <Plate size={40} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>{dish}</Text>
                <Text style={{ fontSize: 12, color: colors.muted }}>{left ? `${halves(left.halves)} left${left.by.length ? ` · ${left.by.map(nameOf).join(", ")}` : ""}` : "All eaten"}</Text>
              </View>
              <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: left ? colors.limeDark : colors.card, borderWidth: left ? 0 : 2, borderColor: colors.borderStrong }} />
            </Pressable>
            {left ? (
              <>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 10 }}>
                  <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>Left over</Text>
                  <Amount label={`${dish} left over`} value={halves(left.halves)} onChange={(by) => set((l) => setLeftover(l, dish, { halves: Math.min(40, left.halves + by) }))} />
                </View>
                <Text style={{ fontSize: 11, fontWeight: "800", color: colors.muted, textTransform: "uppercase", marginVertical: 6 }}>Left by</Text>
                <Chips items={who.map((w) => w.name)} chosen={left.by.map(nameOf)} onPress={(name) => { setNote(null); const id = who.find((w) => w.name === name)!.id; set((l) => setLeftover(l, dish, { by: toggle(left.by, id) })); }} />
              </>
            ) : null}
          </Box>
        );
      })}
    </Page>
  );
}
