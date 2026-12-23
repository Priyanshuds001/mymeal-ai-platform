import { useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { currentAnswers, QUESTIONS, type Question } from "@core/ai/questions";
import { onboardingFrom } from "@core/onboarding/context-from-client";
import { indiaToday } from "@core/plan-review/cutoff";
import { Button, Chip, Loading, Notice, Screen } from "../../components";
import { supabase } from "../../supabase";
import { useLoad } from "../../useLoad";
import { colors, ui } from "../../theme";
import { Text } from "../../ui";
import { fresh } from "../../fresh";
import { heldQuestions } from "../../pending-questions";

async function load() {
  const ctx = await onboardingFrom(supabase);
  const [draft, saved] = await Promise.all([
    ctx.service.buildDraft(ctx.householdId, indiaToday(new Date())),
    supabase.from("diet_answers").select("profile_id,question_id,answer,updated_at").eq("household_id", ctx.householdId),
  ]);
  if (!draft || saved.error) throw new Error("questions_unavailable");
  const answers: Record<string, string> = {};
  const rows = (saved.data ?? []) as { profile_id: string; question_id: string; answer: string; updated_at: string }[];
  // an answer that is out of date, or whose condition is gone, opens empty
  for (const p of draft.members)
    for (const [question, answer] of Object.entries(currentAnswers(p, rows.filter((r) => r.profile_id === p.id)))) answers[`${p.id}:${question}`] = answer;
  return { people: draft.members, answers };
}

function pick(q: Question, now: string, value: string): string {
  if (!q.multi) return value;
  const had = now ? now.split(",") : [];
  if (value === "none") return "none";
  const next = had.includes(value) ? had.filter((v) => v !== value) : [...had.filter((v) => v !== "none"), value];
  return next.join(",");
}

/**
 * The dietitian's fixed questions (spec 030). Shown when a plan cannot be made without them, and from Privacy to change an answer.
 * The design has no board for this, so it uses the onboarding steps' headings, chips and button.
 */
function DietQuestions() {
  const router = useRouter();
  const { data, error, loading } = useLoad(load);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const wanted = new Set(heldQuestions()?.ask ?? []);

  // what is needed now, what was asked for, and what was answered before so it can be changed
  const shown = (data?.people ?? [])
    .map((p) => ({ person: p, questions: QUESTIONS.filter((q) => q.applies(p) && (wanted.has(`${p.id}:${q.id}`) || data!.answers[`${p.id}:${q.id}`] || q.required)) }))
    .filter((x) => x.questions.length > 0);
  const value = (key: string) => picked[key] ?? data?.answers[key] ?? "";
  const unanswered = shown.some(({ person, questions }) => questions.some((q) => !value(`${person.id}:${q.id}`)));

  async function save() {
    setBusy(true);
    setProblem(null);
    for (const [key, answer] of Object.entries(picked)) {
      const [profile, question] = key.split(":");
      if (!answer) continue;
      const r = await supabase.rpc("set_diet_answer", { p_profile: profile, p_question: question, p_answer: answer });
      if (r.error) {
        setBusy(false);
        return setProblem("We could not save that. Nothing was changed. Please try again.");
      }
    }
    setBusy(false);
    router.replace(wanted.size ? "/start-date" : "/privacy");
  }

  return (
    <Screen title="A few questions" header="bar" back={{ href: wanted.size ? "/start-date" : "/privacy", label: "Back" }}
      footer={shown.length ? <Button label={busy ? "Saving…" : "Save answers"} disabled={busy || unanswered} onPress={() => void save()} /> : undefined}>
      {loading && !data ? <Loading /> : null}
      {error ? <Notice kind="error" text={error} /> : null}
      {problem ? <Notice kind="error" text={problem} /> : null}
      {data && !shown.length ? <Text style={ui.body}>There is nothing to answer just now.</Text> : null}
      {shown.length ? <Text style={ui.body}>Your dietitian needs these to plan safely. If you are not sure, say so and a person will check.</Text> : null}
      {shown.map(({ person, questions }) => (
        <View key={person.id} style={{ marginTop: 18 }}>
          <Text accessibilityRole="header" style={ui.caps}>{person.name}</Text>
          {questions.map((q) => {
            const key = `${person.id}:${q.id}`;
            const now = value(key);
            return (
              <View key={q.id} style={{ marginTop: 10 }}>
                <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text, marginBottom: 8 }}>{q.text}</Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {q.choices.map((c) => (
                    <Chip key={c.value} label={c.label} radio={!q.multi} accessibilityLabel={`${person.name}: ${c.label}`}
                      on={q.multi ? now.split(",").includes(c.value) : now === c.value}
                      onPress={() => setPicked((all) => ({ ...all, [key]: pick(q, now, c.value) }))} />
                  ))}
                </View>
              </View>
            );
          })}
        </View>
      ))}
    </Screen>
  );
}

export default fresh(DietQuestions);
