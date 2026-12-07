import type { TextChunk } from "@aurora/contracts";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { ProviderRejected, ProviderUnknown } from "./errors.ts";
import { loadPrices, priceTokenUsage, textPrice } from "./prices.ts";
import { createDiskStorage } from "./storage.ts";
import { createCompatibleTextPort } from "./text.ts";

async function collectChunks(stream: AsyncIterable<TextChunk>): Promise<TextChunk[]> {
  const chunks: TextChunk[] = [];
  for await (const chunk of stream) chunks.push(chunk);
  return chunks;
}

describe("文章の接続口", () => {
  const price = { input: 1_000_000, output: 2_000_000, cachedInput: 200_000 };
  const input = { model: "test-model", system: "secret-prompt", messages: [], maxOutputTokens: 4, json: true };

  it("分割されたSSEから差分・使用量を読み、固定した事業者へ送る", async () => {
    const encoder = new TextEncoder();
    const request = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        new ReadableStream({
          start(stream) {
            stream.enqueue(
              encoder.encode("data: " + JSON.stringify({ choices: [{ delta: { content: '{"x":' } }] }) + "\r\n\r"),
            );
            stream.enqueue(
              encoder.encode(
                '\ndata: {"choices":[{"delta":{"content":"1}"},"finish_reason":"stop"}]}\n\n' +
                  'data: {"usage":{"prompt_tokens":10,"completion_tokens":3,"prompt_tokens_details":{"cached_tokens":5}}}\n\n' +
                  "data: [DONE]\n\n",
              ),
            );
            stream.close();
          },
        }),
      ),
    );
    const port = createCompatibleTextPort({
      baseUrl: "https://openrouter.ai/api/v1",
      apiKey: "test-secret",
      request,
      openRouter: true,
      routes: [{ model: input.model, provider: "fixed", price }],
    });
    const events = await collectChunks(port.stream(input, { idempotencyKey: "one" }));
    expect(events).toEqual([
      { type: "delta", text: '{"x":' },
      { type: "delta", text: "1}" },
      { type: "done", text: '{"x":1}', usage: { inputTokens: 10, outputTokens: 3, cachedTokens: 5, costMicroUsd: 12 } },
    ]);
    const [url, init] = request.mock.calls[0] ?? [];
    expect(String(url)).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(init?.redirect).toBe("error");
    expect(JSON.parse(String(init?.body))).toMatchObject({
      provider: { only: ["fixed"], allow_fallbacks: false, data_collection: "deny", zdr: true },
      response_format: { type: "json_object" },
    });
  });

  it("途中で切れた応答と提供元本文を、完了結果にもエラーにも流さない", async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('data: {"error":{"message":"secret-content"}}\n\n'));
    const port = createCompatibleTextPort({
      baseUrl: "https://api.example.test/v1",
      apiKey: "secret-api-key",
      request,
      routes: [{ model: input.model, price }],
    });
    await expect(collectChunks(port.stream(input, { idempotencyKey: "one" }))).rejects.toThrow(
      /^文章の生成結果を確かめられませんでした。$/,
    );
  });

  it.each([
    [429, true],
    [503, true],
    [404, false],
  ])("処理の前に断った応答（%i）を、拒否として返す（再試行できる: %s）", async (status, retryable) => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response("secret-content", { status }));
    const port = createCompatibleTextPort({
      baseUrl: "https://api.example.test/v1",
      apiKey: "secret-api-key",
      request,
      routes: [{ model: input.model, price }],
    });
    const error = await collectChunks(port.stream(input, { idempotencyKey: "one" })).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProviderRejected);
    expect(error).toMatchObject({ retryable });
  });

  it.each([500, 502, 504])("結果が分からない応答（%i）は、拒否にしない", async (status) => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response("secret-content", { status }));
    const port = createCompatibleTextPort({
      baseUrl: "https://api.example.test/v1",
      apiKey: "secret-api-key",
      request,
      routes: [{ model: input.model, price }],
    });
    const error = await collectChunks(port.stream(input, { idempotencyKey: "one" })).catch((e: unknown) => e);
    expect(error).not.toBeInstanceOf(ProviderRejected);
    expect(String(error)).not.toMatch(/secret|example\.test/);
  });

  const packet = (value: object) => "data: " + JSON.stringify(value) + "\n\n";
  const usage = { usage: { prompt_tokens: 1, completion_tokens: 1 } };
  it.each([
    ["http_500", () => new Response("secret-content", { status: 500 })],
    ["error_packet", () => new Response(packet({ error: { message: "secret-content" } }))],
    ["bad_packet", () => new Response("data: secret-content\n\n")],
    [
      "finish_content_filter",
      () => new Response(packet({ choices: [{ delta: { content: "secret" }, finish_reason: "content_filter" }] })),
    ],
    ["no_done", () => new Response(packet({ choices: [{ delta: { content: "secret" } }] }) + packet(usage))],
    ["no_usage", () => new Response(packet({ choices: [{ delta: { content: "secret" } }] }) + "data: [DONE]\n\n")],
    [
      "no_text",
      () => new Response(packet({ choices: [{ delta: { content: "" } }] }) + packet(usage) + "data: [DONE]\n\n"),
    ],
  ])("結果が分からない失敗に、中身を含まない理由（%s）を付ける", async (reason, reply) => {
    const request = vi.fn<typeof fetch>().mockImplementation(async () => reply());
    const port = createCompatibleTextPort({
      baseUrl: "https://api.example.test/v1",
      apiKey: "secret-api-key",
      request,
      routes: [{ model: input.model, price }],
    });
    const error = await collectChunks(port.stream(input, { idempotencyKey: "one" })).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProviderUnknown);
    expect(error).toMatchObject({ reason, message: "文章の生成結果を確かめられませんでした。" });
    expect(JSON.stringify({ reason: (error as ProviderUnknown).reason, message: String(error) })).not.toMatch(
      /secret|example\.test/,
    );
  });

  it("接続できない失敗は network、時間切れや中止は aborted", async () => {
    const options = { baseUrl: "https://api.example.test/v1", apiKey: "secret-api-key" };
    const routes = [{ model: input.model, price }];
    const offline = createCompatibleTextPort({
      ...options,
      routes,
      request: vi.fn<typeof fetch>().mockRejectedValue(new TypeError("fetch failed: secret-host")),
    });
    await expect(collectChunks(offline.stream(input, { idempotencyKey: "one" }))).rejects.toMatchObject({
      reason: "network",
    });
    const controller = new AbortController();
    const stopped = createCompatibleTextPort({
      ...options,
      routes,
      request: vi.fn<typeof fetch>().mockImplementation(async () => {
        controller.abort();
        throw new DOMException("The operation was aborted.", "AbortError");
      }),
    });
    await expect(
      collectChunks(stopped.stream(input, { idempotencyKey: "one", signal: controller.signal })),
    ).rejects.toMatchObject({ reason: "aborted" });
  });

  it("単価の丸めで小さい料金を失わず、参考価格を呼び出し用の単価に使わない", async () => {
    const book = await loadPrices();
    const house = textPrice(book, "deepinfra", "deepseek-ai/DeepSeek-V4.1-Flash");
    expect(priceTokenUsage(house, 1, 0).costMicroUsd).toBe(1);
    expect(() => textPrice(book, "openrouter", "openai/gpt-6.1-sol")).toThrow();
  });
});

describe("ディスクへの保存", () => {
  it("同じキーの同一内容を再保存でき、別内容と道筋を拒む", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "aurora-storage-"));
    try {
      const storage = createDiskStorage(root);
      const id = "aaaaaaaa-0000-4000-8000-000000000001";
      const bytes = Buffer.from("生成物");
      const [one, two] = await Promise.all([
        storage.put(id, bytes, "text/plain"),
        storage.put(id, bytes, "text/plain"),
      ]);
      expect(one).toEqual(two);
      expect(one.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(await storage.get(id)).toEqual(bytes);
      await expect(storage.put(id, Buffer.from("別"), "text/plain")).rejects.toThrow();
      await expect(storage.get("../outside")).rejects.toThrow();
      await storage.delete(id);
      expect(await storage.get(id)).toBeUndefined();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
