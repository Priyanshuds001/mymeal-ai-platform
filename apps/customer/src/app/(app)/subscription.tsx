import { useCallback, useRef, useState } from "react";
import { Alert, Linking, Platform, Pressable, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { closePaymentPageOnServer, startCheckoutOnServer, startRenewalOnServer, type CheckoutResult } from "../../api";
import { KINDS, KIND_LABEL, formatRupees, priceFor, type BillingKind } from "@core/billing/plans";
import { isOpen, periodEndWords, statusLabel, trialNoticeDue, trialNoticeText } from "@core/billing/lifecycle";
import { renewalFor } from "@core/billing/renewal";
import { invoiceRow } from "@core/billing/invoice";
import { billingCall, loadBilling } from "../../billing-data";
import { Button, Loading, Notice, Screen } from "../../components";
import { Icon } from "../../icons";
import { useLoad } from "../../useLoad";
import { colors } from "../../theme";
import { Text } from "../../ui";
import { fresh } from "../../fresh";

const DAY = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
const fmt = (iso: string) => DAY.format(new Date(`${iso}T00:00:00Z`));

/** The design's "Subscription" board (spec 010 AC-SUB-14 to 18, 20): current plan, Pause service, Change plan, payment method, invoices and Cancel. */
function Subscription() {
  const router = useRouter();
  const { data, error, loading, reload } = useLoad(loadBilling);
  useFocusEffect(useCallback(() => { void reload(); }, [reload]));
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [changing, setChanging] = useState(false);
  const [message, setMessage] = useState<{ kind: "notice" | "error"; text: string } | null>(null);

  const sub = data?.current ?? null;
  const live = !!sub && (isOpen(sub.status) || (sub.status === "cancelled" && !!sub.periodEndsOn && sub.periodEndsOn >= (data?.today ?? "")));
  const hasPaid = !!data && data.invoices.length > 0;

  async function act(fn: string, args: Record<string, unknown>, done: string, first?: typeof closePaymentPageOnServer) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const ready = first ? await first() : { ok: true as const };
      const r = ready.ok ? await billingCall(fn, args) : ready;
      if (!r.ok) return setMessage({ kind: "error", text: r.text });
      setChanging(false);
      await reload();
      setMessage({ kind: "notice", text: done });
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function pay(start: () => Promise<CheckoutResult>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const r = await start();
      // the screen was out of date, for example after paying in the browser
      if (r.status === "not_due" || r.status === "paused" || r.status === "plan_open") {
        await reload();
        return setMessage({ kind: "notice", text: "Your plan changed after you opened this screen, so no new payment was started. The screen is up to date now." });
      }
      if (r.status !== "ok" || !r.url.startsWith("https://")) return setMessage({ kind: "error", text: r.status === "payments_not_ready" ? "Payments are not set up yet. Please try again soon." : r.status === "payment_received" ? "We already have your payment. Your plan is updated in a few minutes. Please do not pay again." : "We could not start your payment. Nothing was charged. Please try again." });
      if (Platform.OS === "web") window.location.assign(r.url);
      else await Linking.openURL(r.url);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function confirmCancel() {
    if (!sub) return;
    const keeps = sub.periodEndsOn && hasPaid ? `You keep your service until ${fmt(sub.periodEndsOn)}. ` : "";
    const text = `${keeps}We do not refund the days already paid for. You can choose a plan again any time.`;
    const run = () => void act("cancel_subscription", { p_subscription: sub.id }, "Your subscription is cancelled.", closePaymentPageOnServer);
    // Alert buttons do nothing on the web build, so the browser's own confirm is used there
    if (Platform.OS === "web") {
      if (window.confirm(`Cancel your subscription?\n\n${text}`)) run();
      return;
    }
    Alert.alert("Cancel your subscription?", text, [
      { text: "Keep my plan", style: "cancel" },
      { text: "Cancel subscription", style: "destructive", onPress: run },
    ]);
  }

  const label = sub ? statusLabel(sub.status, sub.trialEndsOn, data?.today ?? "", hasPaid) : "";
  const trialNote = sub?.isTrial && sub.trialEndsOn && data ? trialNoticeDue(data.today, sub.trialEndsOn) : null;
  const renewal = sub && data ? renewalFor(sub, data.prices, data.graceDays, data.today) : null;
  // graceUntil is set by a failed try, and on resuming after the last day to pay. It matters only while a payment is due
  const notice = sub?.status === "paused" ? "Your service is paused. Resume it any time."
    : renewal && sub?.graceUntil ? `We have not received your payment. Please pay by ${fmt(renewal.payBy)} to keep your service.`
    : renewal?.late ? `Your paid days have ended. Renew by ${fmt(renewal.payBy)} to keep your meals coming.` : null;
  const price = sub?.kind && data ? priceFor(data.prices, sub.kind) : null;
  const title = !sub ? "" : sub.isTrial ? `${data?.planName} · Free trial` : `${data?.planName} · ${sub.kind ? KIND_LABEL[sub.kind] : ""}`;
  const line = !sub ? "" : sub.isTrial
    ? sub.trialEndsOn ? `Free until ${fmt(sub.trialEndsOn)}` : "Free trial"
    : sub.status === "pending_payment" ? "Waiting for your payment to be confirmed"
    : `${price === null ? "Price not set" : `${formatRupees(price)} ${sub.kind === "daily" ? "a day" : sub.kind === "weekly" ? "a week" : "a month"}`}${sub.periodEndsOn ? ` · ${periodEndWords(sub.status, !!renewal?.late)} ${fmt(sub.periodEndsOn)}` : ""}`;

  return (
    <Screen title="Subscription" header="bar" back={{ href: "/profile", label: "Profile" }}>
      {loading && !data ? <Loading /> : null}
      {error ? <Notice kind="error" text={error} /> : null}
      {message ? <Notice kind={message.kind} text={message.text} /> : null}
      {data && !sub ? (
        <View style={{ backgroundColor: colors.card, borderRadius: 28, borderWidth: 1, borderColor: colors.border, padding: 16, marginTop: 12, gap: 10 }}>
          <Text style={{ fontSize: 16, fontWeight: "800", color: colors.text }}>You have not chosen a plan</Text>
          <Text style={{ fontSize: 13, color: colors.muted }}>Our team assigns your cook either way. Start a free trial or pick a plan when you are ready.</Text>
          <Button label="Choose a plan" onPress={() => router.push("/choose-plan")} />
        </View>
      ) : null}
      {data && sub ? (
        <>
          {trialNote ? <Notice kind="notice" text={trialNoticeText(trialNote)} /> : null}
          {notice ? <Notice kind="notice" text={notice} /> : null}
          <View style={{ backgroundColor: colors.ink, borderRadius: 28, padding: 16, marginTop: 12, gap: 6 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ fontSize: 12, color: "#C9CCDB" }}>Current plan</Text>
              <View style={{ backgroundColor: colors.limeTint, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3 }}><Text style={{ fontSize: 11, fontWeight: "700", color: colors.limeDark }}>{label}</Text></View>
            </View>
            <Text accessibilityRole="header" style={{ fontSize: 22, fontWeight: "800", color: "#fff", letterSpacing: -0.4 }}>{title}</Text>
            <Text style={{ fontSize: 12, color: "#C9CCDB" }}>{line}</Text>
            {sub.status === "pending_payment" ? <View style={{ marginTop: 10 }}><Button onDark label={busy ? "Please wait…" : "Pay now"} disabled={busy} onPress={() => sub.kind && void pay(() => startCheckoutOnServer(sub.kind!))} /></View> : null}
            {renewal ? (
              <View style={{ marginTop: 10 }}>
                <Text style={{ fontSize: 13, color: "#fff" }}>{renewal.pricePaise === null ? `${KIND_LABEL[renewal.kind]} is not available right now. Choose Change plan to pick another.` : `Renew ${KIND_LABEL[renewal.kind]} for ${formatRupees(renewal.pricePaise)} and your paid days run until ${fmt(renewal.newEnd)}.`}</Text>
                {renewal.pricePaise === null ? null : <Button onDark label={busy ? "Please wait…" : "Renew"} disabled={busy} onPress={() => void pay(startRenewalOnServer)} />}
              </View>
            ) : null}
            {live && sub.status !== "cancelled" && sub.status !== "pending_payment" ? (
              <View style={{ flexDirection: "row", gap: 10, marginTop: 10 }}>
                <Pressable accessibilityRole="button" accessibilityLabel={sub.status === "paused" ? "Resume service" : "Pause service"} disabled={busy}
                  onPress={() => void act(sub.status === "paused" ? "resume_subscription" : "pause_subscription", { p_subscription: sub.id }, sub.status === "paused" ? "Your service has resumed." : "Your service is paused.")}
                  style={{ flex: 1, minHeight: 48, borderRadius: 24, backgroundColor: colors.lime, alignItems: "center", justifyContent: "center", opacity: busy ? 0.5 : 1 }}>
                  <Text style={{ fontSize: 14, fontWeight: "800", color: colors.ink }}>{sub.status === "paused" ? "Resume service" : "Pause service"}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Change plan" disabled={busy} accessibilityState={sub.isTrial ? { disabled: busy } : { expanded: changing, disabled: busy }} onPress={() => (sub.isTrial ? router.push("/choose-plan") : setChanging((c) => !c))}
                  style={{ flex: 1, minHeight: 48, borderRadius: 24, borderWidth: 1, borderColor: "#3A3E55", alignItems: "center", justifyContent: "center" }}>
                  <Text style={{ fontSize: 14, fontWeight: "800", color: "#fff" }}>Change plan</Text>
                </Pressable>
              </View>
            ) : null}
            {!live ? <View style={{ marginTop: 10 }}><Button onDark label="Choose a plan" onPress={() => router.push("/choose-plan")} /></View> : null}
          </View>

          {changing && sub.kind ? (
            <View style={{ backgroundColor: colors.card, borderRadius: 28, borderWidth: 1, borderColor: colors.border, padding: 16, marginTop: 10 }}>
              <Text style={{ fontSize: 12, fontWeight: "700", color: colors.muted, letterSpacing: 0.5 }}>CHANGE TO, FROM YOUR NEXT PERIOD</Text>
              <View style={{ flexDirection: "row", gap: 10, marginTop: 10 }}>
                {/* the plan they have is offered too once another is scheduled: choosing it takes that change back */}
                {KINDS.filter((k) => k !== sub.kind || sub.nextKind).map((k: BillingKind) => {
                  const p = priceFor(data.prices, k);
                  return (
                    <Pressable key={k} accessibilityRole="button" accessibilityLabel={`${k === sub.kind ? "Stay on" : "Change to"} ${KIND_LABEL[k]}, ${p === null ? "not available yet" : formatRupees(p)}${sub.nextKind === k ? ", already scheduled" : ""}`} disabled={p === null || busy}
                      onPress={() => void act("change_plan", { p_subscription: sub.id, p_kind: k }, k === sub.kind ? `You stay on ${KIND_LABEL[k]}.` : `We will move you to ${KIND_LABEL[k]} when this period ends.`)}
                      style={{ flex: 1, minHeight: 56, borderRadius: 18, borderWidth: 1.5, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center", opacity: p === null ? 0.5 : 1 }}>
                      <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>{KIND_LABEL[k]}</Text>
                      <Text style={{ fontSize: 11, color: colors.muted }}>{p === null ? "Not available yet" : formatRupees(p)}</Text>
                    </Pressable>
                  );
                })}
              </View>
              {sub.nextKind ? <Text style={{ fontSize: 12, color: colors.muted, marginTop: 10 }}>Already set: {KIND_LABEL[sub.nextKind]} from your next period.</Text> : null}
            </View>
          ) : null}

          {sub.paymentLabel ? (
            <View style={{ backgroundColor: colors.card, borderRadius: 24, borderWidth: 1, borderColor: colors.border, padding: 14, marginTop: 10, flexDirection: "row", alignItems: "center", gap: 12 }}>
              <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.limeTint, alignItems: "center", justifyContent: "center" }}>
                <Icon name={sub.paymentLabel.startsWith("Card") ? "card" : "phone"} size={20} color={colors.limeDark} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: "800", color: colors.text }}>{sub.paymentLabel}</Text>
                <Text style={{ fontSize: 12, color: colors.muted }}>Paid through our payment partner</Text>
              </View>
            </View>
          ) : null}

          <View style={{ backgroundColor: colors.card, borderRadius: 28, borderWidth: 1, borderColor: colors.border, padding: 16, marginTop: 10 }}>
            <Text accessibilityRole="header" style={{ fontSize: 12, fontWeight: "700", color: colors.muted, letterSpacing: 0.5 }}>INVOICES</Text>
            {data.invoices.length === 0 ? <Text style={{ fontSize: 13, color: colors.muted, marginTop: 10 }}>No invoices yet. One appears after each payment.</Text> : null}
            {data.invoices.map((i, n) => (
              <View key={i.number} accessible accessibilityLabel={`${i.number}, ${invoiceRow(i.issuedAt, i.amountPaise)}, paid`} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 10, borderTopWidth: n ? 1 : 0, borderTopColor: colors.border, marginTop: n ? 0 : 8 }}>
                <View>
                  <Text style={{ fontSize: 15, fontWeight: "800", color: colors.text }}>{i.number}</Text>
                  <Text style={{ fontSize: 12, color: colors.muted }}>{invoiceRow(i.issuedAt, i.amountPaise)}</Text>
                </View>
                <View style={{ backgroundColor: colors.limeTint, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3 }}><Text style={{ fontSize: 11, fontWeight: "700", color: colors.limeDark }}>Paid</Text></View>
              </View>
            ))}
          </View>

          {live && sub.status !== "cancelled" ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Cancel subscription" accessibilityState={{ disabled: busy, busy }} disabled={busy} onPress={confirmCancel} style={{ minHeight: 48, alignItems: "center", justifyContent: "center", marginTop: 14 }}>
              <Text style={{ fontSize: 14, fontWeight: "800", color: "#C0261C" }}>Cancel subscription</Text>
            </Pressable>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

export default fresh(Subscription);
