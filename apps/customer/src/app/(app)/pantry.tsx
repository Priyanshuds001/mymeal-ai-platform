import { useCallback, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { Link, useFocusEffect, useRouter } from "expo-router";
import { filterItems } from "@core/groceries/view";
import { addPantryItemToGroceries, addPantryToGroceries, loadPantry } from "../../grocery-data";
import { Loading, Notice, Screen } from "../../components";
import { Icon } from "../../icons";
import { useRunner } from "../../plan-data";
import { useLoad } from "../../useLoad";
import { colors } from "../../theme";
import { Text } from "../../ui";
import { fresh } from "../../fresh";

const FILTERS = [{ id: "all", label: "All" }, { id: "low", label: "Low" }, { id: "out", label: "Out" }] as const;
const PILL = {
  low: { label: "Low", bg: "#FFF1D6", fg: "#A35E00" },
  out: { label: "Out", bg: "#FDECEA", fg: "#C4281F" },
  in_stock: { label: "In stock", bg: colors.limeTint, fg: "#3F7A0A" },
} as const;

/** The design's "Customer App: Pantry" board (spec 011 AC-PAN-01 to 04): what is at home as the cook last checked it, and adding low or out items to the grocery list. */
function Pantry() {
  const router = useRouter();
  const { data, error, loading, reload } = useLoad(loadPantry, "pantry");
  const first = useRef(true);
  useFocusEffect(useCallback(() => { if (first.current) { first.current = false; return; } void reload(); }, [reload]));
  const { message, busy, run } = useRunner(reload);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [added, setAdded] = useState<Set<string>>(new Set());
  const pantry = data?.kind === "pantry" ? data : null;

  const addOne = (id: string) => run(async () => {
    if (!pantry) return { kind: "error", text: "" };
    const r = await addPantryItemToGroceries(pantry.householdId, id);
    if (!r.ok) return { kind: "error", text: r.text };
    setAdded((s) => new Set(s).add(id));
    // the row itself turns to "Added"; only a problem is worth a message
    return { kind: "notice", text: "" };
  });
  const addAll = () => run(async () => {
    if (!pantry) return { kind: "error", text: "" };
    const r = await addPantryToGroceries(pantry.householdId);
    if (!r.ok) return { kind: "error", text: r.text };
    setAdded(new Set(pantry.view.addable.map((i) => i.ingredientId)));
    return { kind: "notice", text: "" };
  });

  const rows = pantry ? filterItems(pantry.view.items, filter) : [];
  const allAdded = !!pantry && pantry.view.addable.every((i) => added.has(i.ingredientId) || pantry.onList.has(i.ingredientId));
  // the bottom button counts only what is not already on the list
  const toAdd = pantry ? pantry.view.addable.filter((i) => !added.has(i.ingredientId) && !pantry.onList.has(i.ingredientId)).length : 0;
  const addWords = toAdd === 0 ? "Open grocery list" : `Add ${toAdd} ${toAdd === 1 ? "item" : "items"} to groceries`;

  return (
    <Screen title="Pantry" header="bar" back={{ href: "/", label: "Home" }}
      right={<Link href={"/groceries" as never} asChild><Pressable accessibilityRole="button" accessibilityLabel="Grocery list" hitSlop={4} style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" }}><Icon name="plan" size={20} /></Pressable></Link>}
      footer={pantry?.view.addLabel ? (
      <Pressable accessibilityRole="button" accessibilityLabel={addWords} accessibilityState={{ disabled: busy }} disabled={busy} onPress={() => (allAdded ? router.push("/groceries" as never) : void addAll())}
        style={{ height: 52, borderRadius: 26, backgroundColor: colors.ink, alignItems: "center", justifyContent: "center", paddingHorizontal: 18, opacity: busy ? 0.45 : 1 }}>
        <Text style={{ fontSize: 15, fontWeight: "700", color: "#fff" }}>{addWords}</Text>
      </Pressable>
    ) : undefined}>
      {loading && !data ? <Loading /> : null}
      {error ? <Notice kind="error" text={error} /> : null}
      {data?.kind === "no_plan" ? <Notice kind="notice" text="You do not have a home set up yet." /> : null}
      {message?.text ? <View style={{ marginTop: 12 }}><Notice kind={message.kind} text={message.text} /></View> : null}

      {pantry ? (
        <>
          <View style={{ backgroundColor: colors.ink, borderRadius: 28, padding: 16, marginTop: 12 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ fontSize: 14, fontWeight: "700", color: "#fff" }}>At home</Text>
              {pantry.view.checkedLine ? <Text style={{ fontSize: 13, color: "#A9AEC4" }}>{pantry.view.checkedLine}</Text> : null}
            </View>
            <View accessible accessibilityLabel={`${pantry.view.counts.in_stock} in stock, ${pantry.view.counts.low} low, ${pantry.view.counts.out} out`} style={{ flexDirection: "row", gap: 20, marginTop: 12 }}>
              {[
                { n: pantry.view.counts.in_stock, label: "In stock", color: "#fff" },
                { n: pantry.view.counts.low, label: "Low", color: "#F5A623" },
                { n: pantry.view.counts.out, label: "Out", color: "#FF7A70" },
              ].map((c) => (
                <View key={c.label}>
                  <Text style={{ fontSize: 24, fontWeight: "800", color: c.color }}>{c.n}</Text>
                  <Text style={{ fontSize: 12, color: "#A9AEC4" }}>{c.label}</Text>
                </View>
              ))}
            </View>
          </View>

          <View accessibilityRole="tablist" style={{ flexDirection: "row", backgroundColor: colors.border, borderRadius: 24, padding: 4, height: 48, marginTop: 12 }}>
            {FILTERS.map((f) => {
              const on = filter === f.id;
              return (
                <Pressable key={f.id} accessibilityRole="tab" aria-selected={on} accessibilityState={{ selected: on }} accessibilityLabel={f.label} onPress={() => setFilter(f.id)}
                  style={{ flex: 1, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: on ? colors.card : "transparent" }}>
                  <Text style={{ fontSize: 13, fontWeight: on ? "800" : "600", color: on ? colors.text : colors.muted }}>{f.label}</Text>
                </Pressable>
              );
            })}
          </View>

          {pantry.view.emptyText ? <View style={{ marginTop: 12 }}><Notice kind="notice" text={pantry.view.emptyText} /></View> : null}

          {rows.length ? (
            <View style={{ backgroundColor: colors.card, borderRadius: 28, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 16, marginTop: 12 }}>
              {rows.map((i, k) => {
                const pill = PILL[i.word];
                const done = added.has(i.ingredientId) || !!pantry?.onList.has(i.ingredientId);
                return (
                  <View key={i.ingredientId} accessible={i.word === "in_stock"} accessibilityLabel={`${i.name}, ${i.left}, ${pill.label}`}
                    style={{ minHeight: 53, flexDirection: "row", alignItems: "center", gap: 10, borderTopWidth: k ? 1 : 0, borderTopColor: colors.border, paddingVertical: 8 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text }}>{i.name}</Text>
                      <Text style={{ fontSize: 12, color: colors.muted }}>{i.left}</Text>
                    </View>
                    <View style={{ backgroundColor: pill.bg, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 3 }}><Text style={{ fontSize: 11, fontWeight: "700", color: pill.fg }}>{pill.label}</Text></View>
                    {i.word !== "in_stock" ? (
                      <Pressable accessibilityRole="button" accessibilityLabel={done ? `${i.name} is on your grocery list` : `Add ${i.name} to groceries`} accessibilityState={{ disabled: busy || done }} disabled={busy || done} onPress={() => void addOne(i.ingredientId)}
                        style={{ height: 34, minWidth: 54, paddingHorizontal: 14, borderRadius: 17, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center", opacity: done ? 0.45 : 1 }}>
                        <Text style={{ fontSize: 12, fontWeight: "700", color: colors.text }}>{done ? "✓ Added" : "Add"}</Text>
                      </Pressable>
                    ) : null}
                  </View>
                );
              })}
            </View>
          ) : null}

          <Text style={{ fontSize: 12, color: colors.muted, paddingHorizontal: 6, marginTop: 12 }}>Your cook checks the kitchen at each visit. Low and out items can be added to your grocery list.</Text>
        </>
      ) : null}
    </Screen>
  );
}

export default fresh(Pantry);
