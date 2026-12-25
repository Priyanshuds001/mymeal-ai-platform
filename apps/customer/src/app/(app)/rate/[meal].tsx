import { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { COOK_TAGS, MAX_COMMENT, QUANTITIES, validateRating, type CookTag, type Quantity } from "@core/consumption/rating";
import { Button, Chip, Loading, Notice, Screen } from "../../../components";
import { Icon } from "../../../icons";
import { loadDay } from "../../../consumption-data";
import { supabase } from "../../../supabase";
import { useLoad } from "../../../useLoad";
import { colors } from "../../../theme";
import { Text, TextInput } from "../../../ui";
import { fresh } from "../../../fresh";

const SLOT: Record<string, string> = { breakfast: "Breakfast", lunch: "Lunch", snack: "Snack", dinner: "Dinner" };
const QUANTITY_LABEL: Record<Quantity, string> = { too_little: "Too little", just_right: "Just right", too_much: "Too much" };
const TAG_LABEL: Record<CookTag, string> = { on_time: "On time", clean_kitchen: "Clean kitchen", followed_recipe: "Followed the recipe" };

async function loadRating(mealId: string) {
  const day = await loadDay();
  const meal = day.meals.find((m) => m.mealId === mealId) ?? null;
  const cookR = await supabase.rpc("my_cook");
  const cookName = ((cookR.data as { cook_name: string | null }[] | null) ?? [])[0]?.cook_name ?? null;
  const mine = await supabase.from("meal_ratings").select("taste,quantity,tags,comment,cook_stars").eq("meal_id", mealId).limit(1).maybeSingle();
  if (mine.error) throw new Error("rating_unavailable");
  return { meal, cookName, existing: mine.data as { taste: number; quantity: Quantity; tags: CookTag[]; comment: string | null; cook_stars: number | null } | null };
}

function Stars({ label, value, onPick }: { label: string; value: number; onPick: (n: number) => void }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={`${label}, 1 to 5 stars`} style={{ flexDirection: "row", gap: 6 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable key={n} accessibilityRole="radio" accessibilityLabel={`${label}: ${n} ${n === 1 ? "star" : "stars"}`} aria-checked={value === n} accessibilityState={{ checked: value === n }} hitSlop={4} onPress={() => onPick(n)}
          style={{ width: 46, height: 46, alignItems: "center", justifyContent: "center" }}>
          <Icon name="star" size={30} color={n <= value ? "#F5A623" : "#B9BDD1"} fill={n <= value ? "#F5A623" : "none"} />
        </Pressable>
      ))}
    </View>
  );
}

/** The design's "Rate your meal" board (AC-EAT-09 to 12): taste stars, quantity, the cook's tags, a comment. Rating does not need a confirmation. */
function Rate() {
  const { meal: raw } = useLocalSearchParams<{ meal: string }>();
  const mealId = String(raw);
  const router = useRouter();
  const { data, error, loading } = useLoad(() => loadRating(mealId));
  const [taste, setTaste] = useState(0);
  const [quantity, setQuantity] = useState<Quantity | null>(null);
  const [tags, setTags] = useState<CookTag[]>([]);
  const [comment, setComment] = useState("");
  const [cookStars, setCookStars] = useState<number | null>(null);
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
    setCookStars(data.existing.cook_stars);
  }, [data]);

  async function send() {
    if (busy || inFlight.current) return;
    const v = validateRating({ taste, quantity, tags, comment, cookStars });
    if (!v.ok) return setProblem(v.error);
    inFlight.current = true;
    setBusy(true);
    setProblem(null);
    try {
      const r = await supabase.rpc("rate_meal", { p_meal: mealId, p_taste: v.rating.taste, p_quantity: v.rating.quantity, p_tags: v.rating.tags, p_comment: v.rating.comment || null, p_cook_stars: v.rating.cookStars });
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

  const name = data?.meal?.cooked?.instead ? data.meal.cooked.dishes.join(", ") : data?.meal?.card.name;
  const slot = data?.meal ? SLOT[data.meal.card.slot] ?? data.meal.card.slot : "";
  const box = { backgroundColor: colors.card, borderRadius: 22, borderWidth: 1, borderColor: colors.border, padding: 16, marginTop: 10 } as const;
  const title = (t: string) => <Text style={{ fontSize: 15, fontWeight: "800", color: colors.text, marginBottom: 10 }}>{t}</Text>;
  const cookFirst = data?.cookName?.split(" ")[0] ?? null;

  return (
    <Screen title="Rate your meal" header="bar" close back={{ href: "/today", label: "Today's meals" }}
      footer={data?.meal && !done ? <Button label={busy ? "Sending…" : "Send rating"} disabled={busy} onPress={() => void send()} /> : undefined}>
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
          <View style={[box, { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 14 }]}>
            <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: colors.page, alignItems: "center", justifyContent: "center" }}>
              <Icon name="leaf" size={24} color={colors.lime} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 12, color: colors.muted }}>{slot} · today</Text>
              <Text style={{ fontSize: 15, fontWeight: "800", color: colors.text }}>{name}</Text>
            </View>
          </View>

          <View style={box}>
            {title("Taste")}
            <Stars label="Taste" value={taste} onPick={setTaste} />
          </View>

          <View style={box}>
            {title("Quantity")}
            <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
              {QUANTITIES.map((q) => <Chip key={q} label={QUANTITY_LABEL[q]} on={quantity === q} onPress={() => setQuantity(q)} />)}
            </View>
          </View>

          <View style={box}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 12 }}>
              <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.ink, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontSize: 15, fontWeight: "800", color: colors.lime }}>{cookFirst ? cookFirst.slice(0, 1).toUpperCase() : "?"}</Text>
              </View>
              <Text style={{ fontSize: 15, fontWeight: "800", color: colors.text }}>{cookFirst ? `Your cook, ${cookFirst}` : "Your cook"}</Text>
            </View>
            <View style={{ marginBottom: 10 }}><Stars label="Your cook" value={cookStars ?? 0} onPick={setCookStars} /></View>
            <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
              {COOK_TAGS.map((t) => <Chip key={t} label={TAG_LABEL[t]} on={tags.includes(t)} onPress={() => setTags((v) => (v.includes(t) ? v.filter((y) => y !== t) : [...v, t]))} />)}
            </View>
          </View>

          <View style={[box, { paddingVertical: 8 }]}>
            <TextInput accessibilityLabel="Comment, optional" value={comment} onChangeText={setComment} multiline maxLength={MAX_COMMENT} placeholder="Anything else you want us to know?"
              style={{ minHeight: 64, fontSize: 14, color: colors.text, textAlignVertical: "top" }} />
          </View>
          <Text style={{ fontSize: 11, color: colors.muted, marginTop: 8, paddingHorizontal: 6 }}>Your cook does not see your comment. If it describes a reaction, our team is told straight away.</Text>
        </>
      ) : null}
    </Screen>
  );
}

export default fresh(Rate);
