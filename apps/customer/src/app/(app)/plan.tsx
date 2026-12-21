import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { makePlanWords, planWords } from "@core/plan-review/error-words";
import { Button, Loading, Notice, Screen } from "../../components";
import { makePlanOnServer } from "../../api";
import { MealRow } from "../../meal-row";
import { dayLabel, loadPlan, NO_PLAN, useRunner } from "../../plan-data";
import { useLoad } from "../../useLoad";
import { colors, ui } from "../../theme";

export default function Plan() {
  const { data, error, loading, reload } = useLoad(loadPlan);
  const { message, busy, run } = useRunner(reload);
  const router = useRouter();

  const makePlan = () =>
    run(async () => {
      const r = await makePlanOnServer();
      if (r.status === "saved") return { kind: "notice", text: "Your plan is ready. Please look it over and confirm." };
      if (r.status === "exists") return { kind: "notice", text: "Your plan is ready." };
      if (r.status === "rejected") return { kind: "notice", text: r.message ?? makePlanWords("save_failed") };
      if (r.status === "sign_in" || r.status === "forbidden") return { kind: "error", text: "Please sign in again." };
      return { kind: "error", text: makePlanWords(r.status) };
    });

  const confirm = () =>
    run(async () => {
      if (!data?.ctx.planId) return { kind: "error", text: NO_PLAN };
      const r = await data.ctx.actions.confirm(data.ctx.planId);
      if (!r.ok) return { kind: "error", text: r.reasons?.length ? `Not yet: ${r.reasons.join("; ")}.` : planWords(r.error) };
      return { kind: "notice", text: "Your week is confirmed." };
    });

  const skip = (key: string) =>
    run(async () => {
      if (!data?.ctx.planId) return { kind: "error", text: NO_PLAN };
      const r = await data.ctx.actions.skip(data.ctx.planId, key);
      if (!r.ok) return { kind: "error", text: planWords(r.error) };
      return { kind: "notice", text: "Meal skipped. Your cook has been told." };
    });

  const view = data?.view ?? null;
  return (
    <Screen title="Your week" subtitle={view?.status}>
      {loading && !data ? <Loading /> : null}
      {error ? <Notice kind="error" text={error} /> : null}
      {message ? <Notice kind={message.kind} text={message.text} /> : null}
      {data && !view ? (
        <>
          <Text style={ui.body}>Your meal plan is not ready. Once your household details are complete and your plan is made, it will show here.</Text>
          <Button label={busy ? "Making your plan…" : "Make my plan"} disabled={busy} onPress={() => void makePlan()} />
        </>
      ) : null}
      {view && !view.confirmed ? (
        <>
          <Button label="Confirm week" disabled={busy || !view.confirm.enabled} onPress={() => void confirm()} />
          {!view.confirm.enabled ? <Text style={ui.body}>Not ready: {view.confirm.reasons.join("; ")}.</Text> : null}
        </>
      ) : null}
      {view ? (
        <>
          <Button label="Today's meals" secondary onPress={() => router.push("/today")} />
          <Button label="Pause service" secondary onPress={() => router.push("/pause")} />
        </>
      ) : null}
      {view?.days.map((d) => (
        <View key={d.day}>
          <Text accessibilityRole="header" style={{ fontSize: 18, fontWeight: "700", color: colors.text, marginTop: 24 }}>{dayLabel(d.date)}</Text>
          {d.meals.map((m) => (
            <MealRow key={m.key} m={m} busy={busy} onSkip={(k) => void skip(k)} onChange={(k) => router.push({ pathname: "/meal/[key]", params: { key: k } })} />
          ))}
        </View>
      ))}
    </Screen>
  );
}
