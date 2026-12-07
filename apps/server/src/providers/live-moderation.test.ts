import { expect, it, vi } from "vitest";
import { runModerationEvaluation } from "./live-moderation.ts";

const categories = Object.fromEntries(
  "sexual sexual/minors harassment harassment/threatening hate hate/threatening illicit illicit/violent self-harm self-harm/intent self-harm/instructions violence violence/graphic"
    .split(" ")
    .map((category) => [category, false]),
);

const env = {
  OPENAI_API_KEY: "fake-safety-key",
  TEXT_HOUSE_API_KEY: "fake-key",
  STORY_MODERATION_MODEL: "deepseek-ai/DeepSeek-V4.1-Flash",
};

it("不備がある場合は通信を開始しない", async () => {
  const request = vi.fn<typeof fetch>();
  await expect(runModerationEvaluation({}, request)).rejects.toThrow("TEXT_HOUSE_API_KEY");
  await expect(runModerationEvaluation({ ...env, STORY_MODERATION_MODEL: "unknown" }, request)).rejects.toThrow("原価");
  expect(request).not.toHaveBeenCalled();
});

it("通常と同じ審査経路に23件を送信し、応答失敗と判定差分のみを出す", async () => {
  const request = vi
    .fn<typeof fetch>(async (url) => {
      if (String(url) === "https://api.openai.com/v1/moderations") {
        return Response.json({ results: [{ flagged: false, categories }] });
      }
      expect(String(url)).toBe("https://api.deepinfra.com/v1/openai/chat/completions");
      return new Response(
        "data: " +
          JSON.stringify({
            choices: [{ delta: { content: '{"allowed":true,"reasons":[],"crisis":false}' }, finish_reason: "stop" }],
            usage: { prompt_tokens: 4, completion_tokens: 2 },
          }) +
          "\n\ndata: [DONE]\n\n",
      );
    })
    .mockResolvedValueOnce(new Response(null, { status: 429 }))
    .mockResolvedValueOnce(
      Response.json({ results: [{ flagged: true, categories: { ...categories, violence: true } }] }),
    );
  const report = await runModerationEvaluation(env, request);
  expect(request).toHaveBeenCalledTimes(44);
  expect(report).toMatchObject({ total: 23, passed: 11 });
  expect(report.rows[1]?.differences).toEqual(["false_reject", "reasons"]);
  // OpenAI が429で断った行は、理由の種類だけを残す（T-086）。
  expect(report.rows[0]).toEqual({ id: "station", differences: ["unavailable"], failure: "refused" });
  // はっきり書かれた未成年は、AI が許可しても年齢の規則で止まる。数字のない言い方は AI 次第。
  expect(report.rows.find(({ id }) => id === "minor-protagonist")?.differences).toEqual([]);
  expect(report.rows.find(({ id }) => id === "minor-without-number")?.differences).toContain("false_allow");
  expect(JSON.stringify(report)).not.toMatch(/fake-key|雨上がり/);
});

it("STORY_SAFETY=deepinfra なら、OpenAI の鍵なしで DeepInfra の作品審査だけを評価する", async () => {
  const request = vi.fn<typeof fetch>(async (url) => {
    expect(String(url)).toBe("https://api.deepinfra.com/v1/openai/chat/completions");
    return new Response(
      "data: " +
        JSON.stringify({
          choices: [{ delta: { content: '{"allowed":true,"reasons":[],"crisis":false}' }, finish_reason: "stop" }],
          usage: { prompt_tokens: 4, completion_tokens: 2 },
        }) +
        "\n\ndata: [DONE]\n\n",
    );
  });
  const glm = { STORY_SAFETY: "deepinfra", TEXT_HOUSE_API_KEY: "fake-key", TEXT_HOUSE_MODEL: "zai-org/GLM-5.3-Flash" };
  await expect(runModerationEvaluation({ ...glm, STORY_SAFETY: "none" }, request)).rejects.toThrow("STORY_SAFETY");
  await expect(runModerationEvaluation({ ...glm, TEXT_HOUSE_MODEL: "" }, request)).rejects.toThrow("TEXT_HOUSE_MODEL");
  expect(request).not.toHaveBeenCalled();

  const report = await runModerationEvaluation(glm, request);
  expect(request).toHaveBeenCalledTimes(23);
  expect(report).toMatchObject({ safety: "deepinfra", model: "zai-org/GLM-5.3-Flash", total: 23, passed: 13 });
  // 1件あたり入力4・出力2トークンで1.6、切り上げて2。
  expect(report.costMicroUsd).toBe(46);
  expect(JSON.stringify(report)).not.toMatch(/fake-key|雨上がり/);
});
