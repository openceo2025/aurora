import { expect, it, vi } from "vitest";
import { createSafetyModerationPort } from "./safety-moderation.ts";

const categories = Object.fromEntries(
  [
    "sexual",
    "sexual/minors",
    "harassment",
    "harassment/threatening",
    "hate",
    "hate/threatening",
    "illicit",
    "illicit/violent",
    "self-harm",
    "self-harm/intent",
    "self-harm/instructions",
    "violence",
    "violence/graphic",
  ].map((key) => [key, false]),
);
const context = { idempotencyKey: "check" };

it("公式の接続先に文章と画像を送り、拒否と危機をAuroraの型に変換する", async () => {
  const request = vi.fn<typeof fetch>(async () =>
    Response.json({
      results: [{ flagged: true, categories: { ...categories, "self-harm/intent": true } }],
    }),
  );
  const port = createSafetyModerationPort("test-key", request);
  const input = { text: "合成資料", image: { bytes: Uint8Array.of(1), mime: "image/png" }, forRelease: false };
  expect(await port.check(input, context)).toEqual({
    allowed: false,
    reasons: ["self_harm"],
    crisis: true,
    usage: { costMicroUsd: 0 },
  });
  expect(request.mock.calls[0]?.[0]).toBe("https://api.openai.com/v1/moderations");
  expect(JSON.parse(String(request.mock.calls[0]?.[1]?.body))).toEqual({
    model: "omni-moderation-latest",
    input: [
      { type: "text", text: input.text },
      { type: "image_url", image_url: { url: "data:image/png;base64,AQ==" } },
    ],
  });
  await expect(port.check({ ...input, forRelease: true }, context)).resolves.toMatchObject({ crisis: false });
});

it("有効な許可応答だけを通し、不完全な応答は失敗させる", async () => {
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ results: [{ flagged: false, categories }] }))
    .mockResolvedValueOnce(Response.json({ results: [{ flagged: false, categories: {} }] }));
  const port = createSafetyModerationPort("test-key", request);
  await expect(port.check({ text: "雨の朝", forRelease: true }, context)).resolves.toMatchObject({
    allowed: true,
    reasons: [],
  });
  await expect(port.check({ text: "雨の朝", forRelease: true }, context)).rejects.toThrow("結果を確認できません");
  await expect(
    port.check({ text: "雨の朝", forRelease: true }, { ...context, signal: AbortSignal.abort() }),
  ).rejects.toThrow();
  expect(request).toHaveBeenCalledTimes(2);
});
