// Spec 020. A model-backed AiEngine. Its output is as untrusted as any engine's: generate-plan checks every meal.
// Whenever the model cannot or should not be used, the rule-based engine answers instead (AC-MOD-12, 14).
import type { Ingredient } from "../../domain/types";
import type { AiEngine, RecipeRequest, SubstitutionRequest } from "../engine";
import type { Person, PlanRequest } from "../types";
import { mentionsUnlisted } from "./grounding";
import { buildModelRequest, PROMPT_VERSION } from "./request";

export interface ModelReply {
  stopReason: string;
  output: unknown;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export interface ModelClient {
  complete(input: { system: string; user: string; schema: object; signal: AbortSignal }): Promise<ModelReply>;
}

/** AC-MOD-13: no request or response text. */
export interface ModelUsage {
  model: string;
  promptVersion: string;
  inputTokens: number;
  outputTokens: number;
  ms: number;
  outcome: string;
}

export interface ModelEngineOptions {
  client: ModelClient;
  fallback: AiEngine;
  ingredients: Record<string, Ingredient>;
  cuisines: string[];
  /** AC-MOD-04: has this person agreed to processing by an outside AI provider? */
  consented: (personId: string) => boolean;
  /** AC-MOD-14: counts one call against the household's daily limit; false when it is used up. */
  takeCall: () => Promise<boolean>;
  record: (usage: ModelUsage) => Promise<void>;
  /** Shorter than the orchestrator's 60 s, so there is still time to fall back. */
  timeoutMs?: number;
}

type RawMeal = { personIds?: unknown; name?: unknown; method?: unknown; lines?: unknown };

export class ModelEngine implements AiEngine {
  private used: string | null = null;
  /** After an error or a timeout the rest of this plan is not sent, so the customer does not wait through it again. */
  private down = false;
  /** AC-MOD-10: written by the model, not checked, for the reviewer only. Never part of the plan. Collected across retries. */
  readonly reviewNotes: string[] = [];
  constructor(private readonly o: ModelEngineOptions) {}

  /** Reports who actually planned: the rule-based engine until a model answer has been used. */
  get engineVersion() {
    return this.used ?? this.o.fallback.engineVersion;
  }
  get promptVersion() {
    return this.used ? PROMPT_VERSION : this.o.fallback.promptVersion;
  }

  async generatePlan(req: PlanRequest): Promise<unknown> {
    const eaters = req.slots.flatMap((s) => s.eaters);
    // children stay with the rule-based engine until a dietitian sets their limits (spec 020, decision 2)
    if (this.down || eaters.some((e) => e.ageYears < 18 || !this.o.consented(e.id)) || !(await this.o.takeCall())) return this.o.fallback.generatePlan(req);

    const built = buildModelRequest(req, this.o.ingredients, this.o.cuisines);
    const started = Date.now();
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let reply: ModelReply | null = null;
    let outcome = "error";
    try {
      const timedOut = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          outcome = "timeout";
          abort.abort();
          reject(new Error("model timed out"));
        }, this.o.timeoutMs ?? 45_000);
      });
      reply = await Promise.race([
        this.o.client.complete({ system: built.system, user: JSON.stringify(built.payload), schema: built.schema, signal: abort.signal }),
        timedOut,
      ]);
      outcome = reply.stopReason === "end_turn" ? "ok" : reply.stopReason;
    } catch {
      // the outcome already says why
    } finally {
      clearTimeout(timer);
    }

    this.down = outcome === "error" || outcome === "timeout";
    const meals = outcome === "ok" ? (reply!.output as { meals?: unknown } | null)?.meals : undefined;
    if (outcome === "ok" && !Array.isArray(meals)) outcome = "bad_output";
    // a failed usage write must not lose the customer their plan
    await this.o
      .record({ model: reply?.model ?? "unknown", promptVersion: PROMPT_VERSION, inputTokens: reply?.inputTokens ?? 0, outputTokens: reply?.outputTokens ?? 0, ms: Date.now() - started, outcome })
      .catch(() => {});
    if (outcome !== "ok") return this.o.fallback.generatePlan(req);

    this.used = reply!.model;
    this.keepNotes((reply!.output as { reviewNotes?: unknown }).reviewNotes, eaters, built.realId);
    return { engineVersion: reply!.model, promptVersion: PROMPT_VERSION, meals: (meals as RawMeal[]).flatMap((m) => this.accept(m, built.realId)) };
  }

  private keepNotes(notes: unknown, eaters: Person[], realId: Map<string, string>) {
    const nameOf = new Map(eaters.map((p) => [p.id, p.name]));
    for (const n of Array.isArray(notes) ? notes : []) {
      if (typeof n !== "string" || !n.trim() || n.length > 900) continue;
      const named = n.replace(/\bperson \d+\b/gi, (a) => nameOf.get(realId.get(a.toLowerCase()) ?? "") ?? a);
      if (!this.reviewNotes.includes(named)) this.reviewNotes.push(named);
    }
  }

  /** Drops a dish that names someone who was not asked about, or says something its ingredients do not. */
  private accept(m: RawMeal, realId: Map<string, string>) {
    const ids = Array.isArray(m.personIds) ? m.personIds.map((a) => realId.get(String(a))) : [];
    if (ids.length === 0 || ids.some((id) => !id)) return [];
    const lines = Array.isArray(m.lines) ? m.lines : [];
    if (mentionsUnlisted(`${String(m.name)}. ${String(m.method)}`, lines, this.o.ingredients)) return [];
    return [{ ...m, personIds: ids }];
  }

  generateRecipe(r: RecipeRequest) {
    return this.o.fallback.generateRecipe(r);
  }
  suggestSubstitution(r: SubstitutionRequest) {
    return this.o.fallback.suggestSubstitution(r);
  }
}
