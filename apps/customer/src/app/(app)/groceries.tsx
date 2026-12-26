import { withCookTold } from "@core/plan-review/told";
import { hasCook } from "../../truth";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { Link, useFocusEffect } from "expo-router";
import type { GroceryItemView } from "@core/groceries/view";
import { askForSwap, loadGrocery, sendToCook, setItem, useSwap } from "../../grocery-data";
import { Loading, Notice, Screen } from "../../components";
import { Icon } from "../../icons";
import { useRunner } from "../../plan-data";
import { useLoad } from "../../useLoad";
import { colors } from "../../theme";
import { Text } from "../../ui";
import { fresh } from "../../fresh";

const AMBER = { bg: "#FFF1D6", text: "#5A3A00", tag: "#A35E00" };

/** The design's "Customer App: Groceries" board (spec 011 AC-GRO-01 to 05, AC-UNA-01, 02): the week's list, tick what is bought, swap what the shop does not have, tell the cook. */
function Groceries() {
  const { data, error, loading, reload } = useLoad(loadGrocery, "grocery");
  const first = useRef(true);
  useFocusEffect(useCallback(() => { if (first.current) { first.current = false; return; } void reload(); }, [reload]));
  const { message, busy, run } = useRunner(reload);
  const list = data?.kind === "list" ? data : null;
  const [cook, setCook] = useState(false);
  useEffect(() => { void hasCook(list?.householdId).then(setCook); }, [list?.householdId]);

  const toggle = (item: GroceryItemView) => run(async () => {
    const r = await setItem(item.id, item.state === "ready" ? "undo" : "mark_ready");
    return r.ok ? { kind: "notice", text: "" } : { kind: "error", text: r.text };
  });
  const unavailable = (item: GroceryItemView) => run(async () => {
    const r = await setItem(item.id, "mark_unavailable");
    if (!r.ok) return { kind: "error", text: r.text };
    const s = await askForSwap(item.id);
    return s.ok ? { kind: "notice", text: s.value === "offered" ? "" : s.value } : { kind: "error", text: s.text };
  });
  const choose = (item: GroceryItemView, take: boolean) => run(async () => {
    const r = take && item.offer ? await useSwap(item.offer.swapId) : await setItem(item.id, "keep");
    return r.ok ? { kind: "notice", text: "" } : { kind: "error", text: r.text };
  });
  const send = () => run(async () => {
    if (!list) return { kind: "error", text: "" };
    const r = await sendToCook(list.householdId);
    if (!r.ok) return { kind: "error", text: r.text };
    return { kind: "notice", text: r.value === 0 ? "Nothing new to send yet. Tick what you have bought first." : cook ? "Sent. Your cook has a notification and can tap it to see these items." : "Saved. No cook is assigned yet." };
  });

  return (
    <Screen title="Groceries" header="bar" back={{ href: "/", label: "Home" }}
      footer={list ? (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>{list.view.leftLine}</Text>
        <Text style={{ fontSize: 12, color: colors.muted }}>{!cook ? "No cook is assigned yet" : list.view.sentToCook ? "Sent to your cook" : "Your cook is told what is ready"}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Send list to cook" accessibilityState={{ disabled: busy || !list.view.anyReady }} disabled={busy || !list.view.anyReady} onPress={() => void send()}
        style={{ height: 52, paddingHorizontal: 22, borderRadius: 26, backgroundColor: colors.ink, alignItems: "center", justifyContent: "center", opacity: busy || !list.view.anyReady ? 0.45 : 1 }}>
        <Text style={{ fontSize: 14, fontWeight: "700", color: "#fff" }}>Send list to cook</Text>
      </Pressable>
    </View>
      ) : undefined}
      right={<Link href={"/pantry" as never} asChild><Pressable accessibilityRole="button" accessibilityLabel="Pantry" hitSlop={4} style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" }}><Icon name="bag" size={20} /></Pressable></Link>}>
      {loading && !data ? <Loading /> : null}
      {error ? <Notice kind="error" text={error} /> : null}
      {data?.kind === "no_plan" ? <Notice kind="notice" text="You do not have a plan yet. Your grocery list appears once your week is confirmed." /> : null}
      {data?.kind === "not_confirmed" ? <Notice kind="notice" text="Confirm your week to see the grocery list." /> : null}
      {message?.text ? <View style={{ marginTop: 12 }}><Notice kind={message.kind} text={message.text} /></View> : null}

      {list ? (
        <>
          <View style={{ backgroundColor: colors.ink, borderRadius: 28, padding: 16, marginTop: 12 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ fontSize: 14, fontWeight: "700", color: "#fff" }}>This week's list</Text>
              <Text style={{ fontSize: 13, color: "#A9AEC4" }}>{list.view.readyLine}</Text>
            </View>
            <View accessibilityRole="progressbar" accessibilityLabel={list.view.readyLine} style={{ height: 6, borderRadius: 3, backgroundColor: "#2A2D45", marginTop: 12, overflow: "hidden" }}>
              <View style={{ width: `${Math.round(list.view.progress * 100)}%`, height: 6, backgroundColor: colors.lime }} />
            </View>
            <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 10 }}>
              <Text style={{ fontSize: 12, color: "#A9AEC4" }}>{list.view.subtitle}</Text>
              <Text style={{ fontSize: 12, color: "#A9AEC4" }}>Bought by: you</Text>
            </View>
          </View>

          {list.view.empty ? <View style={{ marginTop: 12 }}><Notice kind="notice" text="Nothing to buy this week. Everything is in your Pantry." /></View> : null}

          {list.view.sections.length ? (
            <View style={{ backgroundColor: colors.card, borderRadius: 28, borderWidth: 1, borderColor: colors.border, paddingTop: 4, paddingHorizontal: 16, paddingBottom: 8, marginTop: 12 }}>
              {list.view.sections.map((s) => (
                <View key={s.title}>
                  <Text accessibilityRole="header" style={{ fontSize: 11, fontWeight: "700", color: colors.muted, letterSpacing: 0.6, marginTop: 14, marginBottom: 4 }}>{s.title.toUpperCase()}</Text>
                  {s.items.map((i) => {
                    const done = i.state === "ready";
                    const off = i.state === "unavailable";
                    return (
                      <View key={i.id}>
                        <Pressable accessibilityRole="checkbox" aria-checked={done} accessibilityState={{ checked: done, disabled: busy || off }} accessibilityLabel={`${i.name}, ${i.quantity}${off ? ", unavailable" : ""}`}
                          accessibilityHint={off ? undefined : "Double tap to tick it off. Press and hold if the shop does not have it."} disabled={busy || off}
                          accessibilityActions={off ? [] : [{ name: "unavailable", label: "Shop does not have it" }]} onAccessibilityAction={() => void unavailable(i)}
                          onPress={() => void toggle(i)} onLongPress={() => void unavailable(i)}
                          style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12 }}>
                          <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: done ? colors.lime : colors.borderStrong, backgroundColor: done ? colors.lime : colors.card, alignItems: "center", justifyContent: "center" }}>
                            {done ? <Icon name="check" size={14} color="#fff" stroke={3} /> : null}
                          </View>
                          <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8 }}>
                            <Text style={{ fontSize: 14, fontWeight: done ? "400" : "700", color: done ? colors.muted : colors.text, textDecorationLine: done ? "line-through" : "none" }}>{i.name}</Text>
                            {off ? <Text style={{ fontSize: 11, fontWeight: "700", color: AMBER.tag }}>Unavailable</Text> : null}
                          </View>
                          <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text }}>{i.quantity}</Text>
                        </Pressable>
                        {off && i.offer ? (
                          <View style={{ backgroundColor: AMBER.bg, borderRadius: 16, padding: 12, marginBottom: 8, gap: 10 }}>
                            <Text style={{ fontSize: 12, color: AMBER.text }}><Text style={{ fontWeight: "700", color: AMBER.text }}>{i.offer.lead}</Text> {i.offer.tail}</Text>
                            <View style={{ flexDirection: "row", gap: 8 }}>
                              <Pressable accessibilityRole="button" accessibilityLabel={i.offer.useLabel} disabled={busy} onPress={() => void choose(i, true)} style={{ height: 36, minWidth: 44, paddingHorizontal: 16, borderRadius: 18, backgroundColor: colors.limeDark, alignItems: "center", justifyContent: "center", opacity: busy ? 0.5 : 1 }}>
                                <Text style={{ fontSize: 13, fontWeight: "700", color: "#fff" }}>{i.offer.useLabel}</Text>
                              </Pressable>
                              <Pressable accessibilityRole="button" accessibilityLabel={i.offer.keepLabel} disabled={busy} onPress={() => void choose(i, false)} style={{ height: 36, minWidth: 44, paddingHorizontal: 16, borderRadius: 18, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center", opacity: busy ? 0.5 : 1 }}>
                                <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>{i.offer.keepLabel}</Text>
                              </Pressable>
                            </View>
                          </View>
                        ) : null}
                        {off && !i.offer ? (
                          <View style={{ backgroundColor: AMBER.bg, borderRadius: 16, padding: 12, marginBottom: 8 }}>
                            <Text style={{ fontSize: 12, color: AMBER.text }}>No safe swap found. Please tell your cook.</Text>
                            <Pressable accessibilityRole="button" accessibilityLabel={`Keep ${i.name.toLowerCase()}`} disabled={busy} onPress={() => void choose(i, false)} style={{ height: 36, alignSelf: "flex-start", paddingHorizontal: 16, borderRadius: 18, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center", marginTop: 10 }}>
                              <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>Keep {i.name.toLowerCase()}</Text>
                            </Pressable>
                          </View>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              ))}
              <Text style={{ fontSize: 12, color: colors.muted, marginTop: 10, marginBottom: 6 }}>Shop does not have something? Press and hold it, and we look for a safe swap.</Text>
            </View>
          ) : null}

        </>
      ) : null}
    </Screen>
  );
}

export default fresh(Groceries);
