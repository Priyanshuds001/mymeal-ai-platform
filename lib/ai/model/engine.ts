// Spec 020 and 030. A model-backed AiEngine that works as the dietitian: it calls tools, may ask a fixed question, and hands in a
// plan. Its output is as untrusted as any engine's: generate-plan checks every meal. Whenever the model cannot or should not be
// used, the rule-based engine answers instead (AC-MOD-12, 14).
import type { Ingredient } from "../../domain/types";
import type { AiEngine, RecipeRequest, SubstitutionRequest } from "../engine";
import { questionById, UNSURE } from "../questions";
import type { Person, PlanRequest } from "../types";
import { mentionsUnlisted } from "./grounding";
import { buildModelRequest, PROMPT_VERSION } from "./request";
import { runTool, toolDefinitions, type ToolContext } from "./tools";

export interface ToolCall {
  id: string;
  name: string;
  args: unknown;
}

export type ModelMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string; toolCalls: ToolCall[] }
  | { role: "tool"; toolCallId: string; content: string };

export interface ModelReply {
  /** "tool_use" when `toolCalls` are to be run; anything else ends the attempt. */
  stopReason: string;
  toolCalls: ToolCall[];
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export interface ModelClient {
  complete(input: { messages: ModelMessage[]; tools: { name: string; description: string; parameters: object }[]; signal: AbortSignal }): Promise<ModelReply>;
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

export interface Ask {
  personId: string;
  questionId: string;
}

export interface ModelEngineOptions {
  client: ModelClient;
  fallback: AiEngine;
  ingredients: Record<string, Ingredient>;
  cuisines: string[];
  /** AC-MOD-04: has this person agreed to processing by an outside AI provider? */
  consented: (personId: string) => boolean;
  /** AC-MOD-14, AC-DIE-11: counts one call against the daily limits; false when they are used up. */
  takeCall: () => Promise<boolean>;
  record: (usage: ModelUsage) => Promise<void>;
  /** By real person id: the diet questions already answered. */
  answers?: Record<string, Record<string, string>>;
  /** False when this plan is not one the model makes at all, whoever a later retry is about. */
  planWithModel?: boolean;
  /** One call. */
  timeoutMs?: number;
  /** AC-DIE-11: all calls for one plan together. */
  budgetMs?: number;
  maxRounds?: number;
}

type RawMeal = { personIds?: unknown; name?: unknown; method?: unknown; lines?: unknown };
type Submitted = { meals?: unknown; reviewNotes?: unknown };

export class ModelEngine implements AiEngine {
  private used: string | null = null;
  /** After an error or a timeout the rest of this plan is not sent, so the customer does not wait through it again. */
  private down = false;
  private rounds = 0;
  private deadline: number | null = null;
  /** AC-MOD-10: written by the model, not checked, for the reviewer only. Never part of the plan. Collected across retries. */
  readonly reviewNotes: string[] = [];
  /** AC-DIE-04: questions the model needs answered. While there are any, no plan is made. */
  readonly asked: Ask[] = [];
  constructor(private readonly o: ModelEngineOptions) {}

  /** Reports who actually planned: the rule-based engine until a model answer has been used. */
  get engineVersion() {
    return this.used ?? this.o.fallback.engineVersion;
  }
  get promptVersion() {
    return this.used ? PROMPT_VERSION : this.o.fallback.promptVersion;
  }

  async generatePlan(req: PlanRequest): Promise<unknown> {
    if (this.asked.length) return { engineVersion: this.engineVersion, promptVersion: this.promptVersion, meals: [] };
    const eaters = req.slots.flatMap((s) => s.eaters);
    // before any way out: the reviewer sees the answers whoever ends up planning (AC-DIE-08)
    this.noteAnswers(eaters);
    // children stay with the rule-based engine until a dietitian sets their limits (spec 020, decision 2)
    if (this.o.planWithModel === false || this.down || eaters.some((e) => e.ageYears < 18 || !this.o.consented(e.id))) return this.o.fallback.generatePlan(req);

    const built = buildModelRequest(req, this.o.cuisines, this.o.answers ?? {});
    const ctx: ToolContext = {
      people: new Map([...built.realId].map(([alias, id]) => [alias, { ...eaters.find((e) => e.id === id)!, fastingToday: undefined }])),
      ingredients: this.o.ingredients,
      answers: new Map([...built.realId].map(([alias, id]) => [alias, this.o.answers?.[id] ?? {}])),
    };
    const messages: ModelMessage[] = [{ role: "system", content: built.system }, { role: "user", content: JSON.stringify(built.payload) }];
    const tools = toolDefinitions(Object.keys(this.o.ingredients));
    this.deadline ??= Date.now() + (this.o.budgetMs ?? 50_000);

    for (;;) {
      const left = this.deadline - Date.now();
      if (this.rounds >= (this.o.maxRounds ?? 8) || left <= 0 || !(await this.o.takeCall())) return this.o.fallback.generatePlan(req);
      this.rounds++;
      const { reply, outcome } = await this.call(messages, tools, Math.min(this.o.timeoutMs ?? 45_000, left));
      if (!reply || reply.stopReason !== "tool_use" || reply.toolCalls.length === 0) {
        this.down = outcome === "error" || outcome === "timeout";
        return this.o.fallback.generatePlan(req);
      }

      messages.push({ role: "assistant", content: "", toolCalls: reply.toolCalls });
      for (const call of reply.toolCalls) {
        if (call.name === "submit_plan") {
          const out = (call.args ?? {}) as Submitted;
          if (!Array.isArray(out.meals)) return this.o.fallback.generatePlan(req);
          let meals: unknown[];
          try {
            meals = (out.meals as RawMeal[]).flatMap((m) => this.accept(m, built.realId));
          } catch {
            // a reply of the wrong shape, such as an empty entry: the customer still gets a plan (AC-MOD-12)
            return this.o.fallback.generatePlan(req);
          }
          this.used = reply.model;
          this.keepNotes(out.reviewNotes, eaters, built.realId);
          return { engineVersion: reply.model, promptVersion: PROMPT_VERSION, meals };
        }
        const result = call.name === "ask_customer" ? this.ask(ctx, call.args, built.realId) : runTool(ctx, call.name, call.args);
        messages.push({ role: "tool", toolCallId: call.id, content: JSON.stringify(result) });
      }
      if (this.asked.length) return { engineVersion: reply.model, promptVersion: PROMPT_VERSION, meals: [] };
    }
  }

  /** An answered question is returned at once; an unanswered one stops the plan until the customer answers. */
  private ask(ctx: ToolContext, raw: unknown, realId: Map<string, string>) {
    const { person, questionId } = (raw ?? {}) as { person?: unknown; questionId?: unknown };
    const alias = String(person);
    const personId = realId.get(alias);
    const q = questionById(String(questionId));
    if (!personId || !q || !q.applies(ctx.people.get(alias)!)) return { error: "that question does not apply" };
    const answer = ctx.answers.get(alias)?.[q.id];
    if (answer) return { answer: answer === UNSURE ? "not known" : answer };
    if (!this.asked.some((a) => a.personId === personId && a.questionId === q.id)) this.asked.push({ personId, questionId: q.id });
    return { asked: true };
  }

  private async call(messages: ModelMessage[], tools: ReturnType<typeof toolDefinitions>, ms: number) {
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
        }, ms);
      });
      reply = await Promise.race([this.o.client.complete({ messages: [...messages], tools, signal: abort.signal }), timedOut]);
      outcome = reply.stopReason === "tool_use" ? "ok" : reply.stopReason;
    } catch {
      // the outcome already says why
    } finally {
      clearTimeout(timer);
    }
    // a failed usage write must not lose the customer their plan
    await this.o
      .record({ model: reply?.model ?? "unknown", promptVersion: PROMPT_VERSION, inputTokens: reply?.inputTokens ?? 0, outputTokens: reply?.outputTokens ?? 0, ms: Date.now() - started, outcome })
      .catch(() => {});
    return { reply, outcome };
  }

  private note(text: string) {
    if (!this.reviewNotes.includes(text)) this.reviewNotes.push(text);
  }

  /** The reviewer sees every medical answer, "I don't know" included (AC-DIE-08). */
  private noteAnswers(eaters: Person[]) {
    for (const p of new Map(eaters.map((e) => [e.id, e])).values())
      for (const [id, answer] of Object.entries(this.o.answers?.[p.id] ?? {})) {
        const q = questionById(id);
        if (q?.required) this.note(`${p.name}. ${q.text} ${q.choices.find((c) => c.value === answer)?.label ?? answer}`);
      }
  }

  private keepNotes(notes: unknown, eaters: Person[], realId: Map<string, string>) {
    const nameOf = new Map(eaters.map((p) => [p.id, p.name]));
    for (const n of Array.isArray(notes) ? notes : []) {
      if (typeof n !== "string" || !n.trim() || n.length > 900) continue;
      this.note(n.replace(/\bperson \d+\b/gi, (a) => nameOf.get(realId.get(a.toLowerCase()) ?? "") ?? a));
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
