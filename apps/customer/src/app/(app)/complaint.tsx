import { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ALLERGY_BANNER, CATEGORIES, DETAIL_MAX, mealForTicket, normalizeCategory, ticketNumber, validateComplaint, type Category } from "@core/support/support";
import { loadSupport, raiseComplaint } from "../../support-data";
import { Chip, Loading, Notice, Screen } from "../../components";
import { Icon } from "../../icons";
import { useLoad } from "../../useLoad";
import { colors } from "../../theme";
import { Text, TextInput } from "../../ui";
import { fresh } from "../../fresh";

/** The design's "Raise a complaint" board (spec 013 AC-ACC-20 to 22): category, which meal, what happened, photo buttons, the allergy banner. */
function Complaint() {
  const router = useRouter();
  const params = useLocalSearchParams<{ category?: string }>();
  const { data, error, loading } = useLoad(loadSupport);
  const [category, setCategory] = useState<Category>(normalizeCategory(params.category));
  const [meal, setMeal] = useState("");
  const [picking, setPicking] = useState(false);
  const [detail, setDetail] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [message, setMessage] = useState<{ kind: "notice" | "error"; text: string; field?: string } | null>(null);
  const [sent, setSent] = useState<number | null>(null);

  // the first meal of today is a sensible starting answer to "Which meal", chosen once, and only for a complaint about a meal
  const seeded = useRef(false);
  useEffect(() => {
    if (!data || seeded.current) return;
    seeded.current = true;
    if (category !== "billing" && data.todayMealNames.length) setMeal(data.todayMealNames[0]);
  }, [data, category]);

  async function submit() {
    if (inFlight.current) return;
    if (!data?.householdId) return setMessage({ kind: "error", text: "We could not find your household, so we cannot send this yet." });
    const v = validateComplaint({ category, meal: mealForTicket(meal), detail });
    if (!v.ok) return setMessage({ kind: "error", text: v.message, field: v.field });
    inFlight.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const r = await raiseComplaint(data.householdId, v.value);
      if (!r.ok) return setMessage({ kind: "error", text: r.text });
      setSent(r.value);
      setDetail("");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const photoNote = () => setMessage({ kind: "notice", text: "Photos are not available yet. You can still send your complaint." });

  return (
    <Screen title="Raise a complaint" header="bar" back={{ href: "/help", label: "Help" }}
      footer={sent === null && data ? (
    <Pressable accessibilityRole="button" accessibilityLabel={busy ? "Sending" : "Submit complaint"} accessibilityState={{ disabled: busy, busy }} disabled={busy} onPress={() => void submit()}
      style={{ minHeight: 52, borderRadius: 26, backgroundColor: colors.ink, alignItems: "center", justifyContent: "center", opacity: busy ? 0.5 : 1 }}>
      <Text style={{ fontSize: 15, fontWeight: "800", color: "#fff" }}>{busy ? "Sending…" : "Submit complaint"}</Text>
    </Pressable>
      ) : undefined}>
      {loading && !data ? <Loading /> : null}
      {error ? <Notice kind="error" text={error} /> : null}
      {sent !== null ? (
        <View style={{ marginTop: 12 }}>
          <Notice kind="notice" text={`Thank you. We have your complaint, ticket ${ticketNumber(sent)}. You can follow it under My tickets.`} />
          {category === "allergy" ? <Text style={{ fontSize: 13, fontWeight: "700", color: colors.errorText, marginTop: 10 }}>{ALLERGY_BANNER}</Text> : null}
          <Pressable accessibilityRole="button" accessibilityLabel="Back to Help" onPress={() => router.replace("/help" as never)} style={{ minHeight: 52, borderRadius: 26, backgroundColor: colors.ink, alignItems: "center", justifyContent: "center", marginTop: 16 }}>
            <Text style={{ fontSize: 15, fontWeight: "800", color: "#fff" }}>Back to Help</Text>
          </Pressable>
        </View>
      ) : null}
      {sent === null && message ? <Notice kind={message.kind} text={message.text} /> : null}
      {sent === null && data ? (
        <>
          <Text accessibilityRole="header" style={{ fontSize: 12, fontWeight: "700", color: colors.muted, letterSpacing: 0.5, marginTop: 14 }}>WHAT IS IT ABOUT</Text>
          <View accessibilityRole="radiogroup" accessibilityLabel="What it is about" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
            {(category === "billing" ? [...CATEGORIES, { id: "billing" as Category, label: "Billing" }] : CATEGORIES).map((c) => <Chip key={c.id} label={c.label} on={category === c.id} radio onPress={() => setCategory(c.id)} />)}
          </View>

          <Pressable accessibilityRole="button" accessibilityLabel={`Which meal, ${meal || "none chosen"}`} accessibilityState={{ expanded: picking }} onPress={() => setPicking((p) => !p)}
            style={{ marginTop: 12, minHeight: 56, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, padding: 12, flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: colors.limeTint, alignItems: "center", justifyContent: "center" }}><Icon name="bag" size={18} color={colors.limeDark} /></View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 11, color: colors.muted }}>Which meal</Text>
              <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>{meal || "No particular meal"}</Text>
            </View>
            <View style={{ transform: [{ rotate: "180deg" }] }}><Icon name="back" size={16} color={colors.muted} /></View>
          </Pressable>
          {picking ? (
            <View style={{ marginTop: 8, backgroundColor: colors.card, borderRadius: 20, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14 }}>
              {[...data.todayMealNames, ""].map((m, i, all) => (
                <Pressable key={m || "none"} accessibilityRole="radio" aria-checked={meal === m} accessibilityState={{ checked: meal === m }} accessibilityLabel={m || "No particular meal"} onPress={() => { setMeal(m); setPicking(false); }}
                  style={{ minHeight: 48, justifyContent: "center", borderBottomWidth: i === all.length - 1 ? 0 : 1, borderBottomColor: colors.border }}>
                  <Text style={{ fontSize: 14, fontWeight: meal === m ? "800" : "500", color: colors.text }}>{m || "No particular meal"}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          <Text style={{ fontSize: 12, fontWeight: "700", color: colors.muted, marginTop: 14 }}>What happened</Text>
          <TextInput accessibilityLabel="What happened" placeholder="Tell us in a few words" placeholderTextColor={colors.muted} value={detail} onChangeText={(t) => { setDetail(t); if (message?.field === "detail") setMessage(null); }} multiline maxLength={DETAIL_MAX}
            style={{ marginTop: 6, minHeight: 110, borderWidth: 1, borderColor: message?.field === "detail" ? colors.errorText : colors.border, borderRadius: 20, padding: 14, fontSize: 14, color: colors.text, backgroundColor: colors.card, textAlignVertical: "top" }} />

          <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
            {["Take a photo", "Upload a photo"].map((l) => (
              <Pressable key={l} accessibilityRole="button" accessibilityLabel={l} onPress={photoNote} style={{ flex: 1, minHeight: 48, borderRadius: 24, borderWidth: 1.5, borderColor: colors.borderStrong, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>{l}</Text>
              </Pressable>
            ))}
          </View>

          <View style={{ marginTop: 12, flexDirection: "row", gap: 8, alignItems: "flex-start", backgroundColor: "#FDE8E8", borderWidth: 1, borderColor: "#F3C4C4", borderRadius: 16, padding: 12 }}>
            <Icon name="alert" size={16} color={colors.errorText} />
            <Text style={{ flex: 1, fontSize: 12, color: colors.errorText }}><Text style={{ fontWeight: "800", color: colors.errorText }}>Had a reaction? </Text>Get medical help first, then tell us. Allergy reports are handled right away.</Text>
          </View>
        </>
      ) : null}
    </Screen>
  );
}

export default fresh(Complaint);
