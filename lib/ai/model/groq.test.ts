// Spec 020. The network is faked; no test calls Groq.
import { describe, expect, it, vi } from "vitest";
import { groqClient } from "./groq";

const answer = (body: unknown, status = 200) => vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify(body), { status }));
const ok = (content: string, finish = "stop") =>
  ({ model: "openai/gpt-oss-120b", choices: [{ finish_reason: finish, message: { content } }], usage: { prompt_tokens: 11, completion_tokens: 22 } });
const input = { system: "plan", user: "{}", schema: { type: "object" }, signal: new AbortController().signal };

describe("groqClient", () => {
  it("asks for strict JSON and maps the reply", async () => {
    const fetch = answer(ok('{"meals":[]}'));
    const reply = await groqClient("test-key", { fetch }).complete(input);
    expect(reply).toEqual({ stopReason: "end_turn", output: { meals: [] }, model: "openai/gpt-oss-120b", inputTokens: 11, outputTokens: 22 });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer test-key");
    const sent = JSON.parse(init.body as string);
    expect(sent.response_format).toEqual({ type: "json_schema", json_schema: { name: "meal_plan", strict: true, schema: { type: "object" } } });
    expect(sent.messages.map((m: { role: string }) => m.role)).toEqual(["system", "user"]);
  });

  it("reports a cut-off answer without reading it", async () => {
    const reply = await groqClient("k", { fetch: answer(ok('{"meals":[', "length")) }).complete(input);
    expect(reply).toMatchObject({ stopReason: "length", output: null });
  });

  it("returns no output for text that is not JSON", async () => {
    expect((await groqClient("k", { fetch: answer(ok("I cannot help")) }).complete(input)).output).toBeNull();
  });

  it("AC-MOD-17 fails without repeating the key or the provider's message", async () => {
    const run = groqClient("test-key", { fetch: answer({ error: { message: "bad key test-key" } }, 401) }).complete(input);
    await expect(run).rejects.toThrow("Groq answered 401");
  });
});
