import { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";
import { Redirect, useRouter } from "expo-router";
import { amount } from "@core/cook/visit";
import { applyChecks, dishProblems, toggleFor, uncheckedProblems, type DishCheck, type Made } from "@core/cook/log";
import type { Idea } from "@core/cook/dish-service";
import { askDishes } from "../../cook-data";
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
/** Boards 73 to 75, step 2: what was made (AC-COOK-26 to 28, AC-CKR-11). The server checks library dishes; a typed one stays "not checked". */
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
  const [turn, setTurn] = useState(0);
  const [ideas, setIdeas] = useState<Idea[] | null>(null);
  const [ideasNote, setIdeasNote] = useState("Looking for ideas…");
  const [results, setResults] = useState<DishCheck[]>([]);
  const [card, setCard] = useState<string | null>(null);
  const mealId = visit?.mealId;
  const chosen = log.made.map((m) => m.name).join("|");
  const who = log.made.map((m) => m.for.join(",")).join("|");

  useEffect(() => {
    if (!mealId) return;
    let live = true;
    void askDishes({ mealId, turn }).then((r) => {
      if (!live) return;
      if (!r.ok) return setIdeasNote(r.signIn ? r.message : "Ideas could not be loaded. Check your connection.");
      setIdeas(r.data.suggestions ?? []);
      setIdeasNote(r.data.suggestions?.length ? "" : "No other safe ideas for this meal. Cook the planned dish.");
    });
    return () => { live = false; };
  }, [mealId, turn]);

  useEffect(() => {
    if (!mealId || !chosen) return;
    let live = true;
    void askDishes({ mealId, check: chosen.split("|") }).then((r) => { if (live && r.ok) setResults(r.data.results); });
    return () => { live = false; };
  }, [mealId, chosen]);

  useEffect(() => {
    if (visit) set((l) => ({ ...l, made: applyChecks(l.made, visit.recipe?.name ?? "", visit.eaters.map((e) => e.id), results) }));
  }, [results, chosen, who, visit, set]);

  if (!visit) return <Redirect href="/today" />;
  const planned = visit.recipe?.name ?? "";
  const eaters = visit.eaters.map((e) => e.id);
  const members = visit.members.map((m) => m.name);
  const nameOf = (id: string) => visit.members.find((m) => m.id === id)?.name ?? "";
  const idOf = (name: string) => visit.members.find((m) => m.name === name)!.id;
  const names = log.made.map((m) => m.name);
  const leftover = Object.keys(log.leftovers);
  const add = (dish: string) => set((l) => ({ ...l, made: l.made.some((m) => m.name === dish) ? l.made.filter((m) => m.name !== dish) : [...l.made, { name: dish, amount: 1, for: [], typed: dish !== planned }] }));
  const problemsOf = (made: Made[]) => [...dishProblems(made, results), ...uncheckedProblems(made, planned, results, visit.avoid)];
  const problems = problemsOf(log.made);
  const next = () => (!log.made.length ? setNote("Add at least one dish that was made.") : problems.length ? setNote(problems.join(" ")) : router.push("/log/stock"));
  const chooseIdea = (dish: string) => {
    set((l) => ({ ...l, made: [...l.made.filter((m) => m.name !== dish), { name: dish, amount: 1, for: eaters }] }));
    setNote(null);
    setOpen("own");
  };
  const choosePlanned = () => {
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
      {problemsOf([m]).map((why) => <Text key={why} accessibilityRole="alert" style={{ fontSize: 12, fontWeight: "800", color: "#C62828", marginTop: 6 }}>{why}</Text>)}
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
      {visit.avoid.length ? <Warning tone="red" bold={`Allergy: ${visit.avoid.join(", ")}.`} text="Listed dishes are checked for each person. A typed dish is only checked by its name." /> : null}
      <Heading small="2. New dishes" title="What to make today?" />
      {section("ai", "AI suggestions", picked ? "The planned meal is selected" : "Meal ideas made for this home")}
      {open === "ai" ? (
        <Box on>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={{ fontSize: 11, fontWeight: "800", color: "#fff", backgroundColor: colors.limeDark, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2, overflow: "hidden" }}>AI</Text>
            <Text style={{ flex: 1, fontSize: 15, fontWeight: "800", color: colors.text }}>Suggested for {visit.slot}</Text>
            <Pressable accessibilityRole="button" hitSlop={12} onPress={() => { setIdeasNote("Looking for ideas…"); setTurn((n) => n + 1); }}>
              <Text style={{ fontSize: 13, fontWeight: "800", color: "#3F7A0A" }}>↻ New ideas</Text>
            </Pressable>
          </View>
          {[
            ...(planned ? [{ name: planned, sub: "Matches today's plan", method: visit.recipe?.method ?? "", idea: null as Idea | null }] : []),
            ...(ideas ?? []).map((i) => ({ name: i.name, sub: `${i.kcal} kcal · ${i.proteinG} g protein`, method: i.method, idea: i })),
          ].map((c, n) => {
            const expanded = (card ?? planned) === c.name;
            return (
              <Box key={c.name}>
                <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setCard(expanded ? "" : c.name)} style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 }}>
                  <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: colors.limeTint, alignItems: "center", justifyContent: "center" }}>
                    <Text style={{ fontSize: 12, fontWeight: "800", color: "#3F7A0A" }}>{n + 1}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 15, fontWeight: "800", color: colors.text }}>{c.name}</Text>
                    <Text style={{ fontSize: 12, color: colors.muted }}>{c.sub}</Text>
                  </View>
                </Pressable>
                {expanded ? (
                  <>
                    <Text style={{ fontSize: 12, color: colors.muted, marginTop: 6 }}>For {visit.eaters.map((e) => e.name).join(", ")}</Text>
                    {c.method ? <Text style={{ fontSize: 12, color: colors.text, marginTop: 8 }}><Text style={{ fontWeight: "800" }}>How to cook: </Text>{c.method}</Text> : null}
                    {c.idea ? (
                      <>
                        <Text style={{ fontSize: 11, fontWeight: "800", color: colors.muted, textTransform: "uppercase", marginTop: 10 }}>Per serving, about</Text>
                        <View style={{ flexDirection: "row", gap: 6, marginTop: 6 }}>
                          {([[`${c.idea.kcal}`, "kcal"], [`${c.idea.proteinG} g`, "protein"], [`${c.idea.carbsG} g`, "carbs"], [`${c.idea.fatG} g`, "fat"], [`${c.idea.fibreG} g`, "fibre"]] as const).map(([value, label]) => (
                            <View key={label} style={{ flex: 1, alignItems: "center", borderRadius: 14, backgroundColor: colors.page, paddingVertical: 8 }}>
                              <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>{value}</Text>
                              <Text style={{ fontSize: 10, color: colors.muted }}>{label}</Text>
                            </View>
                          ))}
                        </View>
                      </>
                    ) : null}
                    <View style={{ marginTop: 10 }}><Button tone="green" label="Use these dishes" onPress={c.idea ? () => chooseIdea(c.name) : choosePlanned} /></View>
                  </>
                ) : null}
              </Box>
            );
          })}
          {!planned ? <Text style={{ fontSize: 13, color: colors.muted, marginTop: 6 }}>No recipe is set for this meal.</Text> : null}
          {ideasNote ? <Text style={{ fontSize: 11, color: colors.muted, marginTop: 8 }}>{ideasNote}</Text> : null}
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
              <TextInput accessibilityLabel="Dish name" value={name} onChangeText={setName} maxLength={60} placeholder="Type a name" placeholderTextColor="#686D84"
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
