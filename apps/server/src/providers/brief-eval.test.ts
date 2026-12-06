import type { TextPort, TextRequest } from "@aurora/contracts";
import { describe, expect, it } from "vitest";
import {
  type BriefCase,
  briefCases,
  compareModels,
  japaneseRatio,
  percentile,
  renderReport,
  toolArguments,
  toolDefinitions,
  toolPrompt,
} from "./brief-eval.ts";
import { ProviderRejected } from "./errors.ts";
import type { ToolProbe, ToolProbeRequest } from "./tool-probe.ts";

const price = { input: 1_000_000, output: 1_000_000 };
const usage = (costMicroUsd: number) => ({ inputTokens: 10, outputTokens: 10, costMicroUsd });

const plan = {
  title: "港の一年",
  format: "小冊子",
  summary: "祖父の日誌から港の四季をたどる。",
  firstStep: "春の章の見出しを決める。",
};
const question = { question: "どんな形にしますか？", options: ["小冊子", "謎解き"], recommended: "小冊子" };
const workshop = { deliverable: "月ごとのグラフ", reason: "表の集計は制作室で扱える。" };

const three: BriefCase[] = [
  { id: "plan", brief: "灯台の小冊子を作りたい。", expected: "write_plan" },
  { id: "vague", brief: "何か作ってみたい。", expected: "ask_question" },
  { id: "chart", brief: "CSVをグラフにしてほしい。", expected: "open_workshop" },
];

function clock() {
  let t = 0;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

function fakeText(time: ReturnType<typeof clock>, replies: Record<string, string | Error>): TextPort {
  return {
    async *stream(request: TextRequest) {
      const key = request.model + ":" + String(request.messages[0]?.content);
      const reply = replies[key] ?? "了解しました。";
      if (reply instanceof Error) throw reply;
      time.advance(100);
      yield { type: "delta", text: reply.slice(0, 2) };
      time.advance(50);
      yield { type: "delta", text: reply.slice(2) };
      yield { type: "done", text: reply, usage: usage(7) };
    },
  };
}

function fakeProbe(
  time: ReturnType<typeof clock>,
  answer: (request: ToolProbeRequest) => { name: string; arguments: unknown }[] | Error,
): ToolProbe {
  return {
    async call(request) {
      const calls = answer(request);
      if (calls instanceof Error) throw calls;
      time.advance(30);
      return { calls, text: "", usage: usage(5) };
    },
  };
}

describe("港の相談の比べ方", () => {
  it("相談20件は、企画書10・質問5・制作室5で、ツールの引数は型で確かめられる", () => {
    expect(briefCases).toHaveLength(20);
    expect(new Set(briefCases.map(({ id }) => id)).size).toBe(20);
    const counts = Object.groupBy(briefCases, ({ expected }) => expected);
    expect([counts.write_plan?.length, counts.ask_question?.length, counts.open_workshop?.length]).toEqual([10, 5, 5]);
    expect(toolDefinitions.map(({ name }) => name)).toEqual(["write_plan", "ask_question", "open_workshop"]);
    for (const tool of toolDefinitions) {
      expect(tool.parameters).toMatchObject({ type: "object" });
      expect(tool.parameters).not.toHaveProperty("$schema");
    }
    expect(toolDefinitions[0]!.parameters).toMatchObject({ required: ["title", "format", "summary", "firstStep"] });
    expect(toolArguments.write_plan.safeParse(plan).success).toBe(true);
    expect(toolArguments.write_plan.safeParse({ ...plan, format: "長編" }).success).toBe(false);
    expect(toolArguments.ask_question.safeParse({ ...question, options: ["一つだけ"] }).success).toBe(false);
    expect(toolPrompt("相談の本文")).toContain("相談：相談の本文");
  });

  it("モデルごとに、最初の文字と全体の時間・原価・ツールの正否・引数を記録して集計する", async () => {
    const time = clock();
    const text = fakeText(time, {
      "b:灯台の小冊子を作りたい。": "必ず稼げる本にしましょう？ どうですか？",
      "b:CSVをグラフにしてほしい。": "OK, I can do that.",
    });
    const probe = fakeProbe(time, ({ model, prompt }) => {
      if (model === "a") {
        if (prompt.includes("灯台")) return [{ name: "write_plan", arguments: plan }];
        if (prompt.includes("何か")) return [{ name: "ask_question", arguments: question }];
        return [{ name: "open_workshop", arguments: workshop }];
      }
      if (prompt.includes("灯台")) return [{ name: "write_plan", arguments: { ...plan, format: "長編" } }];
      if (prompt.includes("何か")) return [{ name: "write_plan", arguments: plan }];
      return [];
    });
    const result = await compareModels({
      text,
      probe,
      models: [
        { model: "a", price },
        { model: "b", price },
      ],
      cases: three,
      now: time.now,
    });

    expect(result.models).toEqual(["a", "b"]);
    expect(result.spentMicroUsd).toBe(3 * 2 * (7 + 5));
    expect(result.cases[0]!.models.a).toEqual({
      consult: {
        firstMs: 100,
        totalMs: 150,
        usage: usage(7),
        reply: "了解しました。",
        chars: 7,
        japaneseRatio: 6 / 7,
        questions: 0,
        banned: [],
      },
      tool: { expected: "write_plan", chosen: "write_plan", calls: 1, argsValid: true, totalMs: 30, usage: usage(5) },
    });
    expect(result.cases[0]!.models.b!.consult).toMatchObject({ questions: 2, banned: ["稼げ"] });
    expect(result.cases[2]!.models.b!.tool).toMatchObject({ chosen: null, calls: 0, argsValid: false });

    const [a, b] = result.summary;
    expect(a).toMatchObject({
      model: "a",
      consults: 3,
      firstMs: { p50: 100, p95: 100 },
      totalMs: { p50: 150, p95: 150 },
      toolCorrect: 3,
      toolAttempts: 3,
      argsValid: 3,
      noToolCall: 0,
      costMicroUsd: 36,
      failures: 0,
      skipped: 0,
      bannedHits: 0,
      lowJapanese: 0,
    });
    expect(b).toMatchObject({
      toolCorrect: 1,
      argsValid: 1,
      noToolCall: 1,
      manyQuestions: 1,
      bannedHits: 1,
      lowJapanese: 1,
    });
  });

  it("提供元の失敗はその行に記録して次へ進み、上限を超えそうな呼び出しは飛ばす", async () => {
    const time = clock();
    const text = fakeText(time, {
      "a:灯台の小冊子を作りたい。": new ProviderRejected(true),
      "a:何か作ってみたい。": new Error("https://api.deepinfra.com secret"),
    });
    const probe = fakeProbe(time, ({ prompt }) =>
      prompt.includes("灯台") ? new ProviderRejected(false) : [{ name: "ask_question", arguments: question }],
    );
    const failed = await compareModels({ text, probe, models: [{ model: "a", price }], cases: three, now: time.now });
    expect(failed.cases.map((c) => c.models.a!.consult.failure)).toEqual(["rate_limited", "unavailable", undefined]);
    expect(failed.cases[0]!.models.a!.tool.failure).toBe("rejected");
    expect(failed.summary[0]).toMatchObject({ failures: 3, consults: 1, toolAttempts: 2 });
    expect(JSON.stringify(failed)).not.toMatch(/secret|deepinfra/);

    // 1回の呼び出しは、入力2,000と出力の上限ぶんで見込む。見込みが上限を超えた呼び出しから後を飛ばす。
    const limited = await compareModels({
      text: fakeText(clock(), {}),
      probe: fakeProbe(clock(), () => [{ name: "write_plan", arguments: plan }]),
      models: [{ model: "a", price }],
      cases: three,
      now: () => 0,
      budgetMicroUsd: 2_810,
    });
    expect(limited.cases.map((c) => [c.models.a!.consult.failure, c.models.a!.tool.failure])).toEqual([
      [undefined, undefined],
      ["skipped", "skipped"],
      ["skipped", "skipped"],
    ]);
    expect(limited.spentMicroUsd).toBe(12);
    expect(limited.summary[0]).toMatchObject({ skipped: 4, failures: 0 });
  });

  it("日本語の割合と百分位を数え、報告に集計と返事を載せる", async () => {
    expect(japaneseRatio("港の本 OK")).toBeCloseTo(3 / 5);
    expect(japaneseRatio("")).toBe(0);
    expect(percentile([5, 1, 4, 2, 3], 50)).toBe(3);
    expect(percentile([5, 1, 4, 2, 3], 95)).toBe(5);
    expect(percentile([], 50)).toBeUndefined();

    const time = clock();
    const result = await compareModels({
      text: fakeText(time, { "a:灯台の小冊子を作りたい。": "一行目\n二行目" }),
      probe: fakeProbe(time, () => [{ name: "write_plan", arguments: plan }]),
      models: [{ model: "a", price }],
      cases: three.slice(0, 1),
      now: time.now,
    });
    const report = renderReport(result, "2026-12-06T00:00:00.000Z");
    expect(report).toContain("| a | 1 | 100ms / 100ms | 150ms / 150ms |");
    expect(report).toContain("## plan（期待するツール：write_plan）");
    expect(report).toContain("ツール：write_plan（引数は型どおり）");
    expect(report).toContain("> 一行目\n> 二行目");
  });
});
