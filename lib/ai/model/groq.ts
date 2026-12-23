// Spec 020. Groq's chat completions, called with plain fetch. Server only: the key comes from GROQ_API_KEY in .env.local and is
// never sent to the apps, logged or put in an error.
import type { ModelClient, ModelMessage, ToolCall } from "./engine";

export const GROQ_MODEL = "openai/gpt-oss-120b";
const URL = "https://api.groq.com/openai/v1/chat/completions";

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

const wire = (m: ModelMessage) =>
  m.role === "tool" ? { role: "tool", tool_call_id: m.toolCallId, content: m.content }
  : m.role === "assistant" ? { role: "assistant", content: m.content, tool_calls: m.toolCalls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: JSON.stringify(c.args) } })) }
  : m;

export function groqClient(apiKey: string, o: { fetch?: Fetch; model?: string } = {}): ModelClient {
  const send: Fetch = o.fetch ?? fetch;
  return {
    async complete({ messages, tools, signal }) {
      const res = await send(URL, {
        method: "POST",
        signal,
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: o.model ?? GROQ_MODEL,
          messages: messages.map(wire),
          tools: tools.map((t) => ({ type: "function", function: t })),
          tool_choice: "auto",
          reasoning_effort: "medium",
          max_completion_tokens: 32000,
        }),
      });
      if (!res.ok) throw new Error(`Groq answered ${res.status}`);
      const body = await res.json();
      const choice = body.choices?.[0];
      const finish = String(choice?.finish_reason ?? "none");
      let toolCalls: ToolCall[] = [];
      let stopReason = finish === "tool_calls" ? "tool_use" : finish === "stop" ? "end_turn" : finish;
      if (stopReason === "tool_use") {
        try {
          toolCalls = (choice.message.tool_calls as { id: string; function: { name: string; arguments: string } }[]).map((c) => ({
            id: c.id, name: c.function.name, args: JSON.parse(c.function.arguments || "{}"),
          }));
        } catch {
          stopReason = "bad_output";
        }
      }
      return { stopReason, toolCalls, model: String(body.model ?? o.model ?? GROQ_MODEL), inputTokens: body.usage?.prompt_tokens ?? 0, outputTokens: body.usage?.completion_tokens ?? 0 };
    },
  };
}
