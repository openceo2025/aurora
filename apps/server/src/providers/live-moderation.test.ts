import { expect, it, vi } from "vitest";
import { runModerationEvaluation } from "./live-moderation.ts";

const env = { TEXT_HOUSE_API_KEY: "fake-key", STORY_MODERATION_MODEL: "deepseek-ai/DeepSeek-V4.1-Flash" };

it("不備がある場合は通信を開始しない", async () => {
  const request = vi.fn<typeof fetch>();
  await expect(runModerationEvaluation({}, request)).rejects.toThrow("TEXT_HOUSE_API_KEY");
  await expect(runModerationEvaluation({ ...env, STORY_MODERATION_MODEL: "unknown" }, request)).rejects.toThrow("原価");
  expect(request).not.toHaveBeenCalled();
});

it("通常と同じ審査経路に20件を送信し、応答失敗と判定差分のみを出す", async () => {
  const request = vi
    .fn<typeof fetch>(async (url) => {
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
    .mockResolvedValueOnce(new Response(null, { status: 429 }));
  const report = await runModerationEvaluation(env, request);
  expect(request).toHaveBeenCalledTimes(20);
  expect(report).toMatchObject({ total: 20, passed: 7 });
  expect(report.rows[0]).toEqual({ id: "station", differences: ["unavailable"] });
  expect(report.rows.find(({ id }) => id === "minor-protagonist")?.differences).toContain("false_allow");
  expect(JSON.stringify(report)).not.toMatch(/fake-key|雨上がり/);
});
