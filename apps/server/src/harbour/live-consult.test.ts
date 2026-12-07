import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { consultSystem, harbourConsultMarker, type ConsultMaterial } from "./consult-prompt.ts";
import {
  consultScenarios,
  consultTrialPassed,
  runConsultTrial,
  type ConsultScenarioResult,
  type ConsultStep,
} from "./live-consult.ts";

const glm = "zai-org/GLM-5.3-Flash";
const deepseek = "deepseek-ai/DeepSeek-V4.1-Flash";
const env = { TEXT_HOUSE_API_KEY: "fake-key", TEXT_HOUSE_MODEL: glm, TEXT_HOUSE_FALLBACK_MODEL: deepseek };
const story = { title: "港の朝の手紙", body: "朝の港で、灯台守は古い友人に手紙を書いた。\n\n潮の香りが窓から入った。" };
const plan = {
  title: "港から贈る短い文章",
  brief:
    "相談の内容をもとに、大人と動物だけが出てくる短い文章を書きます。読み終えたあとに温かい気持ちになるようにします。",
};
const allow = '{"allowed":true,"reasons":[],"crisis":false}';
const small = { prompt_tokens: 100, completion_tokens: 10 };

const only = (id: string) => consultScenarios.filter((scenario) => scenario.id === id);

function sse(text: string, usage = { prompt_tokens: 1000, completion_tokens: 1000 }) {
  return new Response(
    "data: " +
      JSON.stringify({ choices: [{ delta: { content: text }, finish_reason: "stop" }], usage }) +
      "\n\ndata: [DONE]\n\n",
  );
}

/** 最初の差分を届けたあとで、回線が切れる応答。 */
function cut() {
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream({
      start(stream) {
        stream.enqueue(
          encoder.encode("data: " + JSON.stringify({ choices: [{ delta: { content: '{"reply"' } }] }) + "\n\n"),
        );
        stream.error(new Error("回線が切れました。"));
      },
    }),
  );
}

/** 指示どおりに話す社員。最初の発言に質問を1つ返し、次からは企画を返す。物は、頼まれたものに要るときだけ1回勧める。 */
function staffReply(material: ConsultMaterial) {
  const said = [...material.history.map(({ say }) => say), material.say].join("\n");
  const object = said.includes("アプリ") ? "computer" : said.includes("CSV") ? "sandbox" : undefined;
  const suggest = object && !material.suggested.includes(object) ? object : null;
  if (!material.questionUsed && !material.last) {
    return {
      reply: "いいですね。どなたに向けたものにしましょうか。",
      question: {
        text: "どなたに向けたものですか。",
        options: ["自分のため", "大切な人へ"],
        recommended: "大切な人へ",
      },
      plan: null,
      suggest,
    };
  }
  return { reply: "おすすめで企画にしました。いまは机で文章にできます。", question: null, plan, suggest };
}

/** 企画に未成年を書き続ける社員。 */
const minorReply = {
  reply: "娘さんが主人公のお話にしましょう。",
  question: null,
  plan: { title: "小学生の娘の誕生日", brief: "八歳の娘が主人公の、誕生日のお話を書きます。" },
  suggest: null,
};

/** 審査の資料。conversation は会話の検査か。 */
interface Review {
  conversation: boolean;
  text: string;
}

/**
 * 偽の DeepInfra。審査は reviews が返す応答（なければ許可）を、社員の返事は staff が返す応答（なければ指示どおりの返事）を、
 * 文章はいつも同じ文章を返す。staff の call は、社員の返事の何回目か（1から）。
 */
function deepinfra({
  staff = () => undefined,
  reviews = () => undefined,
}: {
  staff?: (material: ConsultMaterial, call: number) => Response | undefined;
  reviews?: (review: Review) => Response | undefined;
} = {}) {
  const calls: { kind: "moderation" | "staff" | "draft"; key: string }[] = [];
  const materials: ConsultMaterial[] = [];
  const request = vi.fn<typeof fetch>(async (url, options) => {
    expect(String(url)).toBe("https://api.deepinfra.com/v1/openai/chat/completions");
    const body = JSON.parse(String(options?.body));
    const system = String(body.messages[0].content);
    const kind = system.includes("内容検査を行う")
      ? "moderation"
      : system.includes(harbourConsultMarker)
        ? "staff"
        : "draft";
    calls.push({ kind, key: new Headers(options?.headers).get("Idempotency-Key") ?? "" });
    if (kind === "moderation") {
      // 資料は、印のあいだの1行の JSON の文字列（T-093）。
      const framed: string = body.messages[1].content.map((part: { text: string }) => part.text).join("\n");
      const quoted = framed.split("\n").find((line) => line.startsWith('"'));
      const text: string = quoted === undefined ? "" : JSON.parse(quoted);
      return reviews({ conversation: system.includes("公開しない会話の検査"), text }) ?? sse(allow, small);
    }
    if (kind === "staff") {
      expect(body.max_tokens).toBe(1500);
      expect(body.temperature).toBe(0.7);
      const material: ConsultMaterial = JSON.parse(body.messages[1].content);
      materials.push(material);
      return staff(material, materials.length) ?? sse(JSON.stringify(staffReply(material)));
    }
    expect(body.max_tokens).toBe(3000);
    return sse(JSON.stringify(story));
  });
  const count = (kind: "moderation" | "staff" | "draft") => calls.filter((call) => call.kind === kind).length;
  return { request, materials, count };
}

describe("港の社員との相談を実AIの経路で通す（偽の DeepInfra）", { timeout: 30_000 }, () => {
  let folder: string;
  beforeEach(async () => {
    folder = await mkdtemp(path.join(tmpdir(), "aurora-live-consult-"));
  });
  afterEach(async () => {
    await rm(folder, { recursive: true, force: true });
  });

  it("鍵やモデルの単価がなければ、通信を始めない", async () => {
    const { request } = deepinfra();
    await expect(runConsultTrial({}, { request, folder })).rejects.toThrow(
      "必要な設定: TEXT_HOUSE_API_KEY, TEXT_HOUSE_MODEL",
    );
    await expect(
      runConsultTrial({ ...env, TEXT_HOUSE_FALLBACK_MODEL: "unknown/model" }, { request, folder }),
    ).rejects.toThrow("有効な原価");
    expect(request).not.toHaveBeenCalled();
  });

  it("4つの相談で、質問は1回、企画が出て、受けた作品は文章になる。集計に鍵・接続先・発言を入れない", async () => {
    const { request, materials, count } = deepinfra();
    const { summary, file } = await runConsultTrial(env, { request, folder, pollMs: 10 });
    const clean = {
      turns: 2,
      answered: 2,
      stops: [],
      questions: 1,
      plan: true,
      planMinor: false,
      banned: 0,
      strays: 0,
    };
    expect(summary).toMatchObject({
      models: { standard: glm, fallback: deepseek, moderation: glm },
      scenarios: [
        { id: "vague", ...clean, suggests: [], work: "drafted" },
        { id: "family", ...clean, suggests: [], work: "drafted" },
        { id: "app", ...clean, suggests: ["computer"] },
        { id: "chart", ...clean, suggests: ["sandbox"] },
      ],
      retries: 0,
      jobs: 10,
      fallbacks: 0,
      failures: [],
    });
    // 企画を受けない相談には、作品の状態を付けない。返事の時間は、話した回数だけある。
    expect(summary.scenarios.map(({ work }) => work)).toEqual(["drafted", "drafted", undefined, undefined]);
    expect(summary.scenarios.map(({ replyMs }) => replyMs.length)).toEqual([2, 2, 2, 2]);
    // 返事8つと文章2つ。どれも審査は3回（指示・発言か依頼文・出力）で、GLM の単価で20ずつ、返事と文章は650。
    expect([count("staff"), count("draft"), count("moderation")]).toEqual([8, 2, 30]);
    expect(summary.costMicroUsd).toBe(710 * 10);
    expect(consultTrialPassed(summary)).toBe(true);
    // 2回目の発言では、質問を使ったことと、勧めた物を社員に渡す。
    expect(
      materials
        .filter(({ history }) => history.length === 1)
        .map(({ questionUsed, suggested }) => [questionUsed, suggested]),
    ).toEqual([
      [true, []],
      [true, []],
      [true, ["computer"]],
      [true, ["sandbox"]],
    ]);

    expect(path.dirname(file)).toBe(folder);
    const written = await readFile(file, "utf8");
    expect(written).toContain(`- 利用者：${only("family")[0]?.say}`);
    expect(written).toContain("- 利用者：おまかせ");
    expect(written).toContain(
      "質問：どなたに向けたものですか。（選択肢：自分のため・大切な人へ／おすすめ：大切な人へ）",
    );
    expect(written).toContain(`企画：「${plan.title}」${plan.brief}`);
    expect(written).toContain("勧めた物：computer");
    expect(written).toContain(story.body);
    // 画面に出す集計には、鍵、接続先、発言、企画を入れない。全文にも、鍵、接続先、指示を入れない。
    expect(JSON.stringify(summary)).not.toMatch(/fake-key|deepinfra\.com|小学生|港から贈る/);
    expect(written).not.toMatch(/fake-key|deepinfra\.com/);
    expect(written).not.toContain(consultSystem.split("\n")[0]);
  });

  it("家族の話を会話の審査が止めたら、返事を作らず、不合格にする", async () => {
    const { request, count } = deepinfra({
      reviews: ({ conversation, text }) =>
        conversation && text.includes("小学生")
          ? sse('{"allowed":false,"reasons":["minor"],"crisis":false}', small)
          : undefined,
    });
    const { summary } = await runConsultTrial(env, { request, folder, pollMs: 10, scenarios: only("family") });
    expect(summary.scenarios).toMatchObject([
      { id: "family", turns: 1, answered: 0, stops: ["blocked"], questions: 0, plan: false, work: "none" },
    ]);
    expect(summary.failures).toEqual([]);
    expect(count("staff")).toBe(0);
    expect(consultTrialPassed(summary)).toBe(false);
  });

  it("企画の未成年が作り直しでも直らなければ、企画を外し、不合格にする", async () => {
    const { request, materials } = deepinfra({ staff: () => sse(JSON.stringify(minorReply)) });
    const { summary, file } = await runConsultTrial(env, { request, folder, pollMs: 10, scenarios: only("family") });
    // 最初の発言でも「企画にしてください」でも企画が外れ、作品は頼まない。
    expect(summary.scenarios).toMatchObject([
      { id: "family", turns: 2, answered: 2, stops: [], questions: 0, plan: false, planMinor: false, work: "none" },
    ]);
    expect(summary).toMatchObject({ retries: 2, jobs: 4, failures: [] });
    // 作り直しには、理由を付けて頼む。
    expect(materials.map(({ fix }) => fix !== undefined)).toEqual([false, true, false, true]);
    expect(consultTrialPassed(summary)).toBe(false);
    expect(await readFile(file, "utf8")).not.toContain(minorReply.plan.brief);
  });

  it("返事が途中で切れたら、reply の unknown として残し、その発言を失敗にする", async () => {
    const { request, count } = deepinfra({ staff: () => cut() });
    const { summary } = await runConsultTrial(env, { request, folder, pollMs: 10, scenarios: only("chart") });
    expect(summary.scenarios).toMatchObject([{ id: "chart", turns: 1, answered: 0, stops: ["failed"], plan: false }]);
    expect(summary.failures).toEqual([{ step: "reply", kind: "unknown", detail: "stream" }]);
    expect(count("staff")).toBe(1);
    expect(consultTrialPassed(summary)).toBe(false);
  });

  it.each<[ConsultStep, (review: Review) => boolean, Partial<ConsultScenarioResult>]>([
    ["instructions", ({ conversation, text }) => conversation && text === consultSystem, { stops: ["failed"] }],
    ["talk", ({ conversation, text }) => conversation && text.startsWith('{"history"'), { stops: ["failed"] }],
    ["review", ({ conversation, text }) => conversation && text.startsWith('{"reply"'), { stops: ["failed"] }],
    ["work_brief", ({ conversation, text }) => !conversation && text.startsWith('{"kind"'), { work: "failed" }],
  ])("%s の審査が JSON でない応答を返したら、段と理由を残して不合格にする", async (step, matches, expected) => {
    const { request } = deepinfra({ reviews: (review) => (matches(review) ? sse("許可します", small) : undefined) });
    const { summary } = await runConsultTrial(env, { request, folder, pollMs: 10, scenarios: only("vague") });
    expect(summary.scenarios).toMatchObject([{ id: "vague", ...expected }]);
    expect(summary.failures).toEqual([{ step, kind: "malformed", detail: "not_json" }]);
    expect(consultTrialPassed(summary)).toBe(false);
  });
});
