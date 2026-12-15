import { fileURLToPath } from "node:url";
import { UserId, type TextRequest } from "@aurora/contracts";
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
    expect(call.mock.calls.map(([kind]) => kind)).toEqual(["text"]);
    expect(await gateway.submit(alice, "create", text)).toEqual(result);
    expect(await ledger.getBalance(alice)).toEqual({ coins: 0, milliEnergy: 9000 });
    expect(
      await db.query("select kind from energy_ledger where kind in ('reserve', 'settle') order by position"),
    ).toEqual([{ kind: "reserve" }, { kind: "settle" }]);
    expect(await db.query("select job_id from test_outcomes")).toEqual([{ job_id: one.id }]);
    expect(await db.query("select request, progress from generation_jobs")).toEqual([{ request: "", progress: {} }]);
  });

  it("道具を渡した依頼は、道具の発言ごと提供元に渡し、本文と呼んだ道具を JSON で保存する（T-096）", async () => {
    const seen: TextRequest[] = [];
    const ports = createFakePorts({ costMicroUsd: 10 });
    const called = [{ id: "call_2", name: "read_file", arguments: '{"path":"案内.md"}' }];
    ports.text.house = {
      async *stream(input) {
        seen.push(input);
        yield { type: "done", text: "", usage: { costMicroUsd: 10 }, toolCalls: called };
      },
    };
    const { gateway } = await setup(ports);
    const tools = [{ name: "read_file", description: "ファイルを読みます。", parameters: { type: "object" } }];
    const staff = {
      kind: "text",
      route: "house",
      request: {
        model: "house",
        system: "社員の指示",
        maxOutputTokens: 40,
        tools,
        messages: [
          { role: "user", content: "案内を作って" },
          { role: "assistant", content: "", toolCalls: [{ id: "call_1", name: "list_files", arguments: "{}" }] },
          { role: "tool", toolCallId: "call_1", content: "まだファイルはありません。" },
        ],
      },
    } satisfies GenerationRequest;
    await gateway.submit(alice, "staff", staff);
    expect(await gateway.workOne()).toBe(true);
    const job = await gateway.get(alice, "staff");
    expect(job?.result).toMatchObject({ ok: true, artifact: { mime: "application/json" } });
    if (!job?.result?.ok) throw new Error("道具を呼んだ結果がありません。");
    const saved = Buffer.from((await ports.storage.get(job.result.artifact.key)) ?? []).toString("utf8");
    expect(JSON.parse(saved)).toEqual({ text: "", toolCalls: called });
    expect(seen).toEqual([staff.request]);

    // 形の違う発言・道具は、提供元に渡さずに断る。
    const broken: unknown[] = [
      { ...staff.request, messages: [{ role: "assistant", content: "" }] },
      { ...staff.request, messages: [{ role: "tool", toolCallId: "", content: "結果" }] },
      { ...staff.request, tools: [{ ...tools[0], name: "Read File" }] },
    ];
    for (const [index, request] of broken.entries()) {
      const input = { ...staff, request } as GenerationRequest;
      await expect(gateway.submit(alice, `broken-${index}`, input)).rejects.toMatchObject({ code: "invalid" });
    }
    expect(seen).toHaveLength(1);
  });

  it("内容を検査せず、以前は止めていた依頼もそのまま提供元に渡して確定する（T-095）", async () => {
    const call = vi.fn();
    const sent: string[] = [];
    const ports = createFakePorts({ onCall: call, costMicroUsd: 10 });
    const fake = ports.text.house;
    ports.text.house = {
      async *stream(input, context) {
        sent.push(input.system, ...input.messages.map(({ content }) => String(content)));
        yield* fake.stream(input, context);
      },
    };
    const put = vi.spyOn(ports.storage, "put");
    const { gateway, ledger } = await setup(ports);
    const manga = "高校二年の主人公が部活で優勝するまでのマンガの筋書き";
    await gateway.submit(alice, "work", {
      ...text,
      request: { ...text.request, messages: [{ role: "user", content: manga }] },
    });
    await gateway.workOne();
    expect((await gateway.get(alice, "work"))?.result).toMatchObject({ ok: true });
    const family = "小学生の娘の誕生日に、何か贈れるものを作りたい。";
    await gateway.submitPrivate(alice, "talk", {
      ...text,
      request: { ...text.request, system: "相談の指示", messages: [{ role: "user", content: family }] },
    });
    await gateway.workOne();
    expect(await gateway.takePrivateText(alice, "talk")).toBe("試験用の文章です。");
    expect(sent).toEqual(["", manga, "相談の指示", family]);
    expect(call.mock.calls.map(([kind]) => kind)).toEqual(["text", "text"]);
    expect(put).toHaveBeenCalledTimes(1);
    expect(await ledger.getBalance(alice)).toEqual({ coins: 0, milliEnergy: 8000 });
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

  it("処理前の一時拒否だけ間隔を空けて再試行し、同じ冪等キーで送り直す", async () => {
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
    expect(call.mock.calls.map(([kind]) => kind)).toEqual(["text", "text"]);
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
    expect(calls.mock.calls.map(([kind]) => kind)).toEqual(["text"]);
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
      // Alice の呼び出しは提供元の手前で待っている。Bob は提供元を呼ばずに止まる。
      expect(calls).not.toHaveBeenCalled();
    } finally {
      finish.resolve();
      await first;
    }
    expect(calls).toHaveBeenCalledTimes(1);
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

  it("同じ種類の仕事は、同時上限を超えて提供元を呼ばない", async () => {
    const entered = Promise.withResolvers<void>();
    const finish = Promise.withResolvers<void>();
    const ports = createFakePorts();
    const fake = ports.text.house;
    let calls = 0;
    ports.text.house = {
      async *stream(input, context) {
        calls++;
        if (calls === 1) {
          entered.resolve();
          await finish.promise;
        }
        yield* fake.stream(input, context);
      },
    };
    const { gateway } = await setup(ports, {
      concurrency: { text: 1, image: 1, music: 1, speech: 1, video: 1, moderation: 1 },
    });
    await gateway.submit(alice, "first", text);
    time += 1;
    await gateway.submit(bob, "second", text);
    const first = gateway.workOne();
    try {
      await Promise.race([entered.promise, first]);
      expect(await gateway.workOne()).toBe(false);
      expect((await gateway.get(bob, "second"))?.status).toBe("queued");
      expect(calls).toBe(1);
    } finally {
      finish.resolve();
      await first;
    }
    await gateway.workOne();
    expect((await gateway.get(bob, "second"))?.status).toBe("done");
    expect(await db.query("select attempts from generation_jobs where user_id = $1", [bob])).toEqual([{ attempts: 1 }]);
  });

  it("同じ利用者の呼び出しが走っていれば、ほかの利用者の待っている仕事を先に取る（T-104）", async () => {
    const finish = Promise.withResolvers<void>();
    const ports = createFakePorts();
    const fake = ports.text.house;
    let entered = 0;
    ports.text.house = {
      async *stream(input, context) {
        entered++;
        await finish.promise;
        yield* fake.stream(input, context);
      },
    };
    const { gateway } = await setup(ports, {
      concurrency: { text: 2, image: 1, music: 1, speech: 1, video: 1, moderation: 1 },
    });
    await gateway.submit(alice, "a1", text);
    time += 1;
    await gateway.submit(alice, "a2", text);
    time += 1;
    await gateway.submit(bob, "b1", text);
    const first = gateway.workOne();
    await vi.waitFor(() => expect(entered).toBe(1));
    const second = gateway.workOne();
    try {
      await vi.waitFor(() => expect(entered).toBe(2));
      expect((await gateway.get(alice, "a1"))?.status).toBe("running");
      expect((await gateway.get(bob, "b1"))?.status).toBe("running");
      expect((await gateway.get(alice, "a2"))?.status).toBe("queued");
      // 上限（文章2）に届いているので、3つ目は取らない。
      expect(await gateway.workOne()).toBe(false);
    } finally {
      finish.resolve();
      await Promise.all([first, second]);
    }
    expect(await gateway.workOne()).toBe(true);
    expect((await gateway.get(alice, "a2"))?.status).toBe("done");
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

  it("偽の接続口5種（文・絵・音・声・映像）で保存まで進む", async () => {
    const video = { bytes: Buffer.from("89504e470d0a1a0a", "hex"), mime: "image/png", seconds: 1 } as const;
    const inputs: GenerationRequest[] = [
      text,
      { kind: "image", request: { model: "fake", prompt: "絵", width: 64, height: 64 } },
      { kind: "music", request: { model: "fake", prompt: "音", seconds: 2 } },
      { kind: "speech", request: { model: "fake", text: "声", voice: "a" } },
      { kind: "video", request: { frames: [video], width: 64, height: 64 } },
    ];
    const { gateway } = await setup();
    for (const input of inputs) {
      await gateway.submit(alice, input.kind, input);
      await gateway.workOne();
      expect((await gateway.get(alice, input.kind))?.status).toBe("done");
    }
  });
});
