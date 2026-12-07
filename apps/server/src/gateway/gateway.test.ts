import { fileURLToPath } from "node:url";
import { UserId } from "@aurora/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadMigrations, runMigrations, type Migration } from "../db/migrate.ts";
import { createPgliteDb } from "../db/pglite.ts";
import type { Db } from "../db/types.ts";
import { createLedger } from "../ledger/index.ts";
import { createFakePorts } from "../providers/fakes.ts";
import { createGateway, type GatewayOptions } from "./index.ts";
import type { GenerationRequest } from "./requests.ts";

const alice = UserId.parse("aaaaaaaa-0000-4000-8000-000000000001");
const bob = UserId.parse("bbbbbbbb-0000-4000-8000-000000000002");
const at = Date.parse("2026-11-18T03:00:00.000Z");
const text = {
  kind: "text",
  route: "house",
  request: { model: "house", system: "", messages: [{ role: "user", content: "短い文章" }], maxOutputTokens: 40 },
} satisfies GenerationRequest;

describe("生成の関門", () => {
  let db: Db;
  let migrations: Migration[];
  let time: number;

  beforeAll(async () => {
    db = await createPgliteDb();
    migrations = await loadMigrations(fileURLToPath(new URL("../../migrations/", import.meta.url)));
  });
  beforeEach(async () => {
    await db.exec("drop schema public cascade; create schema public;");
    await runMigrations(db, migrations);
    await db.exec("create table test_outcomes (job_id uuid primary key, outcome jsonb)");
    time = at;
  });
  afterAll(async () => {
    await db.close();
  });

  async function setup(ports = createFakePorts(), opts: Partial<Omit<GatewayOptions, "db" | "ports" | "ledger">> = {}) {
    const now = () => new Date(time);
    const ledger = createLedger({ db, now, async appendWalletChanged() {} });
    await ledger.changeEnergy(alice, "gift", { kind: "grant_gift", ref: "welcome", milliEnergy: 10_000 });
    await ledger.changeEnergy(bob, "gift", { kind: "grant_gift", ref: "welcome", milliEnergy: 10_000 });
    const gateway = createGateway({
      db,
      now,
      ports,
      ledger,
      quote: () => ({
        estimateMicroUsd: 300,
        reserveMilliEnergy: 3_000,
        userCapMicroUsd: 10_000,
        globalCapMicroUsd: 10_000,
        milliYenPerUsd: 150_000,
        markupPermille: 2500,
      }),
      async appendOutcome(tx, job, outcome) {
        await tx.query("insert into test_outcomes values ($1, $2)", [job.id, JSON.stringify(outcome)]);
      },
      ...opts,
    });
    return { gateway, ledger };
  }

  it("同じキーは1回だけ生成・課金・出来事を記録し、別の利用者に見せない", async () => {
    const call = vi.fn();
    const ports = createFakePorts({ onCall: call, costMicroUsd: 10 });
    const { gateway, ledger } = await setup(ports);
    const [one, two] = await Promise.all([
      gateway.submit(alice, "create", text),
      gateway.submit(alice, "create", text),
    ]);
    expect(two.id).toBe(one.id);
    expect(await gateway.get(bob, "create")).toBeUndefined();
    await expect(gateway.submit(alice, "create", { ...text, route: "premium" })).rejects.toMatchObject({
      code: "invalid",
    });
    expect(await gateway.workOne()).toBe(true);
    expect(await gateway.workOne()).toBe(false);
    const result = await gateway.get(alice, "create");
    expect(result?.result).toMatchObject({ ok: true, artifact: { mime: "text/plain" } });
    if (result?.result?.ok) {
      const data = await ports.storage.get(result.result.artifact.key);
      expect(Buffer.from(data ?? []).toString("utf8")).toBe("試験用の文章です。");
      expect(result.result.artifact.key).not.toBe(one.id);
    }
    expect(call.mock.calls.map(([kind]) => kind)).toEqual(["moderation", "text", "moderation"]);
    expect(await gateway.submit(alice, "create", text)).toEqual(result);
    expect(await ledger.getBalance(alice)).toEqual({ coins: 0, milliEnergy: 9000 });
    expect(
      await db.query("select kind from energy_ledger where kind in ('reserve', 'settle') order by position"),
    ).toEqual([{ kind: "reserve" }, { kind: "settle" }]);
    expect(await db.query("select job_id from test_outcomes")).toEqual([{ job_id: one.id }]);
    expect(await db.query("select request, progress from generation_jobs")).toEqual([{ request: "", progress: {} }]);
  });

  it("入力が否認されたら予約せず、出力が否認されたら保存せず予約を戻す", async () => {
    const ports = createFakePorts({
      block: (input) => Boolean(input.text?.includes("禁止") || input.text?.includes("試験用")),
    });
    const put = vi.spyOn(ports.storage, "put");
    const { gateway, ledger } = await setup(ports);
    await gateway.submit(alice, "input", { ...text, request: { ...text.request, system: "禁止" } });
    await gateway.workOne();
    expect(await db.query("select id from energy_ledger where kind = 'reserve'")).toEqual([]);
    expect((await gateway.get(alice, "input"))?.result).toEqual({ ok: false, code: "blocked_content" });
    await gateway.submit(alice, "output", text);
    await gateway.workOne();
    expect((await gateway.get(alice, "output"))?.result).toEqual({ ok: false, code: "blocked_content" });
    expect(put).not.toHaveBeenCalled();
    expect(await ledger.getBalance(alice)).toEqual({ coins: 0, milliEnergy: 10_000 });
  });

  it("会話と名乗った文章の依頼だけ、入力と出力の審査を会話の検査にする（T-091）", async () => {
    const checks: { text?: string; conversation?: boolean }[] = [];
    const ports = createFakePorts({
      block: ({ text: checked, conversation }) => {
        checks.push({ text: checked, ...(conversation === undefined ? {} : { conversation }) });
        return false;
      },
    });
    const { gateway } = await setup(ports);
    const talk = { ...text, request: { ...text.request, system: "相談の指示" }, conversation: true };
    await gateway.submitPrivate(alice, "talk", talk);
    await gateway.workOne();
    expect(await gateway.takePrivateText(alice, "talk")).toBe("試験用の文章です。");
    expect(checks).toEqual([
      { text: "相談の指示", conversation: true },
      { text: "短い文章", conversation: true },
      { text: "試験用の文章です。", conversation: true },
    ]);
    checks.length = 0;
    await gateway.submit(alice, "work", { ...text, conversation: false });
    await gateway.workOne();
    expect(checks).toEqual([{ text: "短い文章" }, { text: "試験用の文章です。" }]);
  });

  it("提供元の失敗で全額戻し、結果不明なら再送せず、原文をエラー欄に残さない", async () => {
    const ports = createFakePorts({ fail: (kind) => (kind === "text" ? "reject" : undefined) });
    const { gateway, ledger } = await setup(ports);
    await gateway.submit(alice, "reject", text);
    await gateway.workOne();
    expect((await gateway.get(alice, "reject"))?.result).toEqual({ ok: false, code: "provider_failed" });
    let calls = 0;
    ports.text.house = {
      stream() {
        calls++;
        throw new Error("sk-test-Secret、会話の全文");
      },
    };
    await gateway.submit(alice, "unknown", text);
    await gateway.workOne();
    expect(await gateway.workOne()).toBe(false);
    expect(calls).toBe(1);
    expect(await ledger.getBalance(alice)).toEqual({ coins: 0, milliEnergy: 10_000 });
    expect(await db.query("select error_code, request from generation_jobs order by error_code")).toEqual([
      { error_code: "provider_failed", request: "" },
      { error_code: "provider_unknown", request: "" },
    ]);
  });

  it("処理前の一時拒否だけ間隔を空けて再試行し、判定済みの入力を繰り返さない", async () => {
    let rejected = 0;
    const call = vi.fn();
    const ports = createFakePorts({
      onCall: call,
      fail: (kind) => (kind === "text" && rejected++ === 0 ? "retry" : undefined),
    });
    const { gateway } = await setup(ports);
    await gateway.submit(alice, "retry", text);
    await gateway.workOne();
    expect((await gateway.get(alice, "retry"))?.status).toBe("queued");
    expect(await gateway.workOne()).toBe(false);
    time += 1000;
    await gateway.workOne();
    expect((await gateway.get(alice, "retry"))?.status).toBe("done");
    expect(call.mock.calls.map(([kind]) => kind)).toEqual(["moderation", "text", "text", "moderation"]);
    const textAttempts = call.mock.calls.filter(([kind]) => kind === "text");
    expect(textAttempts[0]?.[1]).toBe(textAttempts[1]?.[1]);
  });

  it("保存のあとの出来事が失敗しても、再開時に生成せず確定も1回だけ", async () => {
    const calls = vi.fn();
    let fail = true;
    const { gateway, ledger } = await setup(createFakePorts({ onCall: calls, costMicroUsd: 10 }), {
      async appendOutcome(tx, job, outcome) {
        await tx.query("insert into test_outcomes values ($1, $2)", [job.id, JSON.stringify(outcome)]);
        if (fail) throw new Error("途中で保存できませんでした。");
      },
    });
    await gateway.submit(alice, "failure", text);
    await gateway.workOne();
    expect(await db.query("select job_id from test_outcomes")).toEqual([]);
    fail = false;
    time += 1000;
    await gateway.workOne();
    expect((await gateway.get(alice, "failure"))?.status).toBe("done");
    expect(calls.mock.calls.map(([kind]) => kind)).toEqual(["moderation", "text", "moderation"]);
    expect(await db.query("select kind from energy_ledger where kind = 'settle'")).toEqual([{ kind: "settle" }]);
    expect(await ledger.getBalance(alice)).toEqual({ coins: 0, milliEnergy: 9000 });
    expect(await db.query("select job_id from test_outcomes")).toHaveLength(1);
  });

  it("進行中の見込み額も原価枠に含め、他の利用者も提供元を呼ぶ前に止める", async () => {
    const entered = Promise.withResolvers<void>();
    const finish = Promise.withResolvers<void>();
    const calls = vi.fn();
    const ports = createFakePorts({ onCall: calls, costMicroUsd: 10 });
    const fake = ports.text.house;
    ports.text.house = {
      async *stream(input, context) {
        entered.resolve();
        await finish.promise;
        yield* fake.stream(input, context);
      },
    };
    const { gateway } = await setup(ports, {
      quote: () => ({
        estimateMicroUsd: 300,
        reserveMilliEnergy: 3000,
        userCapMicroUsd: 1000,
        globalCapMicroUsd: 400,
        milliYenPerUsd: 150_000,
        markupPermille: 2500,
      }),
    });
    await gateway.submit(alice, "one", text);
    await gateway.submit(bob, "two", text);
    // 同じミリ秒に登録しても、先に Alice の仕事だけを取得できるよう実行時刻をずらす。
    await db.query("update generation_jobs set available_at = $2 where user_id = $1", [
      bob,
      new Date(time + 1).toISOString(),
    ]);
    const first = gateway.workOne();
    try {
      await Promise.race([entered.promise, first]);
      time += 1;
      await gateway.workOne();
      expect((await gateway.get(bob, "two"))?.result).toEqual({ ok: false, code: "daily_limit" });
      expect(calls).toHaveBeenCalledTimes(1);
    } finally {
      finish.resolve();
      await first;
    }
    expect((await gateway.get(alice, "one"))?.status).toBe("done");
  });

  it("全体・接続口の停止、期限切れ、利用者の上限をそれぞれ提供元の前で止める", async () => {
    const calls = vi.fn();
    let stopped = "";
    const { gateway } = await setup(createFakePorts({ onCall: calls }), {
      isStopped: (kind) => kind === stopped,
      deadlineMs: 3000,
      quote: (_userId, request) => ({
        estimateMicroUsd: 300,
        reserveMilliEnergy: 3000,
        userCapMicroUsd: request.kind === "image" ? 299 : 10_000,
        globalCapMicroUsd: 10_000,
        milliYenPerUsd: 150_000,
        markupPermille: 2500,
      }),
    });
    stopped = "all";
    await expect(gateway.submit(alice, "all", text)).rejects.toMatchObject({ code: "stopped" });
    stopped = "";
    await gateway.submit(alice, "port", text);
    stopped = "text";
    await gateway.workOne();
    expect((await gateway.get(alice, "port"))?.result).toEqual({ ok: false, code: "stopped" });
    stopped = "";
    await gateway.submit(alice, "expired", text);
    time += 3000;
    await gateway.workOne();
    expect((await gateway.get(alice, "expired"))?.result).toEqual({ ok: false, code: "expired" });
    await gateway.submit(alice, "cap", {
      kind: "image",
      request: { model: "fake", prompt: "絵", width: 64, height: 64 },
    });
    await gateway.workOne();
    expect((await gateway.get(alice, "cap"))?.result).toEqual({ ok: false, code: "daily_limit" });
    expect(calls).not.toHaveBeenCalled();
  });

  it("別種類の仕事が同じ検査口で競合しても、検査の同時上限を守る", async () => {
    const entered = Promise.withResolvers<void>();
    const finish = Promise.withResolvers<void>();
    const ports = createFakePorts();
    const fake = ports.moderation.check;
    const check = vi.fn(fake);
    ports.moderation.check = async (input, context) => {
      if (check.mock.calls.length === 0) {
        const pending = check(input, context);
        entered.resolve();
        await finish.promise;
        return pending;
      }
      return check(input, context);
    };
    const { gateway } = await setup(ports, {
      concurrency: { text: 1, image: 1, music: 1, speech: 1, video: 1, moderation: 1 },
    });
    await gateway.submit(alice, "first", text);
    time += 1;
    await gateway.submit(bob, "second", {
      kind: "image",
      request: { model: "fake", prompt: "絵", width: 64, height: 64 },
    });
    const first = gateway.workOne();
    try {
      await Promise.race([entered.promise, first]);
      await gateway.workOne();
      expect((await gateway.get(bob, "second"))?.status).toBe("queued");
      expect(check).toHaveBeenCalledTimes(1);
    } finally {
      finish.resolve();
      await first;
    }
    time += 250;
    await gateway.workOne();
    expect((await gateway.get(bob, "second"))?.status).toBe("done");
    expect(await db.query("select attempts from generation_jobs where user_id = $1", [bob])).toEqual([{ attempts: 1 }]);
  });

  it("一時拒否の再試行は3回で止め、取り消しを1回記録する", async () => {
    const call = vi.fn();
    const { gateway, ledger } = await setup(
      createFakePorts({
        onCall: call,
        fail: (kind) => (kind === "text" ? "retry" : undefined),
      }),
    );
    await gateway.submit(alice, "retry-cap", text);
    for (const delay of [0, 1000, 2000, 4000]) {
      time += delay;
      expect(await gateway.workOne()).toBe(true);
    }
    expect((await gateway.get(alice, "retry-cap"))?.result).toEqual({ ok: false, code: "provider_failed" });
    expect(await gateway.workOne()).toBe(false);
    expect(call.mock.calls.filter(([kind]) => kind === "text")).toHaveLength(4);
    expect(await ledger.getBalance(alice)).toEqual({ coins: 0, milliEnergy: 10_000 });
    expect(await db.query("select kind from energy_ledger where kind = 'release'")).toHaveLength(1);
  });

  it("偽の接続口6種（文・絵・音・声・映像・検査）で保存まで進む", async () => {
    const video = { bytes: Buffer.from("89504e470d0a1a0a", "hex"), mime: "image/png", seconds: 1 } as const;
    const inputs: GenerationRequest[] = [
      text,
      { kind: "image", request: { model: "fake", prompt: "絵", width: 64, height: 64 } },
      { kind: "music", request: { model: "fake", prompt: "音", seconds: 2 } },
      { kind: "speech", request: { model: "fake", text: "声", voice: "a" } },
      { kind: "video", request: { frames: [video], width: 64, height: 64 } },
      { kind: "moderation", request: { text: "検査", forRelease: true } },
    ];
    const { gateway } = await setup();
    for (const input of inputs) {
      await gateway.submit(alice, input.kind, input);
      await gateway.workOne();
      expect((await gateway.get(alice, input.kind))?.status).toBe("done");
    }
  });
});
