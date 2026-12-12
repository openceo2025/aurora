import { fileURLToPath } from "node:url";
import { StaffRunId, StaffWorkId, UserId, WorldView, type TextPort, type TextRequest } from "@aurora/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../app.ts";
import { createFakeAuth, DEV_USER_HEADER } from "../auth/fake.ts";
import { loadConfig } from "../config.ts";
import { loadMigrations, runMigrations, type Migration } from "../db/migrate.ts";
import { createPgliteDb } from "../db/pglite.ts";
import type { Db } from "../db/types.ts";
import { appendEvent } from "../events/store.ts";
import { createGateway } from "../gateway/index.ts";
import { createLedger } from "../ledger/index.ts";
import { ProviderRejected } from "../providers/errors.ts";
import { createFakePorts } from "../providers/fakes.ts";
import { createStaff, localStaffModel, staffCallKey, staffMarker, type StaffLimits } from "./index.ts";
import { pathProblem } from "./tools.ts";

const config = loadConfig({ NODE_ENV: "test" });
const start = Date.parse("2026-12-09T03:00:00.000Z");
let clock = start;
const now = () => new Date(clock);
const alice = UserId.parse("aaaaaaaa-0000-4000-8000-0000000000a1");
const bob = UserId.parse("bbbbbbbb-0000-4000-8000-0000000000b2");
const carol = UserId.parse("cccccccc-0000-4000-8000-0000000000c3");
const uuid = (prefix: string, n: number) => `${prefix}-0000-4000-8000-${String(n).padStart(12, "0")}`;
const run = (n: number) => StaffRunId.parse(uuid("5a5a5a5a", n));
const work = (n: number) => StaffWorkId.parse(uuid("3b3b3b3b", n));
const cmd = (n: number) => uuid("c0c0c0c0", n);

/** 社員の1回の返事。calls は [道具の名前, 引数（オブジェクトか、そのままの文字列）]。 */
interface Turn {
  text?: string;
  calls?: [string, object | string][];
}

/** 決まった返事を、何手目か（依頼の中の社員の返事の数）で返す部品。 */
function scripted(turns: Turn[], costMicroUsd = 7): TextPort {
  return {
    async *stream(input) {
      if (!input.system.includes(staffMarker)) throw new Error("社員の仕事だけを受け持つ部品です。");
      const index = input.messages.filter(({ role }) => role === "assistant").length;
      const turn = turns[index] ?? { text: "報告します。" };
      const toolCalls = (turn.calls ?? []).map(([name, args], position) => ({
        id: `call_${index}_${position}`,
        name,
        arguments: typeof args === "string" ? args : JSON.stringify(args),
      }));
      yield toolCalls.length > 0
        ? { type: "done", text: turn.text ?? "", usage: { costMicroUsd }, toolCalls }
        : { type: "done", text: turn.text ?? "報告します。", usage: { costMicroUsd } };
    },
  };
}

/** 提供元の呼び出し（依頼）を数える。 */
function staffPorts(model: TextPort) {
  const ports = createFakePorts({ costMicroUsd: 3 });
  const requests: TextRequest[] = [];
  ports.text.house = {
    async *stream(input, context) {
      requests.push(input);
      yield* model.stream(input, context);
    },
  };
  return { ports, requests };
}

describe("ファイルのパスの決まり", () => {
  it.each(["案内.md", "朝市/案内.md", "a/b/c/d.md", "港の 地図.txt", "x".repeat(120)])("%s は使える", (path) => {
    expect(pathProblem(path)).toBeUndefined();
  });
  it.each([
    "",
    "/案内.md",
    "../案内.md",
    "a/./b.md",
    "a\\b.md",
    "a//b.md",
    "朝市/",
    "a/b/c/d/e.md",
    "x".repeat(121),
    "改\n行.md",
  ])("%j は使えない", (path) => {
    expect(pathProblem(path)).toBeTypeOf("string");
  });
});

describe("社員（AIエージェント）をサーバーに通す", () => {
  let db: Db;
  let migrations: Migration[];

  beforeAll(async () => {
    db = await createPgliteDb();
    migrations = await loadMigrations(fileURLToPath(new URL("../../migrations/", import.meta.url)));
  });
  beforeEach(async () => {
    await db.exec("drop schema public cascade; create schema public;");
    await runMigrations(db, migrations);
    clock = start;
    for (const [index, id] of [alice, bob, carol].entries()) {
      await db.query("insert into users (id, google_sub, display_name, created_at) values ($1, $2, $3, $4)", [
        id,
        `staff-${index}`,
        `試用${index}`,
        now().toISOString(),
      ]);
    }
    // carol は利用条件に同意していない。
    for (const id of [alice, bob]) {
      await db.query(
        "insert into consents (user_id, consent_version, processing_countries, adult, accepted_at) values ($1, $2, $3, true, $4)",
        [id, config.consent.version, config.consent.countries, now().toISOString()],
      );
    }
  });
  afterAll(async () => {
    await db.close();
  });

  /** 関門と社員とサーバーを組む。shared を渡すと、同じ提供元と置き場で作り直す（再起動）。 */
  async function runtime(
    options: { model?: TextPort; limits?: Partial<StaffLimits> } = {},
    shared?: ReturnType<typeof staffPorts>,
  ) {
    const { ports, requests } = shared ?? staffPorts(options.model ?? localStaffModel(undefined, 7));
    const ledger = createLedger({
      db,
      now,
      async appendWalletChanged(tx, userId, event) {
        await appendEvent(tx, userId, now().toISOString(), event);
      },
    });
    const gateway = createGateway({
      db,
      ports,
      ledger,
      now,
      quote: () => ({
        estimateMicroUsd: 1000,
        reserveMilliEnergy: 0,
        userCapMicroUsd: 60_000,
        globalCapMicroUsd: 60_000,
        milliYenPerUsd: 150_000,
        markupPermille: 2500,
      }),
      canRun: (userId, key) => staff.canRun(userId, key),
      async appendOutcome() {},
    });
    const worker = () =>
      createStaff({ db, generation: gateway, storage: ports.storage, model: "fake", now, limits: options.limits });
    const staff = worker();
    const app = await buildApp({
      config,
      db,
      now,
      auth: createFakeAuth("test"),
      game: {
        commands: staff.commands,
        projection: async (tx, userId) => ({ staff: await staff.read(tx, userId) }),
      },
    });
    const post = (user: UserId, commandId: string, command: object) =>
      app.inject({
        method: "POST",
        url: "/api/command",
        headers: { [DEV_USER_HEADER]: user },
        payload: { commandId, command },
      });
    const view = async (user: UserId) => {
      const response = await app.inject({ method: "GET", url: "/api/view", headers: { [DEV_USER_HEADER]: user } });
      expect(response.statusCode).toBe(200);
      return WorldView.parse(response.json()).staff;
    };
    const step = async () => {
      clock += 1000;
      const generated = await gateway.workOne();
      const advanced = await staff.workOne();
      return generated || advanced;
    };
    const drain = async () => {
      for (let index = 0; index < 200; index++) if (!(await step())) return;
      throw new Error("社員の処理が止まりませんでした。");
    };
    const ask = (user: UserId, commandId: string, runId: string, workId: string, text: string) =>
      post(user, commandId, { type: "staff.ask", runId, workId, companyId: "studio", text });
    return { app, gateway, staff, worker, ports, requests, shared: { ports, requests }, post, view, step, drain, ask };
  }

  async function journal(user: UserId) {
    return db.query<{ type: string; state: string | null; text: string }>(
      `select envelope #>> '{event,type}' as type, envelope #>> '{event,run,state}' as state, envelope::text as text
       from events where user_id = $1 order by seq`,
      [user],
    );
  }
  async function toolReplies(user: UserId, runId: StaffRunId) {
    return db.query<{ tool: string; ok: boolean; content: string }>(
      `select tool, ok, content from staff_messages where user_id = $1 and run_id = $2 and role = 'tool' order by seq`,
      [user, runId],
    );
  }

  it("頼みから、一覧→書く→読み直す→直す→報告まで進め、ファイルの版・出来事・原価が残る", async () => {
    const { app, view, ask, drain, requests } = await runtime();
    try {
      const reply = await ask(alice, cmd(1), run(1), work(1), "朝市の案内を作って");
      expect(reply.statusCode).toBe(200);
      expect(reply.json()).toEqual({ ok: true, data: { runId: run(1), workId: work(1) } });
      const before = await view(alice);
      expect(before?.works).toMatchObject([
        { id: work(1), companyId: "studio", title: "朝市の案内を作って", files: [] },
      ]);
      expect(before?.runs).toMatchObject([
        { id: run(1), state: "working", ask: "朝市の案内を作って", reply: "", steps: [] },
      ]);

      await drain();
      const path = "朝市の案内を作って.md";
      const after = await view(alice);
      expect(after?.runs[0]).toMatchObject({
        state: "done",
        reply: `${path} に「朝市の案内を作って」を書き、読み直して1か所直しました。`,
      });
      expect(after?.runs[0]?.steps.map(({ tool, path: touched, ok }) => [tool, touched, ok])).toEqual([
        ["list_files", undefined, true],
        ["write_file", path, true],
        ["read_file", path, true],
        ["edit_file", path, true],
      ]);

      // ファイルの版は、追記で残る。写しには最新の版だけ（中身なし）。
      const versions = await db.query<{ version: number; content: string }>(
        "select version, content from staff_files where user_id = $1 order by version",
        [alice],
      );
      expect(versions.map(({ version }) => version)).toEqual([1, 2]);
      expect(versions[0]?.content).toContain("（下書き）");
      expect(versions[1]?.content).toContain("（読み直して整えました）");
      expect(versions[1]?.content).not.toContain("（下書き）");
      expect(after?.works[0]?.files).toEqual([
        {
          workId: work(1),
          path,
          version: 2,
          chars: [...(versions[1]?.content ?? "")].length,
          updatedAt: expect.any(String),
        },
      ]);

      // 社員は、指示と机の道具を渡されて呼ばれ、道具の結果を見て次を決めた。
      expect(requests).toHaveLength(5);
      expect(requests[0]?.system).toContain("AIの社員、澪");
      expect(requests[0]?.tools?.map(({ name }) => name)).toEqual([
        "list_files",
        "read_file",
        "write_file",
        "edit_file",
        "try_page",
        "ask_question",
      ]);
      expect(requests[0]?.messages).toEqual([{ role: "user", content: expect.stringContaining("朝市の案内を作って") }]);
      expect(requests[3]?.messages.at(-1)).toMatchObject({
        role: "tool",
        content: expect.stringContaining("（下書き）"),
      });
      expect(requests[4]?.messages.map(({ role }) => role)).toEqual([
        "user",
        ...Array<string[]>(4).fill(["assistant", "tool"]).flat(),
      ]);

      // 出来事は、頼みの変化とファイルの新しい版。ファイルの中身は運ばない。
      const events = await journal(alice);
      expect(events.filter(({ type }) => type === "staff.file_changed")).toHaveLength(2);
      expect(events.at(-1)).toMatchObject({ type: "staff.run_changed", state: "done" });
      expect(events.filter(({ text }) => text.includes("（下書き）"))).toEqual([]);

      // 呼び出しはどれも関門を通り、予約0Eで、原価を台帳に確定する。
      const jobs = await db.query<{ key: string }>(
        "select idempotency_key as key from generation_jobs where user_id = $1 order by idempotency_key",
        [alice],
      );
      expect(jobs.map(({ key }) => key)).toEqual([1, 2, 3, 4, 5].map((n) => staffCallKey(run(1), n)));
      const settled = await db.query<{ milliEnergy: number; cost: string }>(
        `select milli_energy as "milliEnergy", cost_micro_usd::text as cost from energy_ledger
         where user_id = $1 and kind = 'settle'`,
        [alice],
      );
      expect(settled).toEqual(Array(5).fill({ milliEnergy: 0, cost: "7" }));
    } finally {
      await app.close();
    }
  });

  it("止めると、次の呼び出しをしない。出したばかりの呼び出しは提供元を呼ばずに終わり、ファイルは残る", async () => {
    const { app, view, ask, post, drain, step, staff, requests } = await runtime();
    try {
      await ask(alice, cmd(1), run(1), work(1), "港の地図の説明を書いて");
      // 書くところまで進める（一覧→書く）。
      for (let index = 0; index < 20 && (await view(alice))?.works[0]?.files.length === 0; index++) await step();
      expect((await view(alice))?.works[0]?.files).toMatchObject([{ version: 1 }]);
      expect(requests).toHaveLength(2);
      // 3回目の呼び出しを関門に出したところで、止める。
      expect(await staff.workOne()).toBe(true);
      const stop = await post(alice, cmd(2), { type: "staff.stop", runId: run(1) });
      expect(stop.json()).toEqual({ ok: true, data: { runId: run(1) } });

      await drain();
      expect(requests).toHaveLength(2);
      const after = await view(alice);
      expect(after?.runs[0]).toMatchObject({ state: "stopped", stopReason: "user", reply: "" });
      expect(after?.works[0]?.files).toMatchObject([{ version: 1 }]);
      const [third] = await db.query<{ status: string; code: string }>(
        `select status, result #>> '{code}' as code from generation_jobs where user_id = $1 and idempotency_key = $2`,
        [alice, staffCallKey(run(1), 3)],
      );
      expect(third).toEqual({ status: "failed", code: "stopped" });

      // 止めた頼みへの再送は、何も変えない。他人の頼みは止められず、存在も明かさない。
      expect((await post(alice, cmd(3), { type: "staff.stop", runId: run(1) })).json()).toEqual(stop.json());
      expect((await post(bob, cmd(4), { type: "staff.stop", runId: run(1) })).statusCode).toBe(404);
      expect((await journal(alice)).filter(({ state }) => state === "stopped")).toHaveLength(1);
    } finally {
      await app.close();
    }
  });

  it("新しい実体で続けても、ワーカーが重なっても、同じ呼び出しを二重に払わず、同じ道具を二度実行しない", async () => {
    const first = await runtime();
    await first.ask(alice, cmd(1), run(1), work(1), "灯台の案内を作って");
    // 1つ目の実体で、2回目の呼び出しが済んだところまで進める（結果は、まだ頼みに写していない）。
    expect(await first.staff.workOne()).toBe(true);
    expect(await first.gateway.workOne()).toBe(true);
    expect(await first.staff.workOne()).toBe(true);
    expect(await first.staff.workOne()).toBe(true);
    expect(await first.staff.workOne()).toBe(true);
    expect(await first.gateway.workOne()).toBe(true);
    expect(first.requests).toHaveLength(2);
    await first.app.close();

    // 再起動：同じデータベースと置き場で、関門と社員を作り直し、ワーカーを2つ重ねて回す。
    const second = await runtime({}, first.shared);
    try {
      const workers = [second.staff, second.worker()];
      for (let index = 0; index < 100; index++) {
        clock += 1000;
        const moved = await Promise.all([second.gateway.workOne(), ...workers.map((staff) => staff.workOne())]);
        if (!moved.some(Boolean)) break;
      }
      expect((await second.view(alice))?.runs[0]?.state).toBe("done");
      expect(first.requests).toHaveLength(5);
      expect(await toolReplies(alice, run(1))).toHaveLength(4);
      const counts = await db.query<{ jobs: string; settles: string; versions: string }>(
        `select (select count(*) from generation_jobs)::text as jobs,
           (select count(*) from energy_ledger where kind = 'settle')::text as settles,
           (select count(*) from staff_files)::text as versions`,
      );
      expect(counts).toEqual([{ jobs: "5", settles: "5", versions: "2" }]);
    } finally {
      await second.app.close();
    }
  });

  it("道具の失敗は、返事としてモデルに返して続ける", async () => {
    const model = scripted([
      {
        text: "一度に試します。",
        calls: [
          ["read_file", { path: "ない.md" }],
          ["write_file", { path: "../外.md", content: "x" }],
          ["write_file", { path: "/外.md", content: "x" }],
          ["write_file", { path: "a/b/c/d/e.md", content: "x" }],
          ["write_file", "{壊れた引数"],
          ["delete_file", { path: "メモ.md" }],
          ["write_file", { path: "メモ.md", content: "朝市 朝市" }],
          ["edit_file", { path: "メモ.md", old_text: "朝市", new_text: "夕市" }],
        ],
      },
      {
        calls: [
          ["edit_file", { path: "メモ.md", old_text: "昼市", new_text: "夕市" }],
          ["edit_file", { path: "メモ.md", old_text: "朝市 ", new_text: "夕市 " }],
          ["write_file", { path: "大きい.md", content: "あ".repeat(20_001) }],
          ["read_file", { path: "メモ.md" }],
        ],
      },
      { text: "メモ.md を作り、1か所直しました。" },
    ]);
    const { app, view, ask, drain, requests } = await runtime({ model });
    try {
      await ask(alice, cmd(1), run(1), work(1), "メモを作って");
      await drain();
      const replies = await toolReplies(alice, run(1));
      expect(replies.map(({ tool, ok }) => [tool, ok])).toEqual([
        ["read_file", false],
        ["write_file", false],
        ["write_file", false],
        ["write_file", false],
        ["write_file", false],
        ["delete_file", false],
        ["write_file", true],
        ["edit_file", false],
        ["edit_file", false],
        ["edit_file", true],
        ["write_file", false],
        ["read_file", true],
      ]);
      const reasons = replies.map(({ content }) => content);
      expect(reasons[0]).toContain("ない.md はありません");
      expect(reasons[1]).toContain(". と ..");
      expect(reasons[2]).toContain("/ で始められません");
      expect(reasons[3]).toContain("4段まで");
      expect(reasons[4]).toContain("JSON として読めません");
      expect(reasons[5]).toContain("delete_file という道具はありません");
      expect(reasons[7]).toContain("2か所");
      expect(reasons[8]).toContain("見つかりません");
      expect(reasons[10]).toContain("20000字まで");
      expect(reasons[11]).toContain("夕市 朝市");

      // 失敗は、次の呼び出しでモデルに届いた。
      expect(requests).toHaveLength(3);
      expect(requests[1]?.messages.filter(({ role }) => role === "tool")).toHaveLength(8);
      expect(requests[1]?.messages[1]).toMatchObject({ role: "assistant", content: "一度に試します。" });

      const after = await view(alice);
      expect(after?.runs[0]).toMatchObject({ state: "done", reply: "メモ.md を作り、1か所直しました。" });
      // 机の道具でない名前は、使った道具の流れに出さない。
      expect(after?.runs[0]?.steps).toHaveLength(11);
      expect(after?.works[0]?.files).toMatchObject([{ path: "メモ.md", version: 2, chars: 5 }]);
    } finally {
      await app.close();
    }
  });

  it("1回の返事で呼び出しの番号が重なっても、番号を付け直して、どの呼び出しにも返事を返す", async () => {
    const model: TextPort = {
      async *stream(input) {
        if (input.messages.some(({ role }) => role === "assistant")) {
          yield { type: "done", text: "2つ作りました。", usage: { costMicroUsd: 1 } };
          return;
        }
        const write = (path: string) => ({
          id: "call_0",
          name: "write_file",
          arguments: JSON.stringify({ path, content: path }),
        });
        yield { type: "done", text: "", usage: { costMicroUsd: 1 }, toolCalls: [write("一.md"), write("二.md")] };
      },
    };
    const { app, view, ask, drain, requests } = await runtime({ model });
    try {
      await ask(alice, cmd(1), run(1), work(1), "2つ作って");
      await drain();
      expect(requests).toHaveLength(2);
      const sent = requests[1]?.messages ?? [];
      const ids = sent
        .flatMap((message) => (message.role === "assistant" ? (message.toolCalls ?? []) : []))
        .map(({ id }) => id);
      expect(new Set(ids).size).toBe(2);
      expect(sent.flatMap((message) => (message.role === "tool" ? [message.toolCallId] : []))).toEqual(ids);
      expect((await view(alice))?.works[0]?.files.map(({ path }) => path)).toEqual(["一.md", "二.md"]);
    } finally {
      await app.close();
    }
  });

  it("1回の返事の道具は8つまで実行し、手数の上限で止める", async () => {
    const nine: [string, object][] = Array.from({ length: 9 }, (_, index) => [
      "write_file",
      { path: `メモ${index + 1}.md`, content: `${index + 1}` },
    ]);
    const model = scripted([{ calls: nine }, { calls: [["list_files", {}]] }, { calls: [["list_files", {}]] }]);
    const { app, view, ask, drain, requests } = await runtime({ model, limits: { calls: 3 } });
    try {
      await ask(alice, cmd(1), run(1), work(1), "メモを9つ作って");
      await drain();
      expect(requests).toHaveLength(3);
      // どの呼び出しにも返事を返す。9つ目は実行しない。
      expect(requests[1]?.messages.filter(({ role }) => role === "tool")).toHaveLength(9);
      const replies = await toolReplies(alice, run(1));
      expect(replies[8]).toMatchObject({ tool: "write_file", ok: false, content: expect.stringContaining("8つまで") });
      const after = await view(alice);
      expect(after?.works[0]?.files.map(({ path }) => path)).toHaveLength(8);
      expect(after?.works[0]?.files.map(({ path }) => path)).not.toContain("メモ9.md");
      expect(after?.runs[0]).toMatchObject({ state: "stopped", stopReason: "limit", reply: "" });
    } finally {
      await app.close();
    }
  });

  it("原価の上限は、次の呼び出しの見込みを足して超えるなら、呼ばずに止める", async () => {
    // 1回7マイクロドル、見込み10、上限25：3回目（14+10）までは呼び、4回目（21+10）は呼ばない。
    const { app, view, ask, drain, requests } = await runtime({
      limits: { costMicroUsd: 25, callEstimateMicroUsd: 10 },
    });
    try {
      await ask(alice, cmd(1), run(1), work(1), "港の歌を書いて");
      await drain();
      expect(requests).toHaveLength(3);
      const after = await view(alice);
      expect(after?.runs[0]).toMatchObject({ state: "stopped", stopReason: "limit" });
      expect(after?.runs[0]?.steps.map(({ tool }) => tool)).toEqual(["list_files", "write_file", "read_file"]);
      expect(after?.works[0]?.files).toMatchObject([{ path: "港の歌を書いて.md", version: 1 }]);
    } finally {
      await app.close();
    }
  });

  it("呼び出しが失敗したら、頼みは失敗で終わり、それまでのファイルは残る", async () => {
    const local = localStaffModel(undefined, 7);
    const model: TextPort = {
      async *stream(input, context) {
        if (input.messages.filter(({ role }) => role === "assistant").length === 2) throw new ProviderRejected(false);
        yield* local.stream(input, context);
      },
    };
    const { app, view, ask, drain, requests } = await runtime({ model });
    try {
      await ask(alice, cmd(1), run(1), work(1), "港の歌を書いて");
      await drain();
      expect(requests).toHaveLength(3);
      const after = await view(alice);
      expect(after?.runs[0]).toMatchObject({ state: "failed", failure: "provider_failed", reply: "" });
      expect(after?.works[0]?.files).toMatchObject([{ version: 1 }]);
      // 終わった作品には、新しい頼みを出せる。
      expect((await ask(alice, cmd(2), run(2), work(1), "もう一度")).statusCode).toBe(200);
    } finally {
      await app.close();
    }
  });

  it("2つのアカウントで、作品・ファイル・頼み・出来事が交差しない。同じ社員への2つ目の頼みは断る", async () => {
    const { app, view, ask, post, drain } = await runtime();
    try {
      const first = await ask(alice, cmd(1), run(1), work(1), "アリスの案内");
      expect(first.statusCode).toBe(200);
      expect((await ask(bob, cmd(1), run(11), work(11), "ボブの手紙")).statusCode).toBe(200);

      // 社員（会社）ごとに、進める頼みは1つ。
      const busy = await ask(alice, cmd(2), run(2), work(2), "別の頼み");
      expect(busy.statusCode).toBe(400);
      expect(busy.json()).toMatchObject({ ok: false, code: "busy" });
      // サーバーにある会社は、最初の制作室だけ。
      const west = { type: "staff.ask", runId: run(3), workId: work(3), companyId: "west", text: "西の頼み" };
      expect((await post(alice, cmd(3), west)).statusCode).toBe(404);
      // 同じ頼みの再送は1回として扱い、中身が違えば断る。
      expect((await ask(alice, cmd(1), run(1), work(1), "アリスの案内")).json()).toEqual(first.json());
      expect((await ask(alice, cmd(4), run(1), work(1), "アリスの案内")).json()).toEqual(first.json());
      expect((await ask(alice, cmd(5), run(1), work(1), "アリスの別の案内")).statusCode).toBe(400);
      // 他人の頼みは止められない。他人の作品の番号で頼んでも、別の作品になる。
      expect((await post(bob, cmd(6), { type: "staff.stop", runId: run(1) })).statusCode).toBe(404);
      // 利用条件に同意していない利用者は、頼めない。
      expect((await ask(carol, cmd(1), run(21), work(21), "キャロルの頼み")).statusCode).toBe(403);

      await drain();
      const aliceView = await view(alice);
      const bobView = await view(bob);
      expect(aliceView?.works.map(({ id, title }) => [id, title])).toEqual([[work(1), "アリスの案内"]]);
      expect(aliceView?.works[0]?.files.map(({ path }) => path)).toEqual(["アリスの案内.md"]);
      expect(aliceView?.runs.map(({ id, state }) => [id, state])).toEqual([[run(1), "done"]]);
      expect(bobView?.works.map(({ id }) => id)).toEqual([work(11)]);
      expect(bobView?.works[0]?.files.map(({ path }) => path)).toEqual(["ボブの手紙.md"]);
      expect(await view(carol)).toEqual({ works: [], runs: [] });
      for (const [user, foreign] of [
        [alice, "ボブ"],
        [bob, "アリス"],
      ] as const) {
        expect((await journal(user)).filter(({ text }) => text.includes(foreign))).toEqual([]);
      }

      // 続きの頼み：同じ作品に頼むと、作業場のファイルと、前の頼みと報告を社員に渡す。
      clock += 60_000;
      expect((await ask(alice, cmd(7), run(2), work(1), "見出しを足して")).statusCode).toBe(200);
      await drain();
      const [opening] = await db.query<{ content: string }>(
        "select content from staff_messages where user_id = $1 and run_id = $2 and seq = 1",
        [alice, run(2)],
      );
      expect(opening?.content).toContain("前の頼みと報告");
      expect(opening?.content).toContain("頼み：アリスの案内");
      expect(opening?.content).toContain("報告：アリスの案内.md に「アリスの案内」を書き");
      expect(opening?.content).not.toContain("ボブ");
      const later = await view(alice);
      expect(later?.works).toMatchObject([{ id: work(1), title: "アリスの案内" }]);
      expect(later?.works[0]?.files.map(({ path, version }) => [path, version])).toEqual([
        // 続きの頼みは、前に作った同じファイルを直す（T-101）。
        ["アリスの案内.md", 3],
      ]);
      expect(later?.runs.map(({ id, state }) => [id, state])).toEqual([
        [run(2), "done"],
        [run(1), "done"],
      ]);
    } finally {
      await app.close();
    }
  });
});
