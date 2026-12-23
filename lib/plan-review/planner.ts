// Spec 020. Chooses who plans a household's week: the AI model when there is a key, the switch is on and someone agreed, else the
// rule-based engine. Server only: it holds the Groq key and writes with the server's database client.
import type { AiEngine } from "../ai/engine";
import { AI_CONSENT_VERSION } from "../ai/model/consent";
import { ModelEngine, type Ask } from "../ai/model/engine";
import { groqClient } from "../ai/model/groq";
import { checkInputs } from "../ai/inputs";
import { currentAnswers, missingRequired } from "../ai/questions";
import type { HouseholdDraft } from "../ai/types";
import type { Ingredient } from "../domain/types";
import type { Planner } from "./generation";
import type { PlanDb } from "./supabase-port";

export interface PlannerDeps {
  apiKey: string | undefined;
  /** The customer's own client: the database checks the household is theirs. */
  user: Pick<PlanDb, "rpc" | "select">;
  /** The server's client: customers may not count calls or write usage and notes. */
  admin: Pick<PlanDb, "rpc" | "insert">;
  fallback: AiEngine;
  ingredients: Record<string, Ingredient>;
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
}

/** Null means "use the rule-based engine". Any doubt ends there (AC-MOD-12). */
export async function plannerFor(deps: PlannerDeps, householdId: string, draft: HouseholdDraft): Promise<Planner | null> {
  const key = deps.apiKey?.trim();
  if (!key) return null;
  const { data, error } = await deps.user.rpc("model_access", { p_household: householdId, p_version: AI_CONSENT_VERSION });
  const access = data as { on?: boolean; consented?: string[] } | null;
  if (error || !access?.on || !access.consented?.length) return null;
  const consented = new Set(access.consented);

  const saved = await deps.user.select("diet_answers", { household_id: householdId });
  if (saved.error) return null;
  // AC-DIE-06, 07: asked before anything is planned, and only when the model is the one who will plan
  const { missing, planned } = checkInputs(draft);
  const rows = (saved.data ?? []).map((r) => ({ profile: String(r.profile_id), question_id: String(r.question_id), answer: String(r.answer), updated_at: r.updated_at ? String(r.updated_at) : undefined }));
  const answers = Object.fromEntries(draft.members.map((m) => [m.id, currentAnswers(m, rows.filter((r) => r.profile === m.id))]));
  const byModel = missing.length === 0 && planned.every((m) => consented.has(m.id) && m.ageYears! >= 18);
  const unanswered: Ask[] = byModel ? planned.flatMap((m) => missingRequired(m, answers[m.id]).map((questionId) => ({ personId: m.id, questionId }))) : [];

  const engine = new ModelEngine({
    client: groqClient(key, { fetch: deps.fetch }),
    fallback: deps.fallback,
    ingredients: deps.ingredients,
    cuisines: draft.cuisines,
    consented: (personId) => consented.has(personId),
    answers,
    // decided once for the whole plan: a retry for one adult must not bring the model into a home it does not plan
    planWithModel: byModel,
    takeCall: async () => {
      const r = await deps.admin.rpc("take_model_call", { p_household: householdId });
      return !r.error && r.data === true;
    },
    record: async (u) => {
      await deps.admin.insert("model_usage", [{ household_id: householdId, model: u.model, prompt_version: u.promptVersion, input_tokens: u.inputTokens, output_tokens: u.outputTokens, ms: u.ms, outcome: u.outcome }]);
    },
  });

  return {
    engine,
    reviewNotes: engine.reviewNotes,
    questions: () => [...unanswered, ...engine.asked],
    saveNotes: async (planId, notes) => {
      await deps.admin.insert("plan_ai_notes", notes.map((note) => ({ plan_id: planId, note: note.slice(0, 1000) })));
    },
  };
}
