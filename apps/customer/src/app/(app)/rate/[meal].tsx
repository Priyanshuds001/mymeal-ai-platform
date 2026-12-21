import { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { COOK_TAGS, MAX_COMMENT, QUANTITIES, validateRating, type CookTag, type Quantity } from "@core/consumption/rating";
import { Button, Chip, Loading, Notice, Screen } from "../../../components";
import { loadDay } from "../../../consumption-data";
import { supabase } from "../../../supabase";
import { useLoad } from "../../../useLoad";
import { colors } from "../../../theme";
import { Text, TextInput } from "../../../ui";

const SLOT: Record<string, string> = { breakfast: "Breakfast", lunch: "Lunch", snack: "Snack", dinner: "Dinner" };
const QUANTITY_LABEL: Record<Quantity, string> = { too_little: "Too little", just_right: "Just right", too_much: "Too much" };
const TAG_LABEL: Record<CookTag, string> = { on_time: "On time", clean_kitchen: "Clean kitchen", followed_recipe: "Followed the recipe" };

async function loadRating(mealId: string) {
  const day = await loadDay();
  const meal = day.meals.find((m) => m.mealId === mealId) ?? null;
  const mine = await supabase.from("meal_ratings").select("taste,quantity,tags,comment").eq("meal_id", mealId).limit(1).maybeSingle();
  if (mine.error) throw new Error("rating_unavailable");
  return { meal, existing: mine.data as { taste: number; quantity: Quantity; tags: CookTag[]; comment: string | null } | null };
}

/** The design's "Rate your meal" board (AC-EAT-09 to 12): taste stars, quantity, the cook's tags, a comment. Rating does not need a confirmation. */
export default function Rate() {
  const { meal: raw } = useLocalSearchParams<{ meal: string }>();
  const mealId = String(raw);
  const router = useRouter();
  const { data, error, loading } = useLoad(() => loadRating(mealId));
  const [taste, setTaste] = useState(0);
  const [quantity, setQuantity] = useState<Quantity | null>(null);
  const [tags, setTags] = useState<CookTag[]>([]);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<{ report: boolean } | null>(null);

  const prefilled = useRef(false);
  const inFlight = useRef(false);
  useEffect(() => {
    if (!data?.existing || prefilled.current) return;
    prefilled.current = true;
    setTaste(data.existing.taste);
    setQuantity(data.existing.quantity);
    setTags(data.existing.tags);
    setComment(data.existing.comment ?? "");
  }, [data]);

  async function send() {
    if (busy || inFlight.current) return;
    const v = validateRating({ taste, quantity, tags, comment });
    if (!v.ok) return setProblem(v.error);
    inFlight.current = true;
    setBusy(true);
    setProblem(null);
    try {
      const r = await supabase.rpc("rate_meal", { p_meal: mealId, p_taste: v.rating.taste, p_quantity: v.rating.quantity, p_tags: v.rating.tags, p_comment: v.rating.comment || null });
      if (r.error) {
        console.warn("rate_meal failed", r.error.code);
        setProblem(r.error.code === "23514" ? "This can no longer be changed here. Ask support if it is wrong." : "We could not save that. Nothing was changed. Please try again.");
      } else {
        setDone({ report: r.data === true });
      }
    } catch {
      setProblem("We could not save that. Nothing was changed. Please try again.");
    }
    inFlight.current = false;
    setBusy(false);
  }

  const name = data?.meal?.card.name;
  const slot = data?.meal ? SLOT[data.meal.card.slot] ?? data.meal.card.slot : "";
  const label = (t: string) => <Text style={{ fontSize: 12, fontWeight: "700", color: colors.muted, letterSpacing: 0.5, marginTop: 20, marginBottom: 8 }}>{t}</Text>;

  return (
    <Screen title="Rate your meal" subtitle={name ? `${slot} · today. ${name}` : undefined} back={{ href: "/today", label: "Today's meals" }}>
      {loading && !data ? <Loading /> : null}
      {error ? <Notice kind="error" text={error} /> : null}
      {data && !data.meal ? <Notice kind="error" text="We could not find that meal." /> : null}
      {problem ? <Notice kind="error" text={problem} /> : null}
      {done ? (
        <>
          <Notice kind="notice" text="Thank you. Your rating was sent." />
          {done.report ? <Notice kind="error" text="Allergy reports are handled right away. If you had a reaction, get medical help first." /> : null}
          <View style={{ marginTop: 16 }}><Button label="Back to today's meals" onPress={() => router.replace("/today")} /></View>
        </>
      ) : data?.meal ? (
        <>
          {label("TASTE")}
          <View accessibilityRole="radiogroup" accessibilityLabel="Taste, 1 to 5 stars" style={{ flexDirection: "row", gap: 8 }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable key={n} accessibilityRole="radio" accessibilityLabel={`${n} ${n === 1 ? "star" : "stars"}`} accessibilityState={{ checked: taste === n }} hitSlop={4} onPress={() => setTaste(n)}
                style={{ width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: n <= taste ? "#FFC21A" : colors.card, borderWidth: 1.5, borderColor: n <= taste ? "#FFC21A" : colors.borderStrong }}>
                <Text style={{ fontSize: 20, color: n <= taste ? colors.text : colors.muted }}>★</Text>
              </Pressable>
            ))}
          </View>

          {label("QUANTITY")}
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            {QUANTITIES.map((q) => <Chip key={q} label={QUANTITY_LABEL[q]} on={quantity === q} onPress={() => setQuantity(q)} />)}
          </View>

          {label("YOUR COOK")}
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            {COOK_TAGS.map((t) => <Chip key={t} label={TAG_LABEL[t]} on={tags.includes(t)} onPress={() => setTags((x) => (x.includes(t) ? x.filter((y) => y !== t) : [...x, t]))} />)}
          </View>

          {label("COMMENT (OPTIONAL)")}
          <TextInput accessibilityLabel="Comment" value={comment} onChangeText={setComment} multiline maxLength={MAX_COMMENT} placeholder="Anything we should know?"
            style={{ minHeight: 88, borderWidth: 1.5, borderColor: colors.borderStrong, borderRadius: 20, padding: 14, fontSize: 14, color: colors.text, backgroundColor: colors.card, textAlignVertical: "top" }} />
          <Text style={{ fontSize: 11, color: colors.muted, marginTop: 6 }}>Your cook does not see your comment. If it describes a reaction, our team is told straight away.</Text>

          <View style={{ marginTop: 20 }}><Button label={busy ? "Sending…" : "Send rating"} disabled={busy} onPress={() => void send()} /></View>
        </>
      ) : null}
    </Screen>
  );
}
