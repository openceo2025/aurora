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
 * 偽の DeepInfra。文章は drafts が返す応答（なければ文章）を返す。call は、何回目の呼び出しか（1から）。
 * 届く依頼は、文章を書く依頼だけ。検査の依頼は送らない（T-095）。
 */
function deepinfra(drafts: (model: string, call: number) => Response | undefined = () => undefined) {
  const calls: { model: string; key: string }[] = [];
  const request = vi.fn<typeof fetch>(async (url, options) => {
    expect(String(url)).toBe("https://api.deepinfra.com/v1/openai/chat/completions");
    const body = JSON.parse(String(options?.body));
    expect(body.max_tokens).toBe(3000);
    expect(body.temperature).toBe(0.7);
    calls.push({ model: body.model, key: new Headers(options?.headers).get("Idempotency-Key") ?? "" });
    return drafts(body.model, calls.length) ?? sse(JSON.stringify(story));
  });
  const draftCalls = () => calls;
  return { request, draftCalls };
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
    const { request, draftCalls } = deepinfra();
    const { summary, file } = await runHarbourTrial(env, { request, folder, pollMs: 10 });
    expect(summary).toMatchObject({
      models: { standard: glm, fallback: deepseek },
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
    // 呼ぶのは文章の1回だけ。GLM の単価で650。検査はしない（T-095）。
    expect(summary.costMicroUsd).toBe(650);
    expect(draftCalls()).toHaveLength(1);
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
    // 文章を2回書いた分。
    expect(summary.costMicroUsd).toBe(650 * 2);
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
    expect(summary.costMicroUsd).toBe(800);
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
});
