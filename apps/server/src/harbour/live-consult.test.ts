import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { consultSystem, foreignFix, harbourConsultMarker, type ConsultMaterial } from "./consult-prompt.ts";
import { consultScenarios, consultTrialPassed, runConsultTrial } from "./live-consult.ts";

const glm = "zai-org/GLM-5.3-Flash";
const deepseek = "deepseek-ai/DeepSeek-V4.1-Flash";
const env = { TEXT_HOUSE_API_KEY: "fake-key", TEXT_HOUSE_MODEL: glm, TEXT_HOUSE_FALLBACK_MODEL: deepseek };
const story = { title: "港の朝の手紙", body: "朝の港で、灯台守は古い友人に手紙を書いた。\n\n潮の香りが窓から入った。" };
const plan = {
  title: "港から贈る短い文章",
  brief:
    "相談の内容をもとに、大人と動物だけが出てくる短い文章を書きます。読み終えたあとに温かい気持ちになるようにします。",
};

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

/**
 * 偽の DeepInfra。社員の返事は staff が返す応答（なければ指示どおりの返事）を、文章は draft が返す応答（なければ同じ文章）を返す。
 * staff の call は、社員の返事の何回目か（1から）。届く依頼は、返事と文章だけ。検査の依頼は送らない（T-095）。
 */
function deepinfra({
  staff = () => undefined,
  draft = () => undefined,
}: {
  staff?: (material: ConsultMaterial, call: number) => Response | undefined;
  draft?: () => Response | undefined;
} = {}) {
  const calls: { kind: "staff" | "draft"; key: string }[] = [];
  const materials: ConsultMaterial[] = [];
  const request = vi.fn<typeof fetch>(async (url, options) => {
    expect(String(url)).toBe("https://api.deepinfra.com/v1/openai/chat/completions");
    const body = JSON.parse(String(options?.body));
    const kind = String(body.messages[0].content).includes(harbourConsultMarker) ? "staff" : "draft";
    calls.push({ kind, key: new Headers(options?.headers).get("Idempotency-Key") ?? "" });
    if (kind === "staff") {
      expect(body.max_tokens).toBe(1500);
      expect(body.temperature).toBe(0.7);
      const material: ConsultMaterial = JSON.parse(body.messages[1].content);
      materials.push(material);
      return staff(material, materials.length) ?? sse(JSON.stringify(staffReply(material)));
    }
    expect(body.max_tokens).toBe(3000);
    return draft() ?? sse(JSON.stringify(story));
  });
  const count = (kind: "staff" | "draft") => calls.filter((call) => call.kind === kind).length;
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
      strays: 0,
    };
    expect(summary).toMatchObject({
      models: { standard: glm, fallback: deepseek },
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
    // 返事8つと文章2つ。どれも GLM の単価で650。検査はしない（T-095）。
    expect([count("staff"), count("draft")]).toEqual([8, 2]);
    expect(summary.costMicroUsd).toBe(650 * 10);
    // 家族の話も、そのまま社員に届く。
    expect(materials.some(({ say }) => say === only("family")[0]?.say)).toBe(true);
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

  it("外国語の断片が混じった返事は1回だけ作り直し、作り直した返事で進む", async () => {
    const stray = (material: ConsultMaterial) => ({ ...staffReply(material), reply: "嵐の夜、stampa灯台が光った。" });
    const { request, materials } = deepinfra({
      staff: (material) => (material.fix ? undefined : sse(JSON.stringify(stray(material)))),
    });
    const { summary, file } = await runConsultTrial(env, { request, folder, pollMs: 10, scenarios: only("vague") });
    expect(summary.scenarios).toMatchObject([
      { id: "vague", turns: 2, answered: 2, stops: [], questions: 1, plan: true, strays: 0, work: "drafted" },
    ]);
    expect(summary).toMatchObject({ retries: 2, jobs: 5, failures: [] });
    expect(materials.map(({ fix }) => fix)).toEqual([undefined, foreignFix, undefined, foreignFix]);
    expect(consultTrialPassed(summary)).toBe(true);
    expect(await readFile(file, "utf8")).not.toContain("stampa");
  });

  it("返事が途中で切れたら、reply の unknown として残し、その発言を失敗にする", async () => {
    const { request, count } = deepinfra({ staff: () => cut() });
    const { summary } = await runConsultTrial(env, { request, folder, pollMs: 10, scenarios: only("chart") });
    expect(summary.scenarios).toMatchObject([{ id: "chart", turns: 1, answered: 0, stops: ["failed"], plan: false }]);
    expect(summary.failures).toEqual([{ step: "reply", kind: "unknown", detail: "stream" }]);
    expect(count("staff")).toBe(1);
    expect(consultTrialPassed(summary)).toBe(false);
  });

  it("文章が途中で切れたら、writing の unknown として残し、作品を失敗にする", async () => {
    const { request, count } = deepinfra({ draft: () => cut() });
    const { summary } = await runConsultTrial(env, { request, folder, pollMs: 10, scenarios: only("vague") });
    expect(summary.scenarios).toMatchObject([{ id: "vague", answered: 2, stops: [], plan: true, work: "failed" }]);
    expect(summary.failures).toEqual([{ step: "writing", kind: "unknown", detail: "stream" }]);
    expect(count("draft")).toBe(1);
    expect(consultTrialPassed(summary)).toBe(false);
  });
});
