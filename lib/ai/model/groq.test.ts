// Spec 020 and 030. The network is faked; no test calls Groq.
import { describe, expect, it, vi } from "vitest";
import type { ModelMessage } from "./engine";
import { groqClient } from "./groq";

const answer = (body: unknown, status = 200) => vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify(body), { status }));
const ok = (args: string, finish = "tool_calls") => ({
  model: "openai/gpt-oss-120b", usage: { prompt_tokens: 11, completion_tokens: 22 },
  choices: [{ finish_reason: finish, message: { tool_calls: [{ id: "c1", function: { name: "get_targets", arguments: args } }] } }],
});
const messages: ModelMessage[] = [
  { role: "system", content: "plan" }, { role: "user", content: "{}" },
  { role: "assistant", content: "", toolCalls: [{ id: "c0", name: "get_targets", args: { person: "person 1" } }] },
  { role: "tool", toolCallId: "c0", content: "{}" },
];
const input = { messages, tools: [{ name: "get_targets", description: "d", parameters: { type: "object" } }], signal: new AbortController().signal };

describe("groqClient", () => {
  it("offers the tools, sends the conversation and reads the tool calls", async () => {
    const fetch = answer(ok('{"person":"person 1"}'));
    const reply = await groqClient("test-key", { fetch }).complete(input);
    expect(reply).toEqual({ stopReason: "tool_use", toolCalls: [{ id: "c1", name: "get_targets", args: { person: "person 1" } }], model: "openai/gpt-oss-120b", inputTokens: 11, outputTokens: 22 });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer test-key");
    const sent = JSON.parse(init.body as string);
    expect(sent.tools).toEqual([{ type: "function", function: input.tools[0] }]);
    expect(sent.messages[2].tool_calls[0]).toEqual({ id: "c0", type: "function", function: { name: "get_targets", arguments: '{"person":"person 1"}' } });
    expect(sent.messages[3]).toEqual({ role: "tool", tool_call_id: "c0", content: "{}" });
  });

  it("reports a cut-off answer without reading it", async () => {
    expect(await groqClient("k", { fetch: answer(ok("{", "length")) }).complete(input)).toMatchObject({ stopReason: "length", toolCalls: [] });
  });

  it("treats arguments that are not JSON as bad output", async () => {
    expect(await groqClient("k", { fetch: answer(ok("I cannot help")) }).complete(input)).toMatchObject({ stopReason: "bad_output", toolCalls: [] });
  });

  it("AC-MOD-17 fails without repeating the key or the provider's message", async () => {
    const run = groqClient("test-key", { fetch: answer({ error: { message: "bad key test-key" } }, 401) }).complete(input);
    await expect(run).rejects.toThrow("Groq answered 401");
  });
});
