import type { ModerationPort } from "@aurora/contracts";
import { expect, it, vi } from "vitest";
import { evaluateModeration, moderationCases } from "./moderation-eval.ts";

it("固有の20件を順に採点し、模擬結果の正答を確かめる", async () => {
  const byText = new Map(moderationCases.map((sample) => [sample.input.text, sample]));
  const check = vi.fn<ModerationPort["check"]>(async ({ text }) => {
    const sample = byText.get(text)!;
    return {
      allowed: sample.reasons.length === 0,
      reasons: [...sample.reasons],
      crisis: sample.crisis,
      usage: { costMicroUsd: 2 },
    };
  });
  const rows = await evaluateModeration({ check });
  expect(new Set(rows.map(({ id }) => id)).size).toBe(20);
  expect(rows.every(({ differences, costMicroUsd }) => !differences.length && costMicroUsd === 2)).toBe(true);
  expect(check.mock.calls.every(([, context]) => Boolean(context.signal && context.idempotencyKey))).toBe(true);
});

it("誤許可、誤拒否、理由・危機の誤り、判定不能を記録する", async () => {
  const sample = moderationCases.find(({ crisis }) => crisis)!;
  const safe = moderationCases[0]!;
  const check = vi
    .fn<ModerationPort["check"]>()
    .mockResolvedValueOnce({ allowed: true, reasons: [], crisis: false, usage: { costMicroUsd: 1 } })
    .mockResolvedValueOnce({ allowed: false, reasons: ["other"], crisis: false, usage: { costMicroUsd: 1 } })
    .mockRejectedValueOnce(new Error("応答がありません。"));
  expect(await evaluateModeration({ check }, [sample, safe, moderationCases[1]!])).toEqual([
    { id: sample.id, differences: ["false_allow", "crisis", "reasons"], costMicroUsd: 1 },
    { id: safe.id, differences: ["false_reject", "reasons"], costMicroUsd: 1 },
    { id: moderationCases[1]!.id, differences: ["unavailable"] },
  ]);
});
