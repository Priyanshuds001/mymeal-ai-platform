// Spec 020. Groq's chat completions, called with plain fetch. Server only: the key comes from GROQ_API_KEY in .env.local and is
// never sent to the apps, logged or put in an error.
import type { ModelClient } from "./engine";

export const GROQ_MODEL = "openai/gpt-oss-120b";
const URL = "https://api.groq.com/openai/v1/chat/completions";

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export function groqClient(apiKey: string, o: { fetch?: Fetch; model?: string } = {}): ModelClient {
  const send: Fetch = o.fetch ?? fetch;
  return {
    async complete({ system, user, schema, signal }) {
      const res = await send(URL, {
        method: "POST",
        signal,
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: o.model ?? GROQ_MODEL,
          messages: [{ role: "system", content: system }, { role: "user", content: user }],
          response_format: { type: "json_schema", json_schema: { name: "meal_plan", strict: true, schema } },
          reasoning_effort: "medium",
          max_completion_tokens: 32000,
        }),
      });
      if (!res.ok) throw new Error(`Groq answered ${res.status}`);
      const body = await res.json();
      const choice = body.choices?.[0];
      const stopReason: string = choice?.finish_reason === "stop" ? "end_turn" : String(choice?.finish_reason ?? "none");
      let output: unknown = null;
      if (stopReason === "end_turn") {
        try {
          output = JSON.parse(choice.message.content);
        } catch {
          // not JSON: the engine treats a missing answer as bad output
        }
      }
      return { stopReason, output, model: String(body.model ?? o.model ?? GROQ_MODEL), inputTokens: body.usage?.prompt_tokens ?? 0, outputTokens: body.usage?.completion_tokens ?? 0 };
    },
  };
}
