import { useState } from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";
import { useRouter } from "expo-router";
import { toggleFor, type Made } from "@core/cook/log";
import { Button, Chip, Chips, Message, Page } from "../../components";
import { MEMBERS, useLog } from "../../log-state";
import { Amount, Box, EXAMPLE, Heading, LogHeader } from "../../log-ui";
import { Plate } from "../../visit-ui";
import { Text, TextInput } from "../../ui";
import { colors } from "../../theme";

const GROUPS: Record<string, string[]> = {
  Roti: ["Roti", "Multigrain roti", "Jowar roti"],
  "Bhaji / Sabzi": ["Mixed veg", "Aloo sabzi", "Bhindi", "Baingan", "Cabbage", "Cauliflower", "Palak / Methi", "Matki usal", "Chole", "Rajma", "Paneer bhurji"],
  Rice: ["Plain rice", "Jeera rice", "Brown rice", "Pulao", "Curd rice", "Lemon rice"],
  Dal: ["Toor dal", "Moong dal", "Dal palak", "Dal tadka"],
  Khichdi: ["Moong dal khichdi", "Sabudana khichdi"],
  Salad: ["Kachumber salad", "Cucumber salad"],
  Curd: ["Plain curd", "Raita", "Buttermilk"],
  Sweets: ["Kheer", "Sheera", "Shrikhand", "Ladoo", "Fruit"],
};
const SECOND: Made[] = [
  { name: "Dal palak", amount: 1, for: [] },
  { name: "Jeera rice", amount: 1, for: [] },
];
const USES: Record<string, string> = { "Paneer bhurji": "Paneer · Onion · Tomato · Green chilli · Oil" };
const OPTION: Made[] = [
  { name: "Roti", amount: 6, for: ["Asha", "Aarav"] },
  { name: "Paneer bhurji", amount: 1, for: ["Asha", "Aarav"] },
  { name: "Sabudana khichdi", amount: 1, for: ["Rohan"] },
  { name: "Kachumber salad", amount: 1, for: ["Asha", "Aarav"] },
];

/** Boards 73 to 75, step 2: what was made (AC-COOK-26 to 28). The server's safety re-check (AC-COOK-29) is not connected. */
export default function Dishes() {
  const router = useRouter();
  const [log, set] = useLog();
  const [open, setOpen] = useState<"ai" | "own">("ai");
  const [group, setGroup] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [name, setName] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [picked, setPicked] = useState<1 | 2 | null>(null);
  const [useful, setUseful] = useState<string | null>(null);
  const names =log.made.map((m) => m.name);
  const add = (dish: string, typed?: boolean) => set((l) => ({ ...l, made: l.made.some((m) => m.name === dish) ? l.made.filter((m) => m.name !== dish) : [...l.made, { name: dish, amount: 1, for: [], typed }] }));
  const next = () => (log.made.length ? router.push("/log/stock") : setNote("Add at least one dish that was made."));
  const use = (option: 1 | 2) => {
    set((l) => ({ ...l, made: option === 1 ? OPTION : SECOND }));
    setPicked(option);
    setNote(null);
    setOpen("own");
  };
  const dishCard = (m: Made) => (
    <Box key={m.name}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text style={{ flex: 1, fontSize: 14, fontWeight: "800", color: colors.text }}>{m.name}{m.typed ? " (not checked)" : ""}</Text>
        <Amount label={m.name} value={String(m.amount)} onChange={(by) => set((l) => ({ ...l, made: l.made.map((x) => (x.name === m.name ? { ...x, amount: x.amount + by } : x)).filter((x) => x.amount > 0) }))} />
      </View>
      <Text style={{ fontSize: 12, color: colors.muted, marginVertical: 6 }}>For:</Text>
      <Chips items={MEMBERS} chosen={m.for} onPress={(who) => set((l) => ({ ...l, made: toggleFor(l.made, m.name, who) }))} />
      {USES[m.name] ? <Text style={{ fontSize: 11, color: colors.muted, marginTop: 8 }}>Uses: {USES[m.name]}</Text> : null}
    </Box>
  );
  const section = (key: "ai" | "own", title: string, sub: string) => (
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open === key }} onPress={() => setOpen(key)}>
      <Box>
        <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>{title}</Text>
        <Text style={{ fontSize: 12, color: colors.muted }}>{sub}</Text>
      </Box>
    </Pressable>
  );
  return (
    <Page footer={<><Message text={note} /><Button label="Next: Stock check →" onPress={next} /></>}>
      <LogHeader step={2} />
      <Message text={`${EXAMPLE} Dishes are not checked for allergies here.`} />
      <Heading small="2. New dishes" title="What to make today?" />
      {section("ai", "AI suggestions", picked ? `Option ${picked} selected` : "Meal ideas made for this home")}
      {open === "ai" ? (
        <Box on>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>Suggested for lunch</Text>
            <Pressable accessibilityRole="button" hitSlop={10} onPress={() => setNote("New ideas are not switched on yet.")}><Text style={{ fontSize: 12, fontWeight: "800", color: "#3F7A0A" }}>↻ New ideas</Text></Pressable>
          </View>
          <Text style={{ fontSize: 12, color: colors.muted }}>Light lunch using the morning leftovers.</Text>
          <Box>
            <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>1 · Paneer bhurji, roti, kachumber</Text>
            <Text style={{ fontSize: 12, color: colors.muted }}>Matches today plan · uses leftover chilla × ½</Text>
            {[["From leftovers", "Moong chilla × ½ (for Aarav)"], ["Cook fresh", "Paneer bhurji × 1, Roti × 6, Salad × 1, Khichdi × 1"]].map(([k, v]) => (
              <View key={k} style={{ backgroundColor: k === "Cook fresh" ? colors.limeTint : "#FFF1CF", borderRadius: 12, padding: 10, marginTop: 8 }}>
                <Text style={{ fontSize: 10, fontWeight: "800", color: colors.muted, textTransform: "uppercase" }}>{k}</Text>
                <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>{v}</Text>
              </View>
            ))}
            <Text style={{ fontSize: 10, fontWeight: "800", color: colors.muted, textTransform: "uppercase", marginTop: 10 }}>Each plate</Text>
            {[["Asha", "Paneer bhurji × 1, Roti × 2"], ["Aarav", "Paneer bhurji × ½, Roti × 1"], ["Rohan", "Upvas: Sabudana khichdi × 1"]].map(([who, what]) => (
              <View key={who} style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                <Text style={{ fontSize: 12, fontWeight: "800", color: colors.text }}>{who}</Text>
                <Text style={{ flex: 1, textAlign: "right", fontSize: 12, color: colors.muted }}>{what}</Text>
              </View>
            ))}
            <Text style={{ fontSize: 12, color: colors.muted, marginTop: 8 }}><Text style={{ fontWeight: "800", color: colors.text }}>Prep notes: </Text>little oil, smaller portion and less spice for Aarav. No peanut oil, separate utensils.</Text>
            <Text style={{ fontSize: 12, color: colors.muted, marginTop: 6 }}><Text style={{ fontWeight: "800", color: colors.text }}>How to cook: </Text>Crumble paneer, cook with onion, tomato and green chilli for 6 minutes. Soak sabudana for Rohan khichdi.</Text>
            <Text style={{ fontSize: 10, fontWeight: "800", color: colors.muted, textTransform: "uppercase", marginTop: 10 }}>Per person, about</Text>
            <View style={{ flexDirection: "row", gap: 6, marginTop: 4 }}>
              {[["600", "kcal"], ["32 g", "protein"], ["58 g", "carbs"], ["24 g", "fat"], ["9 g", "fibre"]].map(([n, unit]) => (
                <View key={unit} style={{ flex: 1, alignItems: "center", backgroundColor: colors.track, borderRadius: 10, paddingVertical: 6 }}>
                  <Text style={{ fontSize: 13, fontWeight: "800", color: colors.text }}>{n}</Text>
                  <Text style={{ fontSize: 10, color: colors.muted }}>{unit}</Text>
                </View>
              ))}
            </View>
            <View style={{ flexDirection: "row", gap: 6, marginTop: 8 }}>
              {["Iron", "B12", "Calcium"].map((n) => (
                <Text key={n} style={{ fontSize: 11, fontWeight: "800", color: colors.text, backgroundColor: colors.track, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 }}>{n}</Text>
              ))}
            </View>
            <View style={{ marginTop: 10 }}><Button tone="green" label="Use these dishes" onPress={() => use(1)} /></View>
          </Box>
          <Pressable accessibilityRole="button" accessibilityLabel="Use option 2, dal palak and jeera rice" onPress={() => use(2)}>
            <Box>
              <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>2 · Dal palak and jeera rice</Text>
              <Text style={{ fontSize: 12, color: colors.muted }}>560 kcal · 26 g protein · Light and quick</Text>
            </Box>
          </Pressable>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 10 }}>
            <Text style={{ fontSize: 12, fontWeight: "700", color: colors.muted }}>{useful ?? "Useful?"}</Text>
            {["👍", "👎"].map((v) => (
              <Pressable key={v} accessibilityRole="button" accessibilityLabel={v === "👍" ? "Useful" : "Not useful"} hitSlop={10} onPress={() => setUseful(`You chose ${v}. Ratings are not sent yet.`)}>
                <Text style={{ fontSize: 18 }}>{v}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={{ fontSize: 11, color: colors.muted, marginTop: 8 }}>AI suggestion. Nutrition is approximate, not medical advice. You can change anything.</Text>
        </Box>
      ) : null}
      {section("own", "Choose your own", "Pick dishes, kinds and amounts yourself")}
      {open === "own" ? (
        <>
          <Text style={{ fontSize: 11, fontWeight: "800", color: colors.muted, textTransform: "uppercase", marginTop: 10 }}>From leftovers</Text>
          <Text style={{ fontSize: 12, color: colors.muted, marginBottom: 6 }}>Left from the meal before. Tap to serve it again.</Text>
          <View style={{ flexDirection: "row" }}>
            <Chip label="+ Moong chilla" on={names.includes("Moong chilla")} onPress={() => add("Moong chilla")} />
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
            {[...Object.keys(GROUPS), "Other"].map((g) => {
              const count = (GROUPS[g] ?? []).filter((k) => names.includes(k)).length;
              return (
                <Pressable key={g} accessibilityRole="button" accessibilityLabel={g} onPress={() => (g === "Other" ? setTyping(true) : setGroup(g))}
                  style={{ width: "31%", flexGrow: 1, alignItems: "center", padding: 10, borderRadius: 18, borderWidth: count ? 2 : 1, borderColor: count ? colors.lime : colors.border, backgroundColor: count ? colors.limeTint : colors.card }}>
                  <Plate size={36} />
                  <Text style={{ fontSize: 12, fontWeight: "800", color: colors.text, textAlign: "center" }}>{g}</Text>
                  <Text style={{ fontSize: 11, color: colors.muted }}>{g === "Other" ? "Type a name" : count ? `${count} added` : `${GROUPS[g].length} kinds`}</Text>
                </Pressable>
              );
            })}
          </View>
          {typing ? (
            <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
              <TextInput accessibilityLabel="Dish name" value={name} onChangeText={setName} maxLength={60} placeholder="Type a name" placeholderTextColor="#9399AE"
                style={{ flex: 1, height: 48, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, paddingHorizontal: 12, fontSize: 14, color: colors.text }} />
              <Button tone="green" label="Add" onPress={() => { if (name.trim() && !names.includes(name.trim())) add(name.trim(), true); setName(""); setTyping(false); }} />
            </View>
          ) : null}
          <Text style={{ fontSize: 11, fontWeight: "800", color: colors.muted, textTransform: "uppercase", marginTop: 14 }}>What you are making{picked ? ` · from AI option ${picked}` : ""}</Text>
          {log.made.map(dishCard)}
          <Text style={{ fontSize: 11, color: colors.muted, marginTop: 8 }}>Everyone in the Kulkarni Family home is listed, so you can say who each dish was made for. Rohan is fasting today.</Text>
          {log.made.length ? <Text style={{ fontSize: 12, fontWeight: "800", color: colors.text, marginTop: 8 }}>{log.made.map((m) => `${m.name} × ${m.amount}`).join(", ")}</Text> : null}
        </>
      ) : null}
      <Modal visible={group !== null} transparent animationType="slide" onRequestClose={() => setGroup(null)}>
        <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(18,20,42,0.45)" }}>
          <View accessibilityViewIsModal style={{ maxHeight: "70%", backgroundColor: colors.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20 }}>
            <Text style={{ fontSize: 18, fontWeight: "800", color: colors.text }}>{group}</Text>
            <Text style={{ fontSize: 12, color: colors.muted, marginBottom: 12 }}>Which one? Tap all that were made.</Text>
            <ScrollView>
              <Chips items={group ? [...GROUPS[group], "+ Other kind"] : []} chosen={names} onPress={(dish) => { setNote(null); if (dish === "+ Other kind") { setGroup(null); setTyping(true); } else add(dish); }} />
              {log.made.filter((m) => group && GROUPS[group].includes(m.name)).map(dishCard)}
            </ScrollView>
            <View style={{ marginTop: 14 }}><Button label="Done" onPress={() => setGroup(null)} /></View>
          </View>
        </View>
      </Modal>
    </Page>
  );
}
