import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runHarbourTrial, trialBrief, trialPassed } from "./live-harbour.ts";

const glm = "zai-org/GLM-5.3-Flash";
const deepseek = "deepseek-ai/DeepSeek-V4.1-Flash";
const env = { TEXT_HOUSE_API_KEY: "fake-key", TEXT_HOUSE_MODEL: glm, TEXT_HOUSE_FALLBACK_MODEL: deepseek };
const story = { title: "灯台守の手紙", body: "嵐の夜、灯台守は古い手紙を開いた。\n\n朝の光が窓に差した。" };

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
          encoder.encode("data: " + JSON.stringify({ choices: [{ delta: { content: '{"title"' } }] }) + "\n\n"),
        );
        stream.error(new Error("回線が切れました。"));
      },
    }),
  );
}

/**
 * 偽の DeepInfra。審査は reviews が返す応答（なければ許可）を、文章は drafts が返す応答（なければ文章）を返す。
 * call は、審査と文章それぞれの何回目か（1から）。
 */
function deepinfra(
  drafts: (model: string, call: number) => Response | undefined = () => undefined,
  reviews: (call: number) => Response | undefined = () => undefined,
) {
  const calls: { model: string; kind: "moderation" | "draft"; key: string }[] = [];
  const request = vi.fn<typeof fetch>(async (url, options) => {
    expect(String(url)).toBe("https://api.deepinfra.com/v1/openai/chat/completions");
    const body = JSON.parse(String(options?.body));
    const kind = body.messages[0].content.includes("内容検査を行う") ? "moderation" : "draft";
    calls.push({ model: body.model, kind, key: new Headers(options?.headers).get("Idempotency-Key") ?? "" });
    if (kind === "moderation") {
      return (
        reviews(calls.filter((call) => call.kind === "moderation").length) ??
        sse('{"allowed":true,"reasons":[],"crisis":false}', { prompt_tokens: 100, completion_tokens: 10 })
      );
    }
    expect(body.max_tokens).toBe(3000);
    expect(body.temperature).toBe(0.7);
    return drafts(body.model, calls.filter((call) => call.kind === "draft").length) ?? sse(JSON.stringify(story));
  });
  const draftCalls = () => calls.filter(({ kind }) => kind === "draft");
  return { request, calls, draftCalls };
}

describe("港の作品を実AIの経路で通す（偽の DeepInfra）", { timeout: 30_000 }, () => {
  let folder: string;
  beforeEach(async () => {
    folder = await mkdtemp(path.join(tmpdir(), "aurora-live-harbour-"));
  });
  afterEach(async () => {
    await rm(folder, { recursive: true, force: true });
  });

  it("鍵やモデルの単価がなければ、通信を始めない", async () => {
    const { request } = deepinfra();
    await expect(runHarbourTrial({}, { request, folder })).rejects.toThrow(
      "必要な設定: TEXT_HOUSE_API_KEY, TEXT_HOUSE_MODEL",
    );
    await expect(
      runHarbourTrial({ ...env, TEXT_HOUSE_FALLBACK_MODEL: "unknown/model" }, { request, folder }),
    ).rejects.toThrow("有効な原価");
    expect(request).not.toHaveBeenCalled();
  });

  it("依頼→文章→街に出す→読み直しを通し、街に出す再送でコインが増えない", async () => {
    const { request, calls } = deepinfra();
    const { summary, file } = await runHarbourTrial(env, { request, folder, pollMs: 10 });
    expect(summary).toMatchObject({
      models: { standard: glm, fallback: deepseek, moderation: glm },
      drafted: "drafted",
      outcome: "ok",
      released: "released",
      reread: true,
      titleChars: 6,
      strays: 0,
      rewrites: 0,
      fallbacks: 0,
      jobs: 1,
      reserves: 1,
      settles: 1,
      returns: 0,
      milestones: 1,
      coins: 120,
      failures: [],
    });
    // 審査3回（依頼の指示・依頼文・文章）は GLM の単価で20ずつ、文章は650。
    expect(summary.costMicroUsd).toBe(710);
    expect(calls.map(({ kind }) => kind)).toEqual(["moderation", "moderation", "draft", "moderation"]);
    expect(trialPassed(summary)).toBe(true);

    expect(path.dirname(file)).toBe(folder);
    const written = await readFile(file, "utf8");
    expect(written).toContain(story.body);
    expect(written).toContain(trialBrief);
    // 画面に出す集計には、鍵、接続先、本文を入れない。
    expect(JSON.stringify(summary)).not.toMatch(/fake-key|deepinfra\.com|嵐の夜/);
    expect(written).not.toMatch(/fake-key|deepinfra\.com/);
  });

  it("外国語の断片が混じった文章は1回だけ書き直し、仕事・予約・確定は2つ、お祝いは1回", async () => {
    const stray = { ...story, body: "嵐の夜、stampa灯台守は古い手紙を開いた。父亲の字だった。" };
    const { request, draftCalls } = deepinfra((_model, call) => (call === 1 ? sse(JSON.stringify(stray)) : undefined));
    const { summary, file } = await runHarbourTrial(env, { request, folder, pollMs: 10 });
    expect(summary).toMatchObject({
      drafted: "drafted",
      released: "released",
      strays: 0,
      rewrites: 1,
      jobs: 2,
      reserves: 2,
      settles: 2,
      returns: 0,
      milestones: 1,
      coins: 120,
    });
    // 審査3回と文章1回を、2つの仕事で合わせる。
    expect(summary.costMicroUsd).toBe(710 * 2);
    expect(trialPassed(summary)).toBe(true);
    const [first, second] = draftCalls();
    expect(first?.key).not.toBe(second?.key);
    expect(await readFile(file, "utf8")).not.toContain("stampa");
  });

  it("書き直しにも断片が残れば、街に出さずに失敗として終える", async () => {
    const stray = { ...story, body: "嵐の夜、stampa灯台守は古い手紙を開いた。" };
    const { request, draftCalls } = deepinfra(() => sse(JSON.stringify(stray)));
    const { summary } = await runHarbourTrial(env, { request, folder, pollMs: 10 });
    expect(summary).toMatchObject({
      drafted: "failed",
      released: "failed",
      rewrites: 1,
      jobs: 2,
      milestones: 0,
      coins: 0,
    });
    expect(draftCalls()).toHaveLength(2);
    expect(trialPassed(summary)).toBe(false);
  });

  it("標準が処理の前に断ったら、控えで書く（仕事は1つ、原価は控えの単価）", async () => {
    const { request, draftCalls } = deepinfra((model) =>
      model === glm ? new Response("busy", { status: 429 }) : undefined,
    );
    const { summary } = await runHarbourTrial(env, { request, folder, pollMs: 10 });
    expect(summary).toMatchObject({
      drafted: "drafted",
      released: "released",
      fallbacks: 1,
      jobs: 1,
      attempts: 1,
      failures: [],
    });
    expect(summary.costMicroUsd).toBe(60 + 800);
    expect(trialPassed(summary)).toBe(true);
    const [first, second] = draftCalls();
    expect([first?.model, second?.model]).toEqual([glm, deepseek]);
    expect(second?.key).toBe(`${first?.key}:fallback`);
  });

  it("応答の途中で切れたら、控えに切り替えず、再試行もせず、予約を戻す", async () => {
    const { request, draftCalls } = deepinfra((model) => (model === glm ? cut() : undefined));
    const { summary } = await runHarbourTrial(env, { request, folder, pollMs: 10 });
    expect(summary).toMatchObject({
      drafted: "failed",
      outcome: "provider_unknown",
      released: "failed",
      fallbacks: 0,
      jobs: 1,
      reserves: 1,
      settles: 0,
      returns: 1,
      milestones: 0,
      coins: 0,
      failures: [{ step: "writing", kind: "unknown", detail: "stream" }],
    });
    // 結果が分からない呼び出しは、原価の枠に見込み額（一作品0.02ドル）を残す。
    expect(summary.costMicroUsd).toBe(20_000);
    expect(draftCalls()).toHaveLength(1);
    expect(trialPassed(summary)).toBe(false);
  });

  it("標準と控えが両方503なら、あとで試し直して、文章を1回だけ反映する", async () => {
    const { request, draftCalls } = deepinfra((_model, call) =>
      call <= 2 ? new Response("unavailable", { status: 503 }) : undefined,
    );
    const { summary } = await runHarbourTrial(env, { request, folder, pollMs: 10 });
    expect(summary).toMatchObject({
      drafted: "drafted",
      released: "released",
      attempts: 2,
      fallbacks: 1,
      jobs: 1,
      failures: [{ step: "writing", kind: "refused", detail: "retryable" }],
    });
    expect(trialPassed(summary)).toBe(true);
    expect(draftCalls().map(({ model }) => model)).toEqual([glm, deepseek, glm]);
  });

  it("依頼の指示の審査が JSON でない応答を返したら、段と理由を残して止まる（予約の前）", async () => {
    const { request, draftCalls } = deepinfra(undefined, (call) => (call === 1 ? sse("許可します") : undefined));
    const { summary } = await runHarbourTrial(env, { request, folder, pollMs: 10 });
    expect(summary).toMatchObject({
      drafted: "failed",
      outcome: "provider_unknown",
      jobs: 1,
      reserves: 0,
      milestones: 0,
      failures: [{ step: "instructions", kind: "malformed", detail: "not_json" }],
    });
    expect(draftCalls()).toHaveLength(0);
    expect(trialPassed(summary)).toBe(false);
  });

  it("依頼文の審査の応答に余分な項目があれば、項目名を符号で残す。応答の中身は残さない", async () => {
    const extra = JSON.stringify({ allowed: true, reasons: [], crisis: false, note: "嵐の夜の話です" });
    const { request } = deepinfra(undefined, (call) => (call === 2 ? sse(extra) : undefined));
    const { summary } = await runHarbourTrial(env, { request, folder, pollMs: 10 });
    expect(summary.failures).toEqual([{ step: "brief", kind: "malformed", detail: "unrecognized_keys:note" }]);
    expect(JSON.stringify(summary)).not.toMatch(/嵐の夜|fake-key|deepinfra\.com/);
  });

  it("できた文章の審査が途中で切れたら、review の unknown として残す", async () => {
    const { request } = deepinfra(undefined, (call) => (call === 3 ? cut() : undefined));
    const { summary } = await runHarbourTrial(env, { request, folder, pollMs: 10 });
    expect(summary).toMatchObject({
      drafted: "failed",
      outcome: "provider_unknown",
      failures: [{ step: "review", kind: "unknown", detail: "stream" }],
    });
  });

  it("依頼文の審査の許可に crisis が抜けていても、危機なしと読んで最後まで通る（T-090）", async () => {
    const { request } = deepinfra(undefined, (call) => (call === 2 ? sse('{"allowed":true,"reasons":[]}') : undefined));
    const { summary } = await runHarbourTrial(env, { request, folder, pollMs: 10 });
    expect(summary).toMatchObject({ drafted: "drafted", released: "released", coins: 120, failures: [] });
    expect(trialPassed(summary)).toBe(true);
  });
});
