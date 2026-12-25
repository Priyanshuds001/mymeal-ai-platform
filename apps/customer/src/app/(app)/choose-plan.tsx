import { plannedPeople } from "../../truth";
import { useCallback, useEffect, useRef, useState } from "react";
import { Linking, Platform, Pressable, View } from "react-native";
import { Link, useFocusEffect, useRouter } from "expo-router";
import { KINDS, KIND_LABEL, KIND_NOTE, formatRupees, priceFor, totalToday, type Choice } from "@core/billing/plans";
import { startCheckoutOnServer } from "../../api";
import { billingCall, loadBilling } from "../../billing-data";
import { Loading, Notice, Screen } from "../../components";
import { Icon } from "../../icons";
import { useLoad } from "../../useLoad";
import { colors } from "../../theme";
import { Text } from "../../ui";
import { fresh } from "../../fresh";

const SERVER_SAYS: Record<string, string> = {
  payments_not_ready: "Payments are not set up yet. Please try again soon. You can start your free trial meanwhile.",
  not_available: "That plan is not available yet.",
  plan_open: "You already have a plan. You can manage it from Subscription.",
  no_household: "We could not find your household.",
  gateway_error: "Our payment partner did not respond. You were not charged. Please try again.",
  payment_received: "We already have your payment. Your plan starts in a few minutes. Please do not pay again.",
  sign_in: "Please sign in again.",
};

/** The design's "Choose your plan" board (spec 010 AC-SUB-01 to 04, 08): plan card, Free trial, Daily, Weekly and Monthly, Pay with, Total today. */
function ChoosePlan() {
  const router = useRouter();
  const { data, error, loading, reload } = useLoad(loadBilling);
  useFocusEffect(useCallback(() => { void reload(); }, [reload]));
  const [planned, setPlanned] = useState(false);
  useEffect(() => { void plannedPeople(data?.householdId).then((p) => setPlanned(p.size > 0)); }, [data]);
  const [choice, setChoice] = useState<Choice>("trial");
  const [method, setMethod] = useState<"upi" | "card">("upi");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [message, setMessage] = useState<{ kind: "notice" | "error"; text: string } | null>(null);

  const total = data ? totalToday(choice, data.prices) : null;
  const trialBlocked = !!data?.trialUsed;
  // a plan that is already paid for (or paused) blocks a second one; a checkout still waiting for payment may be retried
  const open = !!data?.current && ["active", "paused"].includes(data.current.status) && !data.current.isTrial;
  // once the free trial is used, start on the first plan that has a price so the button never offers a trial it will refuse
  useEffect(() => {
    if (!data || !trialBlocked) return;
    setChoice((c) => (c === "trial" ? KINDS.find((k) => priceFor(data.prices, k) !== null) ?? "trial" : c));
  }, [data, trialBlocked]);

  async function go() {
    if (!data || !total || inFlight.current) return;
    if (choice === "trial" && trialBlocked) return setMessage({ kind: "error", text: "You have already used your free trial. Choose a paid plan to go on." });
    inFlight.current = true;
    setBusy(true);
    setMessage(null);
    try {
      if (choice === "trial") {
        if (!data.householdId) return setMessage({ kind: "error", text: SERVER_SAYS.no_household });
        const r = await billingCall("start_trial", { p_household: data.householdId });
        if (!r.ok) return setMessage({ kind: "error", text: r.text });
        router.replace("/subscription");
      } else {
        const r = await startCheckoutOnServer(choice);
        if (r.status !== "ok") return setMessage({ kind: "error", text: SERVER_SAYS[r.status] ?? "We could not start your payment. Nothing was charged. Please try again." });
        if (!r.url.startsWith("https://")) return setMessage({ kind: "error", text: "We could not start your payment. Nothing was charged. Please try again." });
        if (Platform.OS === "web") window.location.assign(r.url);
        else await Linking.openURL(r.url);
        router.replace("/subscription");
      }
    } catch {
      setMessage({ kind: "error", text: "We could not start that. Nothing was charged. Please try again." });
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const skip = (
    <Link href={"/" as never} asChild>
      <Pressable accessibilityRole="button" accessibilityLabel="Skip for now" hitSlop={8} style={{ minHeight: 44, minWidth: 44, paddingHorizontal: 8, justifyContent: "center", alignItems: "center" }}>
        <Text style={{ fontSize: 14, fontWeight: "800", color: colors.limeDark }}>Skip</Text>
      </Pressable>
    </Link>
  );

  return (
    <Screen title="Choose your plan" header="bar" right={skip} back={{ href: "/my-plan", label: "My plan" }}>
      {loading && !data ? <Loading /> : null}
      {error ? <Notice kind="error" text={error} /> : null}
      {message ? <Notice kind={message.kind} text={message.text} /> : null}
      {open ? <Notice kind="notice" text="You already have a plan. You can manage it from Subscription." /> : null}
      {data ? (
        <>
          <View style={{ backgroundColor: colors.ink, borderRadius: 28, padding: 16, marginTop: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 12, color: "#C9CCDB" }}>Your plan</Text>
              <Text accessibilityRole="header" style={{ fontSize: 22, fontWeight: "800", color: "#fff", letterSpacing: -0.4 }}>{data.planName}</Text>
              <Text style={{ fontSize: 12, color: "#C9CCDB" }}>{data.mealsADay} meals a day · {data.peopleCount} {data.peopleCount === 1 ? "person" : "people"}</Text>
            </View>
            <View style={{ backgroundColor: colors.limeTint, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 }}>
              <Text style={{ fontSize: 11, fontWeight: "700", color: colors.limeDark }}>{planned ? "Plan ready" : "No plan yet"}</Text>
            </View>
          </View>

          <Pressable accessibilityRole="radio" aria-checked={choice === "trial"} accessibilityState={{ checked: choice === "trial", disabled: trialBlocked }} accessibilityLabel={trialBlocked ? "Free trial, already used" : `Free trial, ${data.trialDays} days, no payment now`}
            disabled={trialBlocked} onPress={() => setChoice("trial")}
            style={{ marginTop: 12, minHeight: 80, borderRadius: 24, padding: 14, flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.limeTint, borderWidth: 2, borderColor: choice === "trial" ? colors.lime : colors.border, opacity: trialBlocked ? 0.5 : 1 }}>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.limeDark, alignItems: "center", justifyContent: "center" }}><Icon name="leaf" size={22} color="#fff" /></View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 16, fontWeight: "800", color: colors.text }}>Free trial</Text>
              <Text style={{ fontSize: 12, color: colors.muted }}>{trialBlocked ? "You have already used your free trial." : `Try ${data.planName} for ${data.trialDays} days. No payment now.`}</Text>
            </View>
            <View style={{ backgroundColor: colors.limeDark, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3 }}><Text style={{ fontSize: 12, fontWeight: "800", color: "#fff" }}>Free</Text></View>
          </Pressable>

          <Text accessibilityRole="header" style={{ fontSize: 12, fontWeight: "700", color: colors.muted, letterSpacing: 0.5, marginTop: 18, marginBottom: 8 }}>OR PICK A PLAN</Text>
          <View accessibilityRole="radiogroup" accessibilityLabel="Billing period" style={{ flexDirection: "row", gap: 10 }}>
            {KINDS.map((k) => {
              const price = priceFor(data.prices, k);
              const on = choice === k;
              return (
                <Pressable key={k} accessibilityRole="radio" aria-checked={on} accessibilityState={{ checked: on, disabled: price === null }} accessibilityLabel={`${KIND_LABEL[k]}, ${price === null ? "not available yet" : formatRupees(price)}, ${KIND_NOTE[k]}`}
                  disabled={price === null} onPress={() => setChoice(k)}
                  style={{ flex: 1, minHeight: 84, borderRadius: 22, padding: 12, backgroundColor: colors.card, borderWidth: 2, borderColor: on ? colors.lime : colors.border, opacity: price === null ? 0.55 : 1 }}>
                  <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>{KIND_LABEL[k]}</Text>
                  <Text style={{ fontSize: price === null ? 12 : 14, fontWeight: "800", color: colors.text }}>{price === null ? "Not available yet" : formatRupees(price)}</Text>
                  <Text style={{ fontSize: 11, color: colors.muted, marginTop: 2 }}>{KIND_NOTE[k]}</Text>
                </Pressable>
              );
            })}
          </View>

          <View style={{ marginTop: 14, backgroundColor: colors.card, borderRadius: 28, borderWidth: 1, borderColor: colors.border, padding: 16 }}>
            <Text accessibilityRole="header" style={{ fontSize: 12, fontWeight: "700", color: colors.muted, letterSpacing: 0.5 }}>PAY WITH</Text>
            <View accessibilityRole="radiogroup" accessibilityLabel="Pay with">
              {([["upi", "UPI", "Pay with any UPI app", "phone"], ["card", "Card", "Credit or debit card", "card"]] as const).map(([id, title, note, icon]) => (
                <Pressable key={id} accessibilityRole="radio" aria-checked={method === id} accessibilityState={{ checked: method === id }} accessibilityLabel={`${title}, ${note}`} onPress={() => setMethod(id)}
                  style={{ minHeight: 52, flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12 }}>
                  <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.limeTint, alignItems: "center", justifyContent: "center" }}><Icon name={icon} size={20} color={colors.limeDark} /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 15, fontWeight: "800", color: colors.text }}>{title}</Text>
                    <Text style={{ fontSize: 12, color: colors.muted }}>{note}</Text>
                  </View>
                  <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: method === id ? colors.limeDark : colors.borderStrong, backgroundColor: method === id ? colors.limeDark : "transparent", alignItems: "center", justifyContent: "center" }}>
                    {method === id ? <Icon name="check" size={14} color="#fff" stroke={3} /> : null}
                  </View>
                </Pressable>
              ))}
            </View>
            <Text style={{ fontSize: 11, color: colors.muted, marginTop: 12 }}>You pick UPI or card on our payment partner's page. Needed only for a paid plan, or before your trial ends. Our payment partner handles payments and we never store card details.</Text>
          </View>

          <Text style={{ fontSize: 12, color: colors.muted, textAlign: "center", marginTop: 14, paddingHorizontal: 12 }}>You can skip this now and choose a plan later in Profile. Our team assigns your cook either way.</Text>

          <View style={{ flex: 1, minHeight: 24 }} />
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12, marginTop: 12 }}>
            <View accessible accessibilityLiveRegion="polite" accessibilityLabel={`Total today, ${total?.label ?? ""}`}>
              <Text style={{ fontSize: 12, color: colors.muted }}>Total today</Text>
              <Text style={{ fontSize: 20, fontWeight: "800", color: colors.text }}>{total?.label}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={busy ? "Please wait" : total?.action} accessibilityState={{ disabled: busy || !total?.canContinue || open || (choice === "trial" && trialBlocked), busy }} disabled={busy || !total?.canContinue || open || (choice === "trial" && trialBlocked)} onPress={() => void go()}
              style={{ minHeight: 52, paddingHorizontal: 28, borderRadius: 26, backgroundColor: colors.ink, alignItems: "center", justifyContent: "center", opacity: busy || !total?.canContinue || open || (choice === "trial" && trialBlocked) ? 0.45 : 1 }}>
              <Text style={{ fontSize: 15, fontWeight: "800", color: "#fff" }}>{busy ? "Please wait…" : total?.action}</Text>
            </Pressable>
          </View>
        </>
      ) : null}
    </Screen>
  );
}

export default fresh(ChoosePlan);
