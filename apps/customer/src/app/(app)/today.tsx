import { Text } from "react-native";
import { useRouter } from "expo-router";
import { planWords } from "@core/plan-review/error-words";
import { todaysMeals } from "@core/plan-review/screen-view";
import { Loading, Notice, Screen } from "../../components";
import { MealRow } from "../../meal-row";
import { dayLabel, loadPlan, NO_PLAN, useRunner } from "../../plan-data";
import { useLoad } from "../../useLoad";
import { ui } from "../../theme";

/** AC-NAT-07: Today's meals, from the same `todaysMeals` the web app uses. India time decides which day is today. */
export default function Today() {
  const { data, error, loading, reload } = useLoad(loadPlan);
  const { message, busy, run } = useRunner(reload);
  const router = useRouter();

  const skip = (key: string) =>
    run(async () => {
      if (!data?.ctx.planId) return { kind: "error", text: NO_PLAN };
      const r = await data.ctx.actions.skip(data.ctx.planId, key);
      if (!r.ok) return { kind: "error", text: planWords(r.error) };
      return { kind: "notice", text: "Meal skipped. Your cook has been told." };
    });

  const loaded = data?.ctx.loaded ?? null;
  const today = loaded ? todaysMeals(loaded.plan, { now: data!.ctx.now(), hasConsent: loaded.hasConsent }) : null;
  return (
    <Screen title="Today's meals" subtitle={today ? dayLabel(today.date) : undefined} back={{ href: "/plan", label: "Your week" }}>
      {loading && !data ? <Loading /> : null}
      {error ? <Notice kind="error" text={error} /> : null}
      {message ? <Notice kind={message.kind} text={message.text} /> : null}
      {data && !loaded ? <Text style={ui.body}>{NO_PLAN} Make your plan from Your week.</Text> : null}
      {today && today.meals.length === 0 ? <Text style={ui.body}>There are no meals planned for today.</Text> : null}
      {today?.meals.map((m) => (
        <MealRow key={m.key} m={m} busy={busy} onSkip={(k) => void skip(k)} onChange={(k) => router.push({ pathname: "/meal/[key]", params: { key: k } })} />
      ))}
    </Screen>
  );
}
