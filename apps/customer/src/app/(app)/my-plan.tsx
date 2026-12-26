import { useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { onboardingFrom } from "@core/onboarding/context-from-client";
import { calculateTargets } from "@core/domain/targets";
import { canRequestChange, cookCardFor, decisionLine, planName, validateChangeReason } from "@core/account/my-plan";
import { Button, Loading, Notice, Screen } from "../../components";
import { Icon, type IconName } from "../../icons";
import { loadPlan } from "../../plan-data";
import { detailsChangedSince, safetyShown } from "@core/plan-review/plan";
import { customerSafetyWords } from "@core/domain/medicines";
import { supabase } from "../../supabase";
import { useLoad } from "../../useLoad";
import { colors } from "../../theme";
import { Text, TextInput } from "../../ui";
import { fresh } from "../../fresh";

type Request = { id: string; status: "open" | "approved" | "declined"; reason: string };

async function loadMyPlan() {
  const { data: u } = await supabase.auth.getSession();
  const user = u.session?.user;
  if (!user) throw new Error("signed_out");
  const [plan, { holderId }, cook] = await Promise.all([loadPlan("current"), onboardingFrom(supabase), supabase.rpc("my_cook")]);
  if (cook.error) throw new Error("cook_unavailable");
  const householdId = plan.ctx.householdId;
  const reqs = householdId ? await supabase.from("change_requests").select("id,status,reason").eq("household_id", householdId).order("created_at", { ascending: false }) : { data: [] };
  if ("error" in reqs && reqs.error) throw new Error("requests_unavailable");
  return {
    plan,
    userId: user.id,
    holderId,
    householdId,
    cook: ((cook.data as { cook_name: string | null; visit_times: string | null; status: string }[] | null) ?? [])[0] ?? null,
    requests: (reqs.data ?? []) as Request[],
  };
}

const Row = ({ icon, title, note, last }: { icon: IconName; title: string; note: string; last?: boolean }) => (
  <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, borderBottomWidth: last ? 0 : 1, borderBottomColor: colors.border }}>
    <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: colors.limeTint, alignItems: "center", justifyContent: "center" }}>
      <Icon name={icon} size={18} color={colors.limeDark} />
    </View>
    <View style={{ flex: 1 }}>
      <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>{title}</Text>
      <Text style={{ fontSize: 12, color: colors.muted }}>{note}</Text>
    </View>
  </View>
);

const WEEK_START = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", day: "numeric", month: "long" });
const MEALS = ["breakfast", "lunch", "snack", "dinner"];

/** The design's "My plan" board (FR-CUS-12): the plan card with targets, what the plan includes, and the assigned cook with a way to ask for a change. */
function MyPlan() {
  const router = useRouter();
  const { data, error, loading, reload } = useLoad(loadMyPlan, "my-plan");
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState<{ kind: "notice" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const plan = data?.plan.ctx.loaded?.plan ?? null;
  const people = plan?.people ?? [];
  const me = people.find((p) => p.id === data?.holderId) ?? people[0];
  const targets = me ? calculateTargets(me) : null;
  const words = customerSafetyWords(people);
  const slots = MEALS.filter((s) => !plan || plan.meals.some((m) => m.slot === s));
  const mealsADay = slots.length || MEALS.length;
  const slotWords = (slots.length ? slots : MEALS).join(", ");
  const cook = cookCardFor(data?.cook ? { status: data.cook.status, cookName: data.cook.cook_name } : null);
  const latest = data?.requests[0];

  const pct = (kcal: number) => (targets ? Math.round((kcal / Math.max(1, targets.carbsG * 4 + targets.fatG * 9 + targets.proteinG * 4)) * 100) : 0);
  const carbs = targets ? pct(targets.carbsG * 4) : 0;
  const fat = targets ? pct(targets.fatG * 9) : 0;
  const protein = targets ? Math.max(0, 100 - carbs - fat) : 0;

  async function send() {
    if (!data) return;
    const v = validateChangeReason(reason);
    if (!v.ok) return setMessage({ kind: "error", text: v.message });
    const can = canRequestChange(data.requests);
    if (!can.ok) return setMessage({ kind: "error", text: can.message });
    if (!data.householdId) return setMessage({ kind: "error", text: "We could not find your household." });
    setBusy(true);
    setMessage(null);
    let r: { error: { code?: string } | null };
    try {
      r = await supabase.from("change_requests").insert({ household_id: data.householdId, requested_by: data.userId, reason: v.reason });
    } catch {
      r = { error: {} };
    } finally {
      setBusy(false);
    }
    if (r.error) {
      return setMessage({ kind: "error", text: r.error.code === "23505" ? "You already have a request open." : "We could not send that. Nothing was changed. Please try again." });
    }
    setAsking(false);
    setReason("");
    setMessage({ kind: "notice", text: "Your request has been sent. Our team will decide and tell you." });
    await reload();
  }

  return (
    <Screen title="My plan" header="tab">
      {loading && !data ? <Loading /> : null}
      {error ? <Notice kind="error" text={error} /> : null}
      {message ? <Notice kind={message.kind} text={message.text} /> : null}
      {data ? (
        <>
          <View style={{ backgroundColor: colors.ink, borderRadius: 28, padding: 16, marginTop: 12, gap: 10 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ fontSize: 11, color: "#C9CCDB" }}>{plan ? `Week of ${WEEK_START.format(new Date(`${plan.startDate}T00:00:00Z`))}` : "No plan yet"}</Text>
              {plan ? <View style={{ backgroundColor: colors.limeTint, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3 }}><Text style={{ fontSize: 11, fontWeight: "700", color: colors.limeDark }}>{plan.status === "confirmed" || plan.status === "in_progress" ? "Active" : "To confirm"}</Text></View> : null}
            </View>
            <Text accessibilityRole="header" style={{ fontSize: 24, fontWeight: "800", color: "#fff", letterSpacing: -0.5 }}>{planName(people.map((p) => p.goal))}</Text>
            {targets ? (
              <>
                <View style={{ flexDirection: "row", gap: 18 }}>
                  <View><Text style={{ fontSize: 22, fontWeight: "800", color: "#fff" }}>{Math.round(targets.kcal).toLocaleString("en-IN")}</Text><Text style={{ fontSize: 11, color: "#C9CCDB" }}>kcal a day</Text></View>
                  <View><Text style={{ fontSize: 22, fontWeight: "800", color: "#fff" }}>{Math.round(targets.proteinG)} g</Text><Text style={{ fontSize: 11, color: "#C9CCDB" }}>protein a day</Text></View>
                  <View><Text style={{ fontSize: 22, fontWeight: "800", color: "#fff" }}>{mealsADay}</Text><Text style={{ fontSize: 11, color: "#C9CCDB" }}>meals a day</Text></View>
                </View>
                <View style={{ flexDirection: "row", gap: 4 }}>
                  <View style={{ flex: Math.max(1, carbs), height: 5, borderRadius: 3, backgroundColor: colors.lime }} />
                  <View style={{ flex: Math.max(1, fat), height: 5, borderRadius: 3, backgroundColor: "#F0A030" }} />
                  <View style={{ flex: Math.max(1, protein), height: 5, borderRadius: 3, backgroundColor: "#E5484D" }} />
                </View>
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <Text style={{ fontSize: 11, color: "#C9CCDB" }}>Carbs {carbs}%</Text>
                  <Text style={{ fontSize: 11, color: "#C9CCDB" }}>Fat {fat}%</Text>
                  <Text style={{ fontSize: 11, color: "#C9CCDB" }}>Protein {protein}%</Text>
                </View>
              </>
            ) : <Text style={{ fontSize: 13, color: "#C9CCDB" }}>Make your plan from Household to see your daily targets here.</Text>}
          </View>

          <View style={{ backgroundColor: colors.card, borderRadius: 28, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 16, paddingVertical: 6, marginTop: 10 }}>
            <Text style={{ fontSize: 12, color: colors.muted, marginTop: 8 }}>What is in your plan</Text>
            <Row icon="calendar" title={slotWords.charAt(0).toUpperCase() + slotWords.slice(1)} note="Planned a week at a time, you approve it first" />
            {plan && safetyShown(plan, data!.plan.ctx.loaded!.hasConsent)
              ? <Row icon="shield" title="Safe for you" note={[words.checked, words.advice].filter(Boolean).join(" ")} />
              : <Row icon="shield" title="Safety check" note={plan && detailsChangedSince(plan, data!.plan.ctx.loaded!.hasConsent) ? "Dishes were checked when you confirmed. Your new details are used from your next week" : plan ? "Not up to date. Open your weekly plan before relying on it" : "Dishes are checked when your plan is made"} />}
            <Row icon="leaf" title="Cooked at home" note={`${plan?.defaults.oil === "low" ? "Low oil, fresh" : "Fresh"}, made in your kitchen`} last />
          </View>

          <View style={{ backgroundColor: colors.card, borderRadius: 28, borderWidth: 1, borderColor: colors.border, padding: 16, marginTop: 10, gap: 12 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.ink, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontSize: 16, fontWeight: "800", color: colors.lime }}>{cook.kind === "assigned" ? cook.name.slice(0, 1).toUpperCase() : "?"}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: "800", color: colors.text }}>{cook.kind === "assigned" ? `${cook.name}, your cook` : "Your cook"}</Text>
                <Text style={{ fontSize: 12, color: colors.muted }}>{cook.kind === "assigned" ? `Assigned by our team${data.cook?.visit_times ? ` · visits ${data.cook.visit_times}` : ""}` : cook.text}</Text>
              </View>
              <View style={{ backgroundColor: colors.limeTint, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 }}>
                <Text style={{ fontSize: 11, fontWeight: "700", color: colors.limeDark }}>{cook.kind === "assigned" ? "Assigned" : "Assigning"}</Text>
              </View>
            </View>
            {latest ? <Text style={{ fontSize: 12, color: colors.muted }}>{`Your request: ${decisionLine(latest.status)}`}</Text> : null}
            <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 10 }}>
              <View style={{ flexGrow: 1, flexBasis: 140 }}><Button label="View weekly plan" onPress={() => router.push("/plan")} /></View>
              <View style={{ flexGrow: 1, flexBasis: 140 }}><Button label="Request a change" secondary disabled={latest?.status === "open"} onPress={() => { setAsking((a) => !a); setMessage(null); }} /></View>
            </View>
            {asking ? (
              <View style={{ gap: 8 }}>
                <Text style={{ fontSize: 12, fontWeight: "600", color: colors.muted }}>Tell us why you would like a different cook</Text>
                <TextInput accessibilityLabel="Why you would like a different cook" value={reason} onChangeText={setReason} multiline maxLength={500}
                  style={{ minHeight: 88, borderWidth: 1, borderColor: colors.border, borderRadius: 18, padding: 14, fontSize: 14, color: colors.text, backgroundColor: colors.card, textAlignVertical: "top" }} />
                <Button label={busy ? "Sending…" : "Send request"} disabled={busy} onPress={() => void send()} />
              </View>
            ) : null}
          </View>
        </>
      ) : null}
    </Screen>
  );
}

export default fresh(MyPlan);
