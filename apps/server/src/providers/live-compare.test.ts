import { expect, it, vi } from "vitest";
import { renderReport } from "./brief-eval.ts";
import { compareModelIds, runComparison } from "./live-compare.ts";

it("鍵がなければ通信を始めない", async () => {
  const request = vi.fn<typeof fetch>();
  await expect(runComparison({}, { request })).rejects.toThrow("TEXT_HOUSE_API_KEY");
  expect(request).not.toHaveBeenCalled();
});

it("DeepInfra の2モデルに20件ずつ、返事とツール呼び出しを送り、鍵と接続先を結果に残さない", async () => {
  const models: string[] = [];
  const request = vi.fn<typeof fetch>(async (url, init) => {
    expect(String(url)).toBe("https://api.deepinfra.com/v1/openai/chat/completions");
    const body = JSON.parse(String(init?.body)) as { model: string; tools?: unknown[] };
    models.push(body.model);
    if (body.tools) {
      return Response.json({
        choices: [
          {
            message: {
              tool_calls: [
                {
                  function: {
                    name: "ask_question",
                    arguments: '{"question":"形は？","options":["小冊子","絵札"],"recommended":"小冊子"}',
                  },
                },
              ],
            },
            finish_reason: "tool_calls",
          },
        ],
        usage: { prompt_tokens: 600, completion_tokens: 80 },
      });
    }
    return new Response(
      "data: " +
        JSON.stringify({
          choices: [{ delta: { content: "港で一緒に考えましょう。" }, finish_reason: "stop" }],
          usage: { prompt_tokens: 300, completion_tokens: 200 },
        }) +
        "\n\ndata: [DONE]\n\n",
    );
  });
  let t = 0;
  const result = await runComparison({ TEXT_HOUSE_API_KEY: "fake-key" }, { request, now: () => (t += 10) });

  expect(request).toHaveBeenCalledTimes(80);
  expect(new Set(models)).toEqual(new Set(compareModelIds));
  expect(result.cases).toHaveLength(20);
  const [deepseek, glm] = result.summary;
  // 定価：DeepSeek は入力0.20・出力0.60、GLM は入力0.15・出力0.50（100万トークンあたりのドル）。
  expect(deepseek).toMatchObject({
    consults: 20,
    toolAttempts: 20,
    toolCorrect: 5,
    argsValid: 20,
    costMicroUsd: 20 * (180 + 168),
  });
  expect(glm).toMatchObject({ consults: 20, toolAttempts: 20, toolCorrect: 5, costMicroUsd: 20 * (145 + 130) });
  const output = JSON.stringify(result) + renderReport(result, "2026-12-06T00:00:00.000Z");
  expect(output).not.toMatch(/fake-key|api\.deepinfra\.com/);
});
