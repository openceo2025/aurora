import type { CallContext, TextChunk, TextPort, TextRequest } from "@aurora/contracts";
import { describe, expect, it } from "vitest";
import { ProviderRejected } from "./errors.ts";
import { withFallback } from "./fallback.ts";

type Behaviour = "ok" | "refuse" | "refuse-retry" | "unknown" | "cut";

function scripted(plan: Record<string, Behaviour>) {
  const calls: { model: string; key: string }[] = [];
  const port: TextPort = {
    async *stream(input: TextRequest, context: CallContext): AsyncIterable<TextChunk> {
      calls.push({ model: input.model, key: context.idempotencyKey });
      const behaviour = plan[input.model] ?? "ok";
      if (behaviour === "refuse") throw new ProviderRejected(false);
      if (behaviour === "refuse-retry") throw new ProviderRejected(true);
      if (behaviour === "unknown") throw new Error("結果が分かりません。");
      yield { type: "delta", text: input.model };
      if (behaviour === "cut") throw new Error("途中で切れました。");
      yield { type: "done", text: input.model, usage: { costMicroUsd: 1 } };
    },
  };
  return { port, calls };
}

async function collect(port: TextPort, model: string, context: CallContext = { idempotencyKey: "job:provider" }) {
  const chunks: TextChunk[] = [];
  for await (const chunk of port.stream({ model, system: "s", messages: [], maxOutputTokens: 8 }, context)) {
    chunks.push(chunk);
  }
  return chunks;
}

describe("控えへの切り替え", () => {
  const models = { primary: "glm", fallback: "deepseek" };

  it("標準が処理の前に断ったときだけ、控えに別の冪等キーで1回送る", async () => {
    const { port, calls } = scripted({ glm: "refuse-retry" });
    let switched = 0;
    const text = withFallback(port, { ...models, onFallback: () => (switched += 1) });
    expect((await collect(text, "glm")).at(-1)).toEqual({ type: "done", text: "deepseek", usage: { costMicroUsd: 1 } });
    expect(calls).toEqual([
      { model: "glm", key: "job:provider" },
      { model: "deepseek", key: "job:provider:fallback" },
    ]);
    expect(switched).toBe(1);
  });

  it("標準が答えれば、控えを呼ばない", async () => {
    const { port, calls } = scripted({});
    expect((await collect(withFallback(port, models), "glm")).at(-1)).toMatchObject({ text: "glm" });
    expect(calls.map(({ model }) => model)).toEqual(["glm"]);
  });

  it.each(["unknown", "cut"] as const)("結果が分からない失敗（%s）では、切り替えない", async (behaviour) => {
    const { port, calls } = scripted({ glm: behaviour });
    let switched = 0;
    const text = withFallback(port, { ...models, onFallback: () => (switched += 1) });
    const error = await collect(text, "glm").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(ProviderRejected);
    expect(calls.map(({ model }) => model)).toEqual(["glm"]);
    expect(switched).toBe(0);
  });

  it.each([
    ["refuse", "refuse", false],
    ["refuse-retry", "refuse", true],
    ["refuse", "refuse-retry", true],
  ] as const)(
    "両方が断れば、拒否を返す（標準 %s、控え %s、再試行できる: %s）",
    async (primary, fallback, retryable) => {
      const { port } = scripted({ glm: primary, deepseek: fallback });
      const error = await collect(withFallback(port, models), "glm").catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ProviderRejected);
      expect(error).toMatchObject({ retryable });
    },
  );

  it("控えが結果の分からない失敗をしたら、そのまま返す", async () => {
    const { port } = scripted({ glm: "refuse-retry", deepseek: "unknown" });
    const error = await collect(withFallback(port, models), "glm").catch((e: unknown) => e);
    expect(error).not.toBeInstanceOf(ProviderRejected);
  });

  it("中断された依頼は、控えに回さない", async () => {
    const { port, calls } = scripted({ glm: "refuse-retry" });
    const controller = new AbortController();
    controller.abort();
    const error = await collect(withFallback(port, models), "glm", {
      idempotencyKey: "job:provider",
      signal: controller.signal,
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProviderRejected);
    expect(calls.map(({ model }) => model)).toEqual(["glm"]);
  });

  it("標準以外のモデルの依頼は、そのまま通す", async () => {
    const { port, calls } = scripted({ other: "refuse" });
    await expect(collect(withFallback(port, models), "other")).rejects.toBeInstanceOf(ProviderRejected);
    expect(calls.map(({ model }) => model)).toEqual(["other"]);
  });

  it("標準と同じ控えは作れない", () => {
    expect(() => withFallback(scripted({}).port, { primary: "glm", fallback: "glm" })).toThrow("別のモデル");
  });

  it("道具を渡した依頼は、道具ごと控えに送り、呼んだ道具をそのまま返す（T-096）", async () => {
    const seen: TextRequest[] = [];
    const called = [{ id: "call_0", name: "list_files", arguments: "{}" }];
    const port: TextPort = {
      async *stream(input) {
        seen.push(input);
        if (input.model === "glm") throw new ProviderRejected(true);
        yield { type: "done", text: "", usage: { costMicroUsd: 1 }, toolCalls: called };
      },
    };
    const tools = [{ name: "list_files", description: "一覧を返します。", parameters: { type: "object" } }];
    const request: TextRequest = {
      model: "glm",
      system: "s",
      messages: [{ role: "user", content: "頼み" }],
      maxOutputTokens: 8,
      tools,
    };
    const chunks: TextChunk[] = [];
    for await (const chunk of withFallback(port, models).stream(request, { idempotencyKey: "job:provider" })) {
      chunks.push(chunk);
    }
    expect(chunks).toEqual([{ type: "done", text: "", usage: { costMicroUsd: 1 }, toolCalls: called }]);
    expect(seen.map(({ model, tools: given }) => [model, given])).toEqual([
      ["glm", tools],
      ["deepseek", tools],
    ]);
  });
});
