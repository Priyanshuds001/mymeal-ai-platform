import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { onboardingFrom } from "@core/onboarding/context-from-client";
import { needsDetails } from "@core/onboarding/household-view";
import { indiaToday, mealDate } from "@core/plan-review/cutoff";
import { makePlanWords } from "@core/plan-review/error-words";
import { firstStart, MAX_DAYS_AHEAD, slotsOpen } from "@core/plan-review/start-date";
import { makePlanOnServer } from "../../api";
import { Calendar } from "../../calendar";
import { Button, Chip, Loading, Notice, Screen } from "../../components";
import { supabase } from "../../supabase";
import { useLoad } from "../../useLoad";
import { colors } from "../../theme";
import { Text } from "../../ui";
import { fresh } from "../../fresh";
import { clearQuestions, heldQuestions, holdQuestions } from "../../pending-questions";

const SHORT = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const short = (iso: string) => SHORT.format(new Date(`${iso}T00:00:00Z`));
const list = (words: string[]) => words.join(", ").replace(/, ([^,]*)$/, " and $1");

async function loadMeals() {
  const ctx = await onboardingFrom(supabase);
  const h = await ctx.submit.answers(ctx.householdId);
  if (!h) throw new Error("no_household");
  // null: a new account with no answers yet, which goes to the household steps first (AC-ONB-41)
  return needsDetails(h) ? null : h.mealsWanted;
}

/**
 * When cooking should start and, if the customer likes, stop. It opens on the earliest day that can still be cooked, which is today
 * while one of today's meals is far enough off. The design has no board for this, so it uses the pause board's calendar.
 */
function StartDate() {
  const router = useRouter();
  // the day after the confirmed week, when the customer came to make the next one
  const { from: asked } = useLocalSearchParams<{ from?: string }>();
  const { data: wanted, error, loading, reload } = useLoad(loadMeals);
  useEffect(() => { if (wanted === null) router.replace("/onboarding"); }, [wanted, router]);
  useFocusEffect(useCallback(() => { void reload(); }, [reload]));
  const [pickedFrom, setFrom] = useState<string | null>(() => heldQuestions()?.from ?? asked ?? null);
  const [until, setUntil] = useState<string | null>(() => heldQuestions()?.until ?? null);
  const [editing, setEditing] = useState<"from" | "until">("from");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [unfinished, setUnfinished] = useState(false);

  const now = new Date();
  const today = indiaToday(now);
  const earliest = wanted ? firstStart(wanted, now) : today;
  const from = pickedFrom && pickedFrom >= earliest ? pickedFrom : earliest;
  const todays = wanted ? slotsOpen(today, wanted, now) : [];

  async function go() {
    setBusy(true);
    setProblem(null);
    setUnfinished(false);
    try {
      const saved = await supabase.rpc("set_service_dates", { p_from: from, p_until: until });
      if (saved.error) return setProblem(makePlanWords("bad_dates"));
      const r = await makePlanOnServer({ from, until });
      if ((r.status === "saved" || r.status === "exists") && r.planId) {
        clearQuestions();
        router.replace({ pathname: "/plan", params: { plan: r.planId } });
      }
      else if (r.status === "needs_answers") {
        holdQuestions({ ask: (r.questions ?? []).map((q) => `${q.personId}:${q.questionId}`), from, until });
        router.push("/diet-questions");
      }
      else if (r.status === "sign_in" || r.status === "forbidden") setProblem("Please sign in again.");
      else {
        setProblem(r.message ?? makePlanWords(r.status));
        setUnfinished(r.status === "needs_input");
      }
    } catch {
      setProblem(makePlanWords("save_failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title="When should we cook?" header="bar" back={{ href: "/plan", label: "Weekly plan" }}
      footer={wanted ? <Button label={busy ? "Making your plan…" : "Make my plan"} disabled={busy} onPress={() => void go()} /> : undefined}>
      {loading && !wanted ? <Loading /> : null}
      {error ? <Notice kind="error" text={error} /> : null}
      {problem ? <Notice kind="error" text={problem} /> : null}
      {unfinished ? <Button label="Finish household steps" secondary onPress={() => router.push("/onboarding")} /> : null}
      {wanted ? (
        <>
          <View style={{ backgroundColor: colors.limeTint, borderRadius: 20, padding: 14, marginTop: 14 }}>
            <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>
              {asked && from > earliest ? `Your next week starts on ${short(from)}.` : todays.length ? `We can start today, with ${list(todays)}.` : `It is too late for today. The earliest start is ${short(earliest)}.`}
            </Text>
            <Text style={{ fontSize: 12, color: colors.muted, marginTop: 4 }}>
              {asked ? "" : "Our team still has to assign your cook. "}Meals today and tomorrow may be past the 6 pm time to skip them or change portions. A dish can be swapped until your cook's visit starts.
            </Text>
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 }}>
            <Chip label={`From ${from === today ? "today" : short(from)}`} on={editing === "from"} onPress={() => setEditing("from")} />
            <Chip label={until ? `Until ${short(until)}` : "Add a last date"} on={editing === "until"} onPress={() => setEditing("until")} />
            {until ? <Chip label="Remove last date" onPress={() => setUntil(null)} /> : null}
          </View>
          <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text, marginTop: 14 }}>
            {editing === "from" ? "Pick the first day to cook" : "Pick the last day to cook"}
          </Text>
          <Calendar key={editing} start={editing === "from" ? from : until ?? from} range={{ start: from, end: until ?? "" }} today={today}
            min={editing === "from" ? earliest : from} max={editing === "from" ? mealDate(today, MAX_DAYS_AHEAD) : undefined}
            onPick={(d) => {
              if (editing === "until") return setUntil(d);
              setFrom(d);
              if (until && until < d) setUntil(null);
            }} />
          <Text style={{ fontSize: 12, color: colors.muted, marginTop: 12 }}>
            The last date is optional. Your plan is made a week at a time. If you already confirmed a week that covers the day you pick, the new one starts right after it.
          </Text>
        </>
      ) : null}
    </Screen>
  );
}

export default fresh(StartDate);
