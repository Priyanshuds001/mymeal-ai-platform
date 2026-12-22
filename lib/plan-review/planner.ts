// Spec 020. Chooses who plans a household's week: the AI model when there is a key, the switch is on and someone agreed, else the
// rule-based engine. Server only: it holds the Groq key and writes with the server's database client.
import type { AiEngine } from "../ai/engine";
import { AI_CONSENT_VERSION } from "../ai/model/consent";
import { ModelEngine } from "../ai/model/engine";
import { groqClient } from "../ai/model/groq";
import type { HouseholdDraft } from "../ai/types";
import type { Ingredient } from "../domain/types";
import type { Planner } from "./generation";
import type { PlanDb } from "./supabase-port";

export interface PlannerDeps {
  apiKey: string | undefined;
  /** The customer's own client: the database checks the household is theirs. */
  user: Pick<PlanDb, "rpc">;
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

  const engine = new ModelEngine({
    client: groqClient(key, { fetch: deps.fetch }),
    fallback: deps.fallback,
    ingredients: deps.ingredients,
    cuisines: draft.cuisines,
    consented: (personId) => consented.has(personId),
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
    saveNotes: async (planId, notes) => {
      await deps.admin.insert("plan_ai_notes", notes.map((note) => ({ plan_id: planId, note: note.slice(0, 1000) })));
    },
  };
}
