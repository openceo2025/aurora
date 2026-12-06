import { describe, expect, it, vi } from "vitest";
import { ProviderRejected } from "./errors.ts";
import { createToolProbe } from "./tool-probe.ts";

const price = { input: 1_000_000, output: 2_000_000, cachedInput: 100_000 };
const input = {
  model: "test-model",
  price,
  prompt: "secret-prompt",
  tools: [{ name: "pick", description: "選ぶ", parameters: { type: "object", properties: {} } }],
  maxOutputTokens: 50,
};

function reply(calls: { name: string; arguments?: string }[], content: string | null = null) {
  return Response.json({
    choices: [
      {
        message: { content, tool_calls: calls.map((fn) => ({ type: "function", function: fn })) },
        finish_reason: "tool_calls",
      },
    ],
    usage: { prompt_tokens: 100, completion_tokens: 20, prompt_tokens_details: { cached_tokens: 40 } },
  });
}

describe("比べる道具のツール呼び出し", () => {
  it("利用者の発言だけとツールを送り、呼び出しと定価の原価を読む", async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(reply([{ name: "pick", arguments: '{"a":1}' }]));
    const probe = createToolProbe({ baseUrl: "https://api.deepinfra.com/v1/openai/", apiKey: "test-secret", request });
    const result = await probe.call(input, { idempotencyKey: "one" });

    expect(result).toEqual({
      calls: [{ name: "pick", arguments: { a: 1 } }],
      text: "",
      usage: { inputTokens: 100, outputTokens: 20, cachedTokens: 40, costMicroUsd: 104 },
    });
    const [url, init] = request.mock.calls[0]!;
    expect(String(url)).toBe("https://api.deepinfra.com/v1/openai/chat/completions");
    expect(init?.headers).toMatchObject({ Authorization: "Bearer test-secret", "Idempotency-Key": "one" });
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body).toMatchObject({
      model: "test-model",
      messages: [{ role: "user", content: "secret-prompt" }],
      tool_choice: "auto",
      max_tokens: 50,
      tools: [{ type: "function", function: { name: "pick", description: "選ぶ" } }],
    });
  });

  it("読めない引数は undefined、引数のない呼び出しは空のobject、呼び出しなしは空の一覧", async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(reply([{ name: "pick", arguments: "{broken" }, { name: "pick" }]))
      .mockResolvedValueOnce(reply([], "ツールを使わずに答えます。"));
    const probe = createToolProbe({ baseUrl: "https://example.test/v1", apiKey: "k", request });
    expect((await probe.call(input, { idempotencyKey: "a" })).calls).toEqual([
      { name: "pick", arguments: undefined },
      { name: "pick", arguments: {} },
    ]);
    const plain = await probe.call(input, { idempotencyKey: "b" });
    expect(plain.calls).toEqual([]);
    expect(plain.text).toBe("ツールを使わずに答えます。");
  });

  it("拒否と障害を分け、例外に鍵・接続先・指示を含めない", async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response("secret-prompt test-secret", { status: 500 }))
      .mockResolvedValueOnce(Response.json({ choices: [] }))
      .mockRejectedValueOnce(new Error("https://api.deepinfra.com test-secret"));
    const probe = createToolProbe({ baseUrl: "https://api.deepinfra.com/v1/openai", apiKey: "test-secret", request });
    const errors: unknown[] = [];
    for (let i = 0; i < 5; i++) {
      await probe.call(input, { idempotencyKey: String(i) }).catch((error: unknown) => errors.push(error));
    }
    expect(errors[0]).toBeInstanceOf(ProviderRejected);
    expect((errors[0] as ProviderRejected).retryable).toBe(true);
    expect((errors[1] as ProviderRejected).retryable).toBe(false);
    for (const error of errors.slice(2)) {
      expect(error).not.toBeInstanceOf(ProviderRejected);
      expect(String(error)).not.toMatch(/secret|deepinfra/);
    }
  });

  it("https 以外や鍵のない設定では作らない", () => {
    expect(() => createToolProbe({ baseUrl: "http://api.deepinfra.com/v1/openai", apiKey: "k" })).toThrow();
    expect(() => createToolProbe({ baseUrl: "https://api.deepinfra.com/v1/openai", apiKey: " " })).toThrow();
  });
});
