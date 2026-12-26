import { useCallback, useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { ringFraction } from "@core/consumption/home";
import { planWords } from "@core/plan-review/error-words";
import { findMeal } from "@core/plan-review/plan";
import { createSuggestions, suggestBasis, suggestDay, type SuggestMeal } from "@core/plan-review/suggest";
import type { OptionView } from "@core/plan-review/swap-offers";
import { afterChange, changeNote } from "@core/plan-review/told";
import { indiaToday } from "@core/plan-review/cutoff";
import { swapOffersOnServer } from "./api";
import type { Day } from "./consumption-data";
import { card, Loading, Notice } from "./components";
import { Icon } from "./icons";
import { MealArt } from "./meal-art";
import { NO_PLAN, useRunner } from "./plan-data";
import { colors } from "./theme";
import { Text } from "./ui";

const suggestions = createSuggestions(swapOffersOnServer);
export const clearSuggestions = () => suggestions.clear();

const CHANGED = "This suggestion has changed. Please look at the list again.";
const TRY_AGAIN = "We could not get suggestions just now.";

/** One figure with a small upright bar: how much of the person's goal for the day this dish gives. */
function Figure({ label, grams, goal, color }: { label: string; grams: number; goal: number; color: string }) {
  return (
    <View accessible accessibilityLabel={`${label} ${grams} grams`} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8 }}>
      <View style={{ width: 6, height: 32, borderRadius: 3, backgroundColor: colors.track, justifyContent: "flex-end", overflow: "hidden" }}>
        <View style={{ height: 32 * ringFraction(grams, goal), borderRadius: 3, backgroundColor: color }} />
      </View>
      <View>
        <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>{grams} g</Text>
        <Text style={{ fontSize: 11, color: colors.muted }}>{label}</Text>
      </View>
    </View>
  );
}

/** The checked dishes for one meal. The round + asks first, because a swap changes what the cook makes. */
function Options({ day, basis, meal, when, who, onSwapped }: { day: Day; basis: string; meal: SuggestMeal; when: string; who: string | null; onSwapped: () => Promise<void> }) {
  const [options, setOptions] = useState<OptionView[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const planId = day.base.ctx.planId;
  const again = useCallback(async () => { setAsking(null); await onSwapped(); setTries((n) => n + 1); }, [onSwapped]);
  const { message, busy, run } = useRunner(again);

  useEffect(() => {
    let here = true;
    if (!planId) return;
    void suggestions.list(basis, meal.key, planId).then((a) => {
      if (!here) return;
      if ("options" in a) { setOptions(a.options); setProblem(null); }
      else { setOptions(null); setProblem(("message" in a && a.message) || TRY_AGAIN); }
    }, () => { if (here) setProblem(TRY_AGAIN); });
    return () => { here = false; };
  }, [basis, meal.key, planId, tries]);

  // the planned dish's own figures, to compare with: a swap can give less protein
  const planned = day.base.ctx.loaded ? findMeal(day.base.ctx.loaded.plan, meal.key)?.nutritionPerPerson : undefined;
  // the person chosen on Home when they eat this meal, else its first eater: the same person for every figure below
  const eater = who && meal.eaterIds.includes(who) ? who : meal.eaterIds[0];
  const now = planned?.[eater];
  const forName = meal.eaterIds.length > 1 ? ` for ${day.base.ctx.loaded?.plan.people.find((p) => p.id === eater)?.name ?? ""}` : "";
  const meals = `${when === "tomorrow" ? "tomorrow's" : `${when}'s`} ${meal.label.toLowerCase().split(",")[0]}`;
  const note = day.base.ctx.loaded ? changeNote(day.base.ctx.loaded.plan, day.base.ctx.now()) : null;
  const swap = (dish: string) =>
    run(async () => {
      if (!planId) return { kind: "error", text: NO_PLAN };
      const offer = await suggestions.offerFor(basis, meal.key, planId, dish);
      if (!offer) return { kind: "error", text: CHANGED };
      const r = await day.base.ctx.actions.chooseSwap(offer);
      suggestions.clear();
      return r.ok ? { kind: "notice", text: afterChange(`Done. ${dish} is now ${meals}.`, note) } : { kind: "error", text: planWords(r.error) };
    });

  return (
    <>
      <Text style={{ fontSize: 13, color: colors.muted, marginTop: 10 }}>Planned: <Text style={{ fontWeight: "700", color: colors.text }}>{meal.dish}</Text>{now ? ` · ${Math.round(now.kcal)} kcal · ${Math.round(now.proteinG)} g protein${forName}` : ""}</Text>
      {message ? <Notice kind={message.kind} text={message.text} /> : null}
      {!options && !problem ? <Loading /> : null}
      {problem ? (
        <View style={card}>
          <Text style={{ fontSize: 13, color: colors.muted }}>{problem}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Try again" onPress={() => { setProblem(null); setTries((n) => n + 1); }} style={{ minHeight: 44, justifyContent: "center" }}>
            <Text style={{ fontSize: 13, fontWeight: "800", color: colors.limeDark }}>Try again</Text>
          </Pressable>
        </View>
      ) : null}
      {options?.length === 0 ? <View style={card}><Text style={{ fontSize: 13, color: colors.muted }}>No other dish suits everyone and is not already in your week, so this one stays.</Text></View> : null}
      {options?.map((o) => {
        const mine = o.perPerson.find((p) => p.personId === eater);
        const goals = day.people.find((p) => p.personId === mine?.personId)?.goals;
        const open = asking === o.offerId;
        return (
          <View key={o.offerId} style={[card, { borderRadius: 24 }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <MealArt size={56} dish={o.name} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: "800", color: colors.text }}>{o.name}</Text>
                {mine ? <Text style={{ fontSize: 12, color: colors.muted, marginTop: 2 }}>{mine.kcal} kcal{forName}</Text> : null}
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={`Choose ${o.name} for ${meals}`} accessibilityState={{ expanded: open, disabled: busy }} disabled={busy} onPress={() => setAsking(open ? null : o.offerId)}
                style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.limeDark, alignItems: "center", justifyContent: "center", opacity: busy ? 0.45 : 1 }}>
                <Icon name={open ? "close" : "plus"} size={20} color="#fff" />
              </Pressable>
            </View>
            {mine && goals ? (
              <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
                <Figure label="Protein" grams={mine.proteinG} goal={goals.proteinG} color="#E0382F" />
                <Figure label="Carbs" grams={mine.carbsG} goal={goals.carbsG} color={colors.lime} />
                <Figure label="Fat" grams={mine.fatG} goal={goals.fatG} color="#F5A623" />
              </View>
            ) : null}
            {open ? (
              <View style={{ marginTop: 12, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 }}>
                <Text accessibilityLiveRegion="polite" style={{ fontSize: 13, color: colors.text }}>Cook this instead of {meal.dish} for {meals}?{note ? ` ${note}` : ""}</Text>
                <View style={{ flexDirection: "row", gap: 10, marginTop: 10 }}>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Swap to ${o.name}`} accessibilityState={{ disabled: busy }} disabled={busy} onPress={() => void swap(o.name)}
                    style={{ flex: 1, height: 44, borderRadius: 22, backgroundColor: colors.limeDark, alignItems: "center", justifyContent: "center", opacity: busy ? 0.45 : 1 }}>
                    <Text style={{ fontSize: 14, fontWeight: "800", color: "#fff" }}>{busy ? "Swapping…" : "Swap"}</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel="Keep the planned dish" disabled={busy} onPress={() => setAsking(null)}
                    style={{ flex: 1, height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" }}>
                    <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>Keep planned</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}
          </View>
        );
      })}
    </>
  );
}

/** AC-PLN-45: other checked dishes for the next day that can still change, one tab for each planned meal. */
export function MealSuggest({ day, who, onSwapped }: { day: Day; who: string | null; onSwapped: () => Promise<void> }) {
  const [tab, setTab] = useState<string | null>(null);
  const loaded = day.base.ctx.loaded;
  const next = suggestDay(day.base.view, indiaToday(day.base.ctx.now()));
  if (!loaded || !next) return null;
  const meal = next.meals.find((m) => m.key === tab) ?? next.meals[0];
  return (
    <View style={{ marginTop: 22 }}>
      <Text accessibilityRole="header" style={{ fontSize: 18, fontWeight: "800", color: colors.text, letterSpacing: -0.3 }}>Suggestions for {next.when}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel="Meal" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
        {next.meals.map((m) => {
          const on = m.key === meal.key;
          return (
            <Pressable key={m.key} accessibilityRole="radio" aria-checked={on} accessibilityState={{ checked: on }} accessibilityLabel={m.label} onPress={() => setTab(m.key)}
              style={{ minHeight: 44, borderRadius: 22, paddingHorizontal: 18, alignItems: "center", justifyContent: "center", backgroundColor: on ? colors.limeDark : colors.limeTint }}>
              <Text style={{ fontSize: 13, fontWeight: "700", color: on ? "#fff" : colors.limeDark }}>{m.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Options key={meal.key} day={day} basis={suggestBasis(loaded.plan)} meal={meal} when={next.when} who={who} onSwapped={onSwapped} />
    </View>
  );
}
