import { View } from "react-native";
import { Text } from "../../../ui";
import { useLocalSearchParams } from "expo-router";
import { planWords, sameWords } from "@core/plan-review/error-words";
import type { PortionSize } from "@core/plan-review/swap";
import { afterChange, changeNote } from "@core/plan-review/told";
import { Chip, card, Loading, Notice, Screen } from "../../../components";
import { swapOffersOnServer, type SwapOffersResult } from "../../../api";
import { loadPlan, NO_PLAN, useRunner } from "../../../plan-data";
import { useLoad } from "../../../useLoad";
import { colors, ui } from "../../../theme";
import { fresh } from "../../../fresh";

const SIZES: PortionSize[] = ["smaller", "normal", "larger"];
const cap = (s: string) => `${s[0].toUpperCase()}${s.slice(1)}`;

/** The plan, the meal asked for, and (unless it is skipped) the server's checked alternatives for it. */
async function loadMeal(key: string, planId?: string) {
  const { ctx, view } = await loadPlan("latest", planId);
  const meal = view?.days.flatMap((d) => d.meals).find((m) => m.key === key) ?? null;
  const offers: SwapOffersResult | null = meal && !meal.skipped ? await swapOffersOnServer(key, ctx.planId ?? undefined) : null;
  return { ctx, meal, offers };
}

function offersWords(o: SwapOffersResult): string | null {
  if (o.status === "ok") return null;
  if (o.status === "refused") return o.message;
  if (o.status === "sign_in" || o.status === "forbidden") return "Please sign in again.";
  return "We could not prepare swaps just now. Please try again in a minute.";
}

/** AC-NAT-07: swap a dish for a checked alternative, or change one person's portion. The database re-checks every choice (AC-NAT-09). */
function Meal() {
  const { key, plan } = useLocalSearchParams<{ key: string; plan?: string }>();
  const { data, error, loading, reload } = useLoad(() => loadMeal(String(key), plan ? String(plan) : undefined));
  const { message, busy, run } = useRunner(reload);

  // read before the change: afterwards the plan is already waiting
  const loaded = data?.ctx.loaded;
  const note = data && loaded ? changeNote(loaded.plan, data.ctx.now()) : null;

  const swap = (offerId: string) =>
    run(async () => {
      if (!data) return { kind: "error", text: NO_PLAN };
      const r = await data.ctx.actions.chooseSwap(offerId);
      if (!r.ok) return { kind: "error", text: planWords(r.error) };
      return { kind: "notice", text: afterChange("Meal swapped.", note) };
    });

  const portion = (personId: string, size: PortionSize) =>
    run(async () => {
      if (!data?.ctx.planId) return { kind: "error", text: NO_PLAN };
      const r = await data.ctx.actions.setPortion(data.ctx.planId, String(key), personId, size);
      if (!r.ok) return { kind: "error", text: planWords(r.error) };
      return { kind: "notice", text: afterChange("Portion changed.", note) };
    });

  const meal = data?.meal ?? null;
  const offers = data?.offers ?? null;
  const offersError = offers ? offersWords(offers) : null;
  // the red box answers the tap; while it says the same thing, the swap section would only repeat it
  const repeated = sameWords(offersError, message);
  const options = offers?.status === "ok" ? offers.options : [];
  return (
    <Screen title={meal?.name ?? "Meal"} subtitle={meal?.eaters.map((e) => `${e.name} ${Math.round(e.portion * 10) / 10}×`).join(" · ")} back={{ href: "/plan", label: "Your week" }}>
      {loading && !data ? <Loading /> : null}
      {error ? <Notice kind="error" text={error} /> : null}
      {message ? <Notice kind={message.kind} text={message.text} /> : null}
      {data && !meal ? <Text style={ui.body}>We could not find that meal.</Text> : null}
      {meal?.skipped ? <Text style={ui.body}>{planWords("meal_skipped")}</Text> : null}
      {note && meal?.canChange ? <Text style={ui.body}>{note}</Text> : null}
      {meal && !meal.skipped && !repeated ? (
        <>
          <Text accessibilityRole="header" style={ui.caps}>{"\n"}Swap this dish</Text>
          {offersError ? <Text style={ui.body}>{offersError}</Text> : null}
          {offers?.status === "ok" && options.length === 0 ? <Text style={ui.body}>We could not find a safe alternative, so this dish stays.</Text> : null}
          {options.map((o) => (
            <View key={o.offerId} style={card}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, fontWeight: "800", color: colors.text }}>{o.name}</Text>
                  <Text style={{ fontSize: 12, color: colors.muted }}>{o.perPerson.map((p) => `${p.name} ${p.kcal} kcal`).join(" · ")}</Text>
                </View>
                <Chip label="Use" accessibilityLabel={`Use ${o.name}`} on disabled={busy} onPress={() => void swap(o.offerId)} />
              </View>
            </View>
          ))}
        </>
      ) : null}
      {meal?.canPortion ? (
        <>
          <Text accessibilityRole="header" style={ui.caps}>{"\n"}Portion size</Text>
          {meal.eaters.map((e) => (
            <View key={e.personId} style={card}>
              <Text style={{ fontSize: 15, fontWeight: "800", color: colors.text }}>{e.name} <Text style={{ fontWeight: "500", color: colors.muted }}>({Math.round(e.portion * 10) / 10}×)</Text></Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
                {SIZES.map((s) => (
                  <Chip key={s} label={cap(s)} accessibilityLabel={`${cap(s)} portion for ${e.name}`} disabled={busy} onPress={() => void portion(e.personId, s)} />
                ))}
              </View>
            </View>
          ))}
        </>
      ) : null}
      {meal && !meal.canPortion && !meal.skipped && meal.lockedReason ? <Text style={ui.body}>{meal.lockedReason}</Text> : null}
    </Screen>
  );
}

export default fresh(Meal);
