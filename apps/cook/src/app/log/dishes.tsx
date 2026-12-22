import { useState } from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";
import { Redirect, useRouter } from "expo-router";
import { amount } from "@core/cook/visit";
import { toggleFor, type Made } from "@core/cook/log";
import { Button, Chip, Chips, Message, Page } from "../../components";
import { useLog } from "../../log-state";
import { useVisit } from "../../visit-state";
import { Amount, Box, Heading, LogHeader } from "../../log-ui";
import { Plate, Warning } from "../../visit-ui";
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
/** Boards 73 to 75, step 2: what was made (AC-COOK-26 to 28). Only the planned dish has been safety-checked; the database marks every other one "not checked". */
export default function Dishes() {
  const router = useRouter();
  const [log, set] = useLog();
  const [open, setOpen] = useState<"ai" | "own">("ai");
  const [group, setGroup] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [name, setName] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [picked, setPicked] = useState(false);
  const [{ visit }] = useVisit();
  if (!visit) return <Redirect href="/today" />;
  const planned = visit.recipe?.name ?? "";
  const eaters = visit.eaters.map((e) => e.id);
  const members = visit.members.map((m) => m.name);
  const nameOf = (id: string) => visit.members.find((m) => m.id === id)?.name ?? "";
  const idOf = (name: string) => visit.members.find((m) => m.name === name)!.id;
  const names = log.made.map((m) => m.name);
  const leftover = Object.keys(log.leftovers);
  const add = (dish: string) => set((l) => ({ ...l, made: l.made.some((m) => m.name === dish) ? l.made.filter((m) => m.name !== dish) : [...l.made, { name: dish, amount: 1, for: [], typed: dish !== planned }] }));
  const next = () => (log.made.length ? router.push("/log/stock") : setNote("Add at least one dish that was made."));
  const use = () => {
    set((l) => ({ ...l, made: [...l.made.filter((m) => m.name !== planned), { name: planned, amount: 1, for: eaters }] }));
    setPicked(true);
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
      <Chips items={members} chosen={m.for.map(nameOf)} onPress={(who) => set((l) => ({ ...l, made: toggleFor(l.made, m.name, idOf(who)) }))} />
      {m.name === planned && visit.ingredients.length ? <Text style={{ fontSize: 11, color: colors.muted, marginTop: 6 }}>Uses: {visit.ingredients.map((x) => `${x.name} ${amount(x.grams)}`).join(" · ")}</Text> : null}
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
      {visit.avoid.length ? <Warning tone="red" bold={`Allergy: ${visit.avoid.join(", ")}.`} text="Only the planned dish has been checked. Others are saved as not checked." /> : null}
      <Heading small="2. New dishes" title="What to make today?" />
      {section("ai", "AI suggestions", picked ? "The planned meal is selected" : "Today's planned meal for this home")}
      {open === "ai" ? (
        <Box on>
          <Text style={{ fontSize: 12, fontWeight: "800", color: colors.muted, textTransform: "uppercase" }}>Planned for {visit.slot}</Text>
          {planned ? (
            <Box>
              <Text style={{ fontSize: 15, fontWeight: "800", color: colors.text }}>{planned}</Text>
              <Text style={{ fontSize: 12, color: colors.muted, marginTop: 4 }}>For {visit.eaters.map((e) => e.name).join(", ")}</Text>
              <View style={{ marginTop: 10 }}><Button tone="green" label="Use these dishes" onPress={use} /></View>
            </Box>
          ) : <Text style={{ fontSize: 13, color: colors.muted, marginTop: 6 }}>No recipe is set for this meal.</Text>}
          <Text style={{ fontSize: 11, color: colors.muted, marginTop: 8 }}>Other AI ideas are not switched on yet.</Text>
        </Box>
      ) : null}
      {section("own", "Choose your own", "Pick dishes, kinds and amounts yourself")}
      {open === "own" ? (
        <>
          {leftover.length ? (
            <>
              <Text style={{ fontSize: 11, fontWeight: "800", color: colors.muted, textTransform: "uppercase", marginTop: 10 }}>From leftovers</Text>
              <Text style={{ fontSize: 12, color: colors.muted, marginBottom: 6 }}>Left from the meal before. Tap to serve it again.</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {leftover.map((dish) => <Chip key={dish} label={`+ ${dish}`} on={names.includes(dish)} onPress={() => add(dish)} />)}
              </View>
            </>
          ) : null}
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
              <Button tone="green" label="Add" onPress={() => { if (name.trim() && !names.includes(name.trim())) add(name.trim()); setName(""); setTyping(false); }} />
            </View>
          ) : null}
          <Text style={{ fontSize: 11, fontWeight: "800", color: colors.muted, textTransform: "uppercase", marginTop: 14 }}>What you are making{picked ? ` · from the plan` : ""}</Text>
          {log.made.map(dishCard)}
          <Text style={{ fontSize: 11, color: colors.muted, marginTop: 8 }}>Everyone in the {visit.householdName} home is listed, so you can say who each dish was made for.{visit.fasting.length ? ` Fasting today: ${visit.fasting.map((f) => f.name).join(", ")}.` : ""}</Text>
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
