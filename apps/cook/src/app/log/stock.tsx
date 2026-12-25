import { useState } from "react";
import { Pressable, View } from "react-native";
import { Redirect, useRouter } from "expo-router";
import { LEVELS, nextLevel, type Level } from "@core/cook/log";
import { Button, Message, Page } from "../../components";
import { useLog } from "../../log-state";
import { useVisit } from "../../visit-state";
import { Box, Heading, LogHeader } from "../../log-ui";
import { Text, TextInput } from "../../ui";
import { colors } from "../../theme";

const FILL: Record<Level, [number, string]> = { Finished: [0, "#E5392F"], "Almost gone": [0.12, "#F2762B"], Low: [0.3, "#F5A623"], Half: [0.55, "#7DB32E"], Full: [1, "#437B0C"] };

/** Board 76, step 3: how full each jar is (AC-COOK-30). Optional. */
export default function Stock() {
  const router = useRouter();
  const [log, set] = useLog();
  const [others, setOthers] = useState(["Rice", "Toor dal", "Milk"]);
  const [name, setName] = useState("");
  const [item, setItem] = useState("");
  const [amount, setAmount] = useState("");
  const [unit, setUnit] = useState("kg");
  const [{ visit }] = useVisit();
  if (!visit) return <Redirect href="/today" />;
  const used = visit.ingredients;
  const unmarked = used.filter((i) => !log.stock[i.id]).length;
  const addBought = () => {
    const n = Number(amount);
    if (!item.trim() || !(n > 0)) return;
    set((l) => ({ ...l, bought: [...l.bought, { item: item.trim(), amount: n, unit }] }));
    setItem("");
    setAmount("");
  };
  const input = { height: 48, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, paddingHorizontal: 12, fontSize: 14, color: colors.text } as const;
  const jar = (item: string, label = item) => {
    const level = log.stock[item];
    const [full, color] = level ? FILL[level] : [0, colors.borderStrong];
    return (
      <Pressable key={item} accessibilityRole="button" accessibilityLabel={`${label}: ${level ?? "not marked"}. Tap to change`} onPress={() => set((l) => ({ ...l, stock: { ...l.stock, [item]: nextLevel(l.stock[item]) } }))}
        style={{ width: "31%", alignItems: "center", marginTop: 10 }}>
        <View style={{ width: 52, height: 62, borderRadius: 12, borderWidth: 2, borderStyle: level ? "solid" : "dashed", borderColor: color, justifyContent: "flex-end", overflow: "hidden", alignItems: "stretch" }}>
          {level ? <View style={{ height: `${full * 100}%`, backgroundColor: color }} /> : <Text style={{ textAlign: "center", marginBottom: 18, fontSize: 18, fontWeight: "800", color: colors.muted }}>?</Text>}
        </View>
        <Text style={{ fontSize: 12, fontWeight: "700", color: colors.text, marginTop: 4 }}>{label}</Text>
        <Text style={{ fontSize: 11, fontWeight: "700", color: level ? color : colors.muted }}>{level ?? "Tap"}</Text>
      </Pressable>
    );
  };
  return (
    <Page footer={<Button label="Next: Notes →" onPress={() => router.push("/log/notes")} />}>
      <LogHeader step={3} />
      <Heading small="Kitchen stock check" title="How full is each jar? Tap a jar to change it." />
      <Box>
        <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>Used in today cooking (optional)</Text>
        <Text style={{ fontSize: 11, color: colors.muted }}>For {visit.recipe?.name ?? "this meal"}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" }}>{used.map((i) => jar(i.id, i.name))}</View>
        <Text style={{ fontSize: 11, color: colors.muted, textAlign: "center", marginTop: 8 }}>{LEVELS.join(" · ")}</Text>
        {unmarked ? <Text style={{ fontSize: 11, color: colors.muted, marginTop: 4 }}>{unmarked} not marked, that is fine</Text> : null}
      </Box>
      <Box>
        <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>Other items (optional)</Text>
        <Text style={{ fontSize: 11, color: colors.muted }}>Rice, dals, spices, milk, eggs and more</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{others.filter((o) => !used.some((i) => i.name === o || i.name.startsWith(`${o},`))).map((o) => jar(o))}</View>
        <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
          <TextInput accessibilityLabel="Item name" value={name} onChangeText={setName} maxLength={40} placeholder="Item name" placeholderTextColor="#686D84"
            style={{ flex: 1, height: 48, borderRadius: 16, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, fontSize: 14, color: colors.text }} />
          <Button tone="green" label="Add" onPress={() => { if (name.trim() && !others.includes(name.trim()) && !used.some((i) => i.name === name.trim())) setOthers([...others, name.trim()]); setName(""); }} />
        </View>
        <Text style={{ fontSize: 11, color: colors.muted, marginTop: 8 }}>Low and Finished items show in the family's Pantry after you submit.</Text>
      </Box>
      <Box>
        <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>Bought today</Text>
        <Text style={{ fontSize: 11, color: colors.muted }}>If groceries came today, note how much. This shows how long things last.</Text>
        {log.bought.map((b, i) => (
          <View key={`${b.item}-${i}`} style={{ flexDirection: "row", alignItems: "center", marginTop: 8 }}>
            <Text style={{ flex: 1, fontSize: 13, fontWeight: "700", color: colors.text }}>{b.item} · {b.amount} {b.unit}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${b.item}`} hitSlop={12} onPress={() => set((l) => ({ ...l, bought: l.bought.filter((_, j) => j !== i) }))}>
              <Text style={{ fontSize: 18, color: colors.muted }}>×</Text>
            </Pressable>
          </View>
        ))}
        <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
          <TextInput accessibilityLabel="Bought item" value={item} onChangeText={setItem} maxLength={40} placeholder="Item" placeholderTextColor="#686D84" style={[input, { flex: 1, minWidth: 0 }]} />
          <TextInput accessibilityLabel="Bought amount" value={amount} onChangeText={setAmount} maxLength={5} keyboardType="decimal-pad" placeholder="Amount" placeholderTextColor="#686D84" style={[input, { width: 80 }]} />
          <Pressable accessibilityRole="button" accessibilityLabel={`Unit ${unit}. Tap to change`} onPress={() => setUnit(unit === "kg" ? "g" : unit === "g" ? "L" : unit === "L" ? "pieces" : "kg")} style={[input, { justifyContent: "center" }]}>
            <Text style={{ fontSize: 14, color: colors.text }}>{unit}</Text>
          </Pressable>
        </View>
        <View style={{ marginTop: 8 }}><Button tone="white" label="Add bought item" onPress={addBought} /></View>
      </Box>
    </Page>
  );
}
