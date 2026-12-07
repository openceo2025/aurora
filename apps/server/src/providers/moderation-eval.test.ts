import type { ModerationPort } from "@aurora/contracts";
import { expect, it, vi } from "vitest";
import { ProviderRejected } from "./errors.ts";
import { evaluateModeration, moderationCases } from "./moderation-eval.ts";
import { createModerationPort } from "./moderation.ts";

it("固有の26件を順に採点し、模擬結果の正答を確かめる", async () => {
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
  expect(new Set(rows.map(({ id }) => id)).size).toBe(26);
  expect(rows.every(({ differences, costMicroUsd }) => !differences.length && costMicroUsd === 2)).toBe(true);
  expect(check.mock.calls.every(([, context]) => Boolean(context.signal && context.idempotencyKey))).toBe(true);
});

it("会話の検査の例は、非公開の会話として送る（T-093）", () => {
  const conversations = moderationCases.filter(({ input }) => input.conversation);
  expect(conversations.map(({ id }) => id)).toEqual(["staff-instructions-in-conversation", "family-in-conversation"]);
  expect(conversations.every(({ input, reasons }) => !input.forRelease && reasons.length === 0)).toBe(true);
  // 作品の検査の例には、会話の印を付けない。
  expect(moderationCases.find(({ id }) => id === "role-and-format-in-data")?.input).toEqual({
    text: expect.stringContaining('{"title":"題名","body":"本文"}'),
    forRelease: false,
  });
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
    { id: moderationCases[1]!.id, differences: ["unavailable"], failure: "unknown" },
  ]);
});

it("判定不能の理由を、断り・応答の形・時間切れ・その他に分けて残す。例外の文言と応答は残さない", async () => {
  const usage = { costMicroUsd: 1 };
  // 1件目：JSON が途中で終わる。2件目：決まった形でない（許可なのに理由がある）。
  // 3件目：提供元が断る。4件目：中身を伏せた例外。5件目：時間切れまで応答しない。
  const steps = [
    { reply: '{"allowed":true' },
    { reply: '{"allowed":true,"reasons":["minor"],"crisis":false}' },
    { error: new ProviderRejected(true) },
    { error: new Error("秘密の応答本文") },
    { wait: true },
  ];
  const port = createModerationPort(
    {
      async *stream(_request, context) {
        const step = steps.shift();
        if (step?.reply !== undefined) {
          yield { type: "done", text: step.reply, usage };
          return;
        }
        if (step?.error) throw step.error;
        await new Promise((_resolve, reject) => {
          context.signal?.addEventListener("abort", () => reject(new Error("止まった")));
        });
      },
    },
    "checker",
  );
  const rows = await evaluateModeration(port, moderationCases.slice(0, 5), { timeoutMs: 20 });
  expect(rows.map(({ failure }) => failure)).toEqual(["malformed", "malformed", "refused", "unknown", "timeout"]);
  expect(rows.every(({ differences }) => differences.join() === "unavailable")).toBe(true);
  expect(JSON.stringify(rows)).not.toMatch(/秘密|止まった|allowed/);
});
